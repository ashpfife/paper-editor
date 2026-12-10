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
