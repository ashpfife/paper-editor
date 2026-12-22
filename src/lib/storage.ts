// IndexedDB for documents and the usage log; localStorage for settings.

import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { ChatThread, Doc, LogEvent, Settings, Source, Version } from "../types";
import type { RecordKind } from "../../shared/account";
import { COMMANDS, defaultSettings, validateSettings } from "../commands/registry";
import { normalizePlan } from "../editor/paragraphs";
import { toDrop } from "./versions";
import { databaseName, mark, type Touched } from "./marks";
import { same, type ChatRecord } from "./syncRules";

/** Docs saved before the plan had idea / goal / info boxes get the new shape. */
const upgradeDoc = (d: Doc): Doc => (d.plan ? { ...d, plan: normalizePlan(d.plan) } : d);

interface PaperDB extends DBSchema {
  docs: { key: string; value: Doc };
  log: { key: number; value: LogEvent };
  // Kept apart from docs: source text can be large, and autosave shouldn't rewrite it.
  sources: { key: string; value: Source; indexes: { docId: string } };
  /** Each paper's chats, keyed by doc id. `messages` is the one conversation older versions kept; they still read it. */
  chats: { key: string; value: ChatRecord };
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
  dbPromise ??= openDB<PaperDB>(databaseName(), 4, {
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

/** A paper's chats, newest first, and which are showing. */
export async function getChats(docId: string): Promise<{ threads: ChatThread[]; open: string[] }> {
  const r = await (await db()).get("chats", docId);
  const threads = r?.threads ?? (r?.messages.length ? [{ id: "first", messages: r.messages, at: 0 }] : []);
  return { threads, open: (r?.open ?? []).filter((id) => threads.some((t) => t.id === id)) };
}

export async function putChats(docId: string, threads: ChatThread[], open: string[]): Promise<void> {
  const kept = threads.filter((t) => t.messages.length);
  const messages = (kept[0]?.messages ?? []).map(({ role, content }) => ({ role, content }));
  const next = { docId, messages, threads: kept, open };
  const tx = (await db()).transaction("chats", "readwrite");
  const was = await tx.store.get(docId);
  await tx.store.put(next);
  await tx.done;
  if (was ? !same("chat", was, next) : kept.length) await mark({ kind: "chat", id: docId, doc: docId });
}

export async function listSources(docId: string): Promise<Source[]> {
  const all = await (await db()).getAllFromIndex("sources", "docId", docId);
  return all.sort((a, b) => a.addedAt - b.addedAt);
}
export async function putSource(s: Source): Promise<void> {
  const tx = (await db()).transaction("sources", "readwrite");
  const was = await tx.store.get(s.id);
  await tx.store.put(s);
  await tx.done;
  const newMedia = s.media && was?.media?.data !== s.media.data;
  await mark({ kind: "source", id: s.id, doc: s.docId }, ...(newMedia ? [{ kind: "media" as const, id: s.id, doc: s.docId }] : []));
}
export async function getSource(id: string): Promise<Source | undefined> {
  return (await db()).get("sources", id);
}
export async function deleteSource(id: string): Promise<void> {
  const d = await db();
  const was = await d.get("sources", id);
  await d.delete("sources", id);
  if (was) await mark(...goneParts([was], []));
}
const goneParts = (sources: Source[], versions: Version[]): Touched[] => [
  ...sources.flatMap((s): Touched[] => [
    { kind: "source", id: s.id, doc: s.docId, gone: true },
    ...(s.media ? [{ kind: "media" as const, id: s.id, doc: s.docId, gone: true }] : []),
  ]),
  ...versions.filter((v) => v.reason === "named").map((v): Touched => ({ kind: "version", id: v.id, doc: v.docId, gone: true })),
];

/** A paper's earlier versions, newest first. */
export async function listVersions(docId: string): Promise<Version[]> {
  return (await (await db()).getAllFromIndex("versions", "docId", docId)).sort((a, b) => b.at - a.at);
}
/** Keeps a version, and lets old unnamed ones go (see versions.ts). */
export async function addVersion(v: Omit<Version, "id" | "size">): Promise<Version> {
  const full: Version = { ...v, id: crypto.randomUUID(), size: JSON.stringify(v.content ?? null).length };
  const d = await db();
  await d.put("versions", full);
  if (full.reason === "named") await mark({ kind: "version", id: full.id, doc: full.docId });
  for (const id of toDrop(await listVersions(v.docId), v.at)) await d.delete("versions", id);
  return full;
}
export async function putVersion(v: Version): Promise<void> {
  const d = await db();
  const was = await d.get("versions", v.id);
  await d.put("versions", v);
  if (v.reason === "named" || was?.reason === "named") await mark({ kind: "version", id: v.id, doc: v.docId, gone: v.reason !== "named" });
}
export async function deleteVersion(id: string): Promise<void> {
  const d = await db();
  const was = await d.get("versions", id);
  await d.delete("versions", id);
  if (was) await mark(...goneParts([], [was]));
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
  const tx = (await db()).transaction("docs", "readwrite");
  const was = await tx.store.get(doc.id);
  // Looking at a paper isn't changing it: it keeps the time it was last changed,
  // which decides between two devices.
  const changed = !was || !same("doc", was, doc);
  await tx.store.put(changed ? doc : { ...doc, updatedAt: was.updatedAt });
  await tx.done;
  if (changed) await mark({ kind: "doc", id: doc.id, doc: doc.id });
}

// ---- for sync.ts: records as they are, without noting them as changes made here ----

const STORES = { doc: "docs", source: "sources", chat: "chats", version: "versions" } as const;
export async function readRecord(kind: RecordKind, id: string): Promise<unknown> {
  return kind === "media" ? undefined : (await db()).get(STORES[kind], id);
}
/** Replaces a record (or deletes it), if it's still `was`. */
export async function swapRecord(kind: Exclude<RecordKind, "media">, id: string, was: unknown, next: unknown): Promise<boolean> {
  const tx = (await db()).transaction(STORES[kind], "readwrite");
  const cur: unknown = await tx.store.get(id);
  const ok = JSON.stringify(cur) === JSON.stringify(was);
  if (ok && next === undefined) await tx.store.delete(id);
  else if (ok) await tx.store.put(next as Doc & Source & ChatRecord & Version);
  await tx.done;
  return ok;
}
/** Everything here that an account keeps, or all that belongs to one paper. */
export async function listRecords(docId?: string): Promise<Touched[]> {
  const d = await db();
  const all = [
    ...(await d.getAll("docs")).map((x): Touched => ({ kind: "doc", id: x.id, doc: x.id })),
    ...(await d.getAll("sources")).flatMap((x): Touched[] => [
      { kind: "source", id: x.id, doc: x.docId },
      ...(x.media ? [{ kind: "media" as const, id: x.id, doc: x.docId }] : []),
    ]),
    ...(await d.getAll("chats")).map((x): Touched => ({ kind: "chat", id: x.docId, doc: x.docId })),
    ...(await d.getAll("versions")).filter((v) => v.reason === "named").map((x): Touched => ({ kind: "version", id: x.id, doc: x.docId })),
  ];
  return docId ? all.filter((x) => x.doc === docId) : all;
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
  chats: ChatRecord[];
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
  for (const id of taken) await mark(...(await listRecords(id)));
  return { added, updated, kept };
}

/** Everything a deleted paper had, so "Undo" can put it back. */
export type DeletedPaper = { doc: Doc; sources: Source[]; chat?: ChatRecord; versions: Version[] };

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
  const chat = await tx.objectStore("chats").get(id);
  await tx.objectStore("docs").delete(id);
  for (const s of sources) await tx.objectStore("sources").delete(s.id);
  await tx.objectStore("chats").delete(id);
  const versions = await tx.objectStore("versions").index("docId").getAll(id);
  for (const v of versions) await tx.objectStore("versions").delete(v.id);
  await tx.done;
  if (getLastDocId() === id) localStorage.removeItem(LAST_DOC_KEY);
  await mark({ kind: "doc", id, doc: id, gone: true }, ...goneParts(sources, versions), ...(chat ? [{ kind: "chat" as const, id, doc: id, gone: true }] : []));
  return { doc, sources, chat, versions };
}

/** Puts a deleted paper back exactly as it was. */
export async function restoreDeleted(p: DeletedPaper): Promise<void> {
  const d = await db();
  const tx = d.transaction(["docs", "sources", "chats", "versions"], "readwrite");
  await tx.objectStore("docs").put(p.doc);
  for (const v of p.versions) await tx.objectStore("versions").put(v);
  for (const s of p.sources) await tx.objectStore("sources").put(s);
  if (p.chat) await tx.objectStore("chats").put(p.chat);
  await tx.done;
  await mark(...(await listRecords(p.doc.id)));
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
  await mark(...(await listRecords(copy.id)));
  return copy;
}
