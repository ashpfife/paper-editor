// IndexedDB for documents and the usage log; localStorage for settings.

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { Doc, LogEvent, Settings, Source, Version } from "../types";
import type { ChatMessage } from "../../shared/api";
import { COMMANDS, defaultSettings, validateSettings } from "../commands/registry";
import { normalizePlan } from "../editor/paragraphs";
import { toDrop } from "./versions";

/** Docs saved before the plan had idea / goal / info boxes get the new shape. */
const upgradeDoc = (d: Doc): Doc => (d.plan ? { ...d, plan: normalizePlan(d.plan) } : d);

interface PaperDB extends DBSchema {
  docs: { key: string; value: Doc };
  log: { key: number; value: LogEvent };
  // Kept apart from docs: source text can be large, and autosave shouldn't rewrite it.
  sources: { key: string; value: Source; indexes: { docId: string } };
  /** Each paper's chat, keyed by doc id. */
  chats: { key: string; value: { docId: string; messages: ChatMessage[] } };
  /** Earlier versions of each paper. */
  versions: { key: string; value: Version; indexes: { docId: string } };
}

/**
 * Set when a newer version of the app needs the database but an editor tab
 * running older code still holds it open; the loading screen says so.
 */
export const dbBlocked = { value: false, listeners: new Set<() => void>() };

let dbPromise: Promise<IDBPDatabase<PaperDB>> | null = null;
function db() {
  dbPromise ??= openDB<PaperDB>("paper-editor", 4, {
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
      if (oldVersion < 4) {
        d.createObjectStore("versions", { keyPath: "id" }).createIndex("docId", "docId");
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

/** A paper's earlier versions, newest first. */
export async function listVersions(docId: string): Promise<Version[]> {
  return (await (await db()).getAllFromIndex("versions", "docId", docId)).sort((a, b) => b.at - a.at);
}
/** Keeps a version, and lets old unnamed ones go (see versions.ts). */
export async function addVersion(v: Omit<Version, "id" | "size">): Promise<Version> {
  const full: Version = { ...v, id: crypto.randomUUID(), size: JSON.stringify(v.content ?? null).length };
  const d = await db();
  await d.put("versions", full);
  for (const id of toDrop(await listVersions(v.docId), v.at)) await d.delete("versions", id);
  return full;
}
export async function putVersion(v: Version): Promise<void> {
  await (await db()).put("versions", v);
}
export async function deleteVersion(id: string): Promise<void> {
  await (await db()).delete("versions", id);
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
    // A command added since the keys were chosen takes a free one if its own is in use.
    for (const c of COMMANDS) {
      if (typeof parsed.keys?.[c.id] === "string") continue;
      const taken = new Set([merged.trigger, ...COMMANDS.filter((o) => o.id !== c.id).map((o) => merged.keys[o.id])]);
      if (taken.has(merged.keys[c.id])) merged.keys[c.id] = [..."qwertyuiopasdfghjklzxcvbnm1234567890"].find((x) => !taken.has(x)) ?? merged.keys[c.id];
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
  /** The versions you named. */
  versions?: Version[];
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
    versions: (await d.getAll("versions")).filter((v) => v.reason === "named"),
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
  const tx = d.transaction(["docs", "sources", "chats", "versions"], "readwrite");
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
  for (const v of b.versions ?? []) {
    if (v && taken.has(v.docId)) await tx.objectStore("versions").put(v);
  }
  await tx.done;
  return { added, updated, kept };
}

/** Everything a deleted paper had, so "Undo" can put it back. */
export type DeletedPaper = { doc: Doc; sources: Source[]; chat: ChatMessage[]; versions: Version[] };

/** Deletes a paper with its sources, chat and versions. Resolves to what was removed. */
export async function deleteDoc(id: string): Promise<DeletedPaper | null> {
  const d = await db();
  const tx = d.transaction(["docs", "sources", "chats", "versions"], "readwrite");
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
  const versions = await tx.objectStore("versions").index("docId").getAll(id);
  for (const v of versions) await tx.objectStore("versions").delete(v.id);
  await tx.done;
  if (getLastDocId() === id) localStorage.removeItem(LAST_DOC_KEY);
  return { doc, sources, chat, versions };
}

/** Puts a deleted paper back exactly as it was. */
export async function restoreDeleted(p: DeletedPaper): Promise<void> {
  const d = await db();
  const tx = d.transaction(["docs", "sources", "chats", "versions"], "readwrite");
  await tx.objectStore("docs").put(p.doc);
  for (const v of p.versions) await tx.objectStore("versions").put(v);
  for (const s of p.sources) await tx.objectStore("sources").put(s);
  if (p.chat.length) await tx.objectStore("chats").put({ docId: p.doc.id, messages: p.chat });
  await tx.done;
}

/** Editor content with its citations pointed at other sources. */
export function remapIds(content: unknown, ids: Map<string, string>): unknown {
  if (Array.isArray(content)) return content.map((x) => remapIds(x, ids));
  if (!content || typeof content !== "object") return content;
  const n = content as { type?: string; attrs?: Record<string, unknown>; content?: unknown[] };
  const swap = (list: unknown) => (Array.isArray(list) ? list.map((x: { id: string }) => ({ ...x, id: ids.get(x.id) ?? x.id })) : list);
  const attrs =
    n.type === "citation" ? { ...n.attrs, items: swap(n.attrs?.items) } : n.type === "worksCited" ? { ...n.attrs, entries: swap(n.attrs?.entries) } : n.attrs;
  return { ...n, ...(attrs ? { attrs } : {}), ...(n.content ? { content: remapIds(n.content, ids) } : {}) };
}

/** A copy of a paper (and its sources), titled "… (copy)". */
export async function duplicateDoc(id: string): Promise<Doc | null> {
  const d = await db();
  const doc = await d.get("docs", id);
  if (!doc) return null;
  const now = Date.now();
  const sources = await d.getAllFromIndex("sources", "docId", id);
  // The copy's sources are its own, so its citations point at those.
  const ids = new Map(sources.map((s) => [s.id, crypto.randomUUID()]));
  const copy: Doc = {
    ...structuredClone(doc),
    content: remapIds(doc.content, ids),
    id: crypto.randomUUID(),
    title: `${doc.title} (copy)`,
    createdAt: now,
    updatedAt: now,
  };
  const tx = d.transaction(["docs", "sources"], "readwrite");
  await tx.objectStore("docs").put(copy);
  for (const s of sources) await tx.objectStore("sources").put({ ...s, id: ids.get(s.id)!, docId: copy.id });
  await tx.done;
  return copy;
}
