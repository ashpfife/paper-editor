// IndexedDB for documents and the usage log; localStorage for settings.

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Doc, LogEvent, Settings, Source } from "../types";
import type { ChatMessage } from "../../shared/api";
import { COMMANDS, defaultSettings, validateSettings } from "../commands/registry";
import { normalizePlan } from "../editor/paragraphs";

/** Docs saved before the plan had idea / goal / info boxes get the new shape. */
const upgradeDoc = (d: Doc): Doc => (d.plan ? { ...d, plan: normalizePlan(d.plan) } : d);

interface PaperDB extends DBSchema {
  docs: { key: string; value: Doc };
  log: { key: number; value: LogEvent };
  // Kept apart from docs: source text can be large, and autosave shouldn't rewrite it.
  sources: { key: string; value: Source; indexes: { docId: string } };
  /** Each paper's chat, keyed by doc id. */
  chats: { key: string; value: { docId: string; messages: ChatMessage[] } };
}

/**
 * Set when a newer version of the app needs the database but an editor tab
 * running older code still holds it open; the loading screen says so.
 */
export const dbBlocked = { value: false, listeners: new Set<() => void>() };

let dbPromise: Promise<IDBPDatabase<PaperDB>> | null = null;
function db() {
  dbPromise ??= openDB<PaperDB>("paper-editor", 3, {
    blocked() {
      dbBlocked.value = true;
      dbBlocked.listeners.forEach((f) => f());
    },
    // A newer version (a reloaded tab) needs the database: step aside and
    // reload onto the new code, so that tab isn't stuck waiting for this one.
    blocking(_current, _next, event) {
      (event.target as IDBDatabase).close();
      location.reload();
    },
    upgrade(d, oldVersion) {
      if (oldVersion < 1) {
        d.createObjectStore("docs", { keyPath: "id" });
        d.createObjectStore("log", { autoIncrement: true });
      }
      if (oldVersion < 2) {
        d.createObjectStore("sources", { keyPath: "id" }).createIndex("docId", "docId");
      }
      if (oldVersion < 3) {
        d.createObjectStore("chats", { keyPath: "docId" });
      }
    },
  });
  return dbPromise;
}

export async function getChat(docId: string): Promise<ChatMessage[]> {
  return (await (await db()).get("chats", docId))?.messages ?? [];
}

export async function putChat(docId: string, messages: ChatMessage[]): Promise<void> {
  await (await db()).put("chats", { docId, messages });
}

export async function listSources(docId: string): Promise<Source[]> {
  const all = await (await db()).getAllFromIndex("sources", "docId", docId);
  return all.sort((a, b) => a.addedAt - b.addedAt);
}
export async function putSource(s: Source): Promise<void> {
  await (await db()).put("sources", s);
}
export async function getSource(id: string): Promise<Source | undefined> {
  return (await db()).get("sources", id);
}
export async function deleteSource(id: string): Promise<void> {
  await (await db()).delete("sources", id);
}

export async function listDocs(): Promise<Doc[]> {
  const all = (await (await db()).getAll("docs")).map(upgradeDoc);
  return all.sort((a, b) => b.updatedAt - a.updatedAt);
}
export async function getDoc(id: string): Promise<Doc | undefined> {
  const d = await (await db()).get("docs", id);
  return d && upgradeDoc(d);
}
export async function putDoc(doc: Doc): Promise<void> {
  await (await db()).put("docs", doc);
}

export async function appendLog(e: LogEvent): Promise<void> {
  await (await db()).add("log", e);
}
export async function readLog(): Promise<LogEvent[]> {
  return (await db()).getAll("log");
}

export function newDoc(): Doc {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    title: "Untitled",
    createdAt: now,
    updatedAt: now,
    setup: { assignment: "", thesis: "", points: [], requirements: [] },
    content: null,
    coverage: { requirements: {}, currentPoint: null, nextPoint: null },
    activeDirection: null,
  };
}

const SETTINGS_KEY = "paper-editor.settings";
const LAST_DOC_KEY = "paper-editor.lastDoc";

export function loadSettings(): Settings {
  const base = defaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    const merged: Settings = {
      trigger: typeof parsed.trigger === "string" ? parsed.trigger : base.trigger,
      panelOpen: typeof parsed.panelOpen === "boolean" ? parsed.panelOpen : base.panelOpen,
      keys: { ...base.keys },
    };
    for (const c of COMMANDS) {
      const k = parsed.keys?.[c.id];
      if (typeof k === "string") merged.keys[c.id] = k;
    }
    return validateSettings(merged) ? base : merged;
  } catch {
    return base;
  }
}
export function saveSettings(s: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
}

export function getLastDocId(): string | null {
  return localStorage.getItem(LAST_DOC_KEY);
}
export function setLastDocId(id: string): void {
  localStorage.setItem(LAST_DOC_KEY, id);
}

// ---- backup and restore: every paper, its sources and chat, in one file ----

export type Backup = {
  format: "paper-editor-backup";
  version: 1;
  exportedAt: number;
  docs: Doc[];
  sources: Source[];
  chats: { docId: string; messages: ChatMessage[] }[];
};

export async function exportAll(): Promise<Backup> {
  const d = await db();
  return {
    format: "paper-editor-backup",
    version: 1,
    exportedAt: Date.now(),
    docs: await d.getAll("docs"),
    sources: await d.getAll("sources"),
    chats: await d.getAll("chats"),
  };
}

/**
 * Adds a backup's papers to this app. A paper that's already here is kept
 * unless the backup's copy was saved later. Nothing is deleted.
 */
export async function importAll(raw: unknown): Promise<{ added: number; updated: number; kept: number }> {
  const b = raw as Partial<Backup>;
  if (!b || b.format !== "paper-editor-backup" || !Array.isArray(b.docs)) {
    throw new Error("That file isn't an Inkling backup.");
  }
  const d = await db();
  const tx = d.transaction(["docs", "sources", "chats"], "readwrite");
  let added = 0;
  let updated = 0;
  let kept = 0;
  const taken = new Set<string>();
  for (const doc of b.docs) {
    if (!doc || typeof doc.id !== "string") continue;
    const cur = await tx.objectStore("docs").get(doc.id);
    if (cur && cur.updatedAt >= doc.updatedAt) {
      kept++;
      continue;
    }
    await tx.objectStore("docs").put(doc);
    taken.add(doc.id);
    if (cur) updated++;
    else added++;
  }
  for (const s of b.sources ?? []) {
    if (s && taken.has(s.docId)) await tx.objectStore("sources").put(s);
  }
  for (const c of b.chats ?? []) {
    if (c && taken.has(c.docId)) await tx.objectStore("chats").put(c);
  }
  await tx.done;
  return { added, updated, kept };
}

/** Everything a deleted paper had, so "Undo" can put it back. */
export type DeletedPaper = { doc: Doc; sources: Source[]; chat: ChatMessage[] };

/** Deletes a paper with its sources and chat. Resolves to what was removed. */
export async function deleteDoc(id: string): Promise<DeletedPaper | null> {
  const d = await db();
  const tx = d.transaction(["docs", "sources", "chats"], "readwrite");
  const doc = await tx.objectStore("docs").get(id);
  if (!doc) {
    await tx.done;
    return null;
  }
  const sources = await tx.objectStore("sources").index("docId").getAll(id);
  const chat = (await tx.objectStore("chats").get(id))?.messages ?? [];
  await tx.objectStore("docs").delete(id);
  for (const s of sources) await tx.objectStore("sources").delete(s.id);
  await tx.objectStore("chats").delete(id);
  await tx.done;
  if (getLastDocId() === id) localStorage.removeItem(LAST_DOC_KEY);
  return { doc, sources, chat };
}

/** Puts a deleted paper back exactly as it was. */
export async function restoreDeleted(p: DeletedPaper): Promise<void> {
  const d = await db();
  const tx = d.transaction(["docs", "sources", "chats"], "readwrite");
  await tx.objectStore("docs").put(p.doc);
  for (const s of p.sources) await tx.objectStore("sources").put(s);
  if (p.chat.length) await tx.objectStore("chats").put({ docId: p.doc.id, messages: p.chat });
  await tx.done;
}

/** A copy of a paper (and its sources), titled "… (copy)". */
export async function duplicateDoc(id: string): Promise<Doc | null> {
  const d = await db();
  const doc = await d.get("docs", id);
  if (!doc) return null;
  const now = Date.now();
  const copy: Doc = { ...structuredClone(doc), id: crypto.randomUUID(), title: `${doc.title} (copy)`, createdAt: now, updatedAt: now };
  const sources = await d.getAllFromIndex("sources", "docId", id);
  const tx = d.transaction(["docs", "sources"], "readwrite");
  await tx.objectStore("docs").put(copy);
  for (const s of sources) await tx.objectStore("sources").put({ ...s, id: crypto.randomUUID(), docId: copy.id });
  await tx.done;
  return copy;
}
