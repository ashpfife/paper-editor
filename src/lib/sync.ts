// Keeps the papers on this device and in your account the same. Everything is
// saved here first and sent a few seconds later, so writing never waits for the
// network. What to do when two devices changed the same thing is in syncRules.ts.

import { useSyncExternalStore } from "react";
import type { Changes, RecordKind, RemoteRecord } from "../../shared/account";
import type { Doc, Source } from "../types";
import * as marks from "./marks";
import type { Level, Mark, Touched } from "./marks";
import * as store from "./storage";
import { isBlank, isKept, isSettled, outgoing, sendOrder, settle } from "./syncRules";
import { contentText } from "./docText";

export type SyncState = {
  /** Signed in, so papers are going to an account. */
  on: boolean;
  /** "offline": can't get through, and trying again. "signedOut": the account wants the password again. */
  state: "idle" | "busy" | "offline" | "full" | "signedOut";
  /** Changes here that the account doesn't have yet. */
  waiting: number;
  /** When everything last matched. */
  at?: number;
  /** What the account's papers take up. */
  bytes?: number;
  /** The papers here that are online, and how; the others stay on this computer. */
  online: Record<string, Online>;
};
/** "kept": it came from the account, and nobody has chosen for it here. */
export type Online = "all" | "lite" | "kept";
let state: SyncState = { on: false, state: "idle", waiting: 0, online: {} };

/** The website keeps everything in the account. On your own computer, a paper goes online only if you choose it. */
const SITE = import.meta.env.MODE === "site";
/** Where Inky's chats are kept. They're about the app, not a paper, so on your own computer they stay there. */
const INKY = "inky";
/** What to do with each paper's changes. "unknown": it's not online, and nobody has chosen anything for it. */
async function levels(): Promise<(doc: string) => Online | "off" | "unknown"> {
  if (SITE) return () => "all";
  const chosen = await marks.getLevels();
  const up = new Set((await marks.allMarks()).filter((m) => m.kind === "doc" && m.up).map((m) => m.id));
  return (doc) => chosen.get(doc) ?? (up.has(doc) ? "kept" : "unknown");
}
const stays = (l: Online | "off" | "unknown") => l === "off" || l === "unknown";

/** Something was deleted from the account that this computer keeps. Resolves to whether that was so. */
async function keepHere(t: Touched, seq: number): Promise<boolean> {
  const m = await marks.getMark(t.kind, t.id);
  if (m && seq <= m.base) return true;
  if (t.kind !== "doc") {
    if ((await marks.getLevels()).get(t.doc) !== "off") return false;
  } else {
    const chosen = (await marks.getLevels()).has(t.id);
    if ((!chosen && !m?.mine) || !(await store.readRecord("doc", t.id))) return false;
    await marks.putLevel(t.id, "off");
  }
  await marks.setMark(t, (x) => ({ ...x, base: seq, up: false, full: false, dirty: false }));
  return true;
}
const listeners = new Set<() => void>();
function set(next: Partial<SyncState>) {
  state = { ...state, ...next };
  listeners.forEach((f) => f());
}
export const syncState = () => state;
export function useSync(): SyncState {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => state,
  );
}

/** The open paper, which may hold typing that isn't saved yet. */
let page: { unsaved(docId?: string): boolean; save(): Promise<void> } = { unsaved: () => false, save: async () => {} };
export function setPage(p: typeof page) {
  page = p;
}

/** Something was typed: until it's saved and sent, the account doesn't have everything. */
export let typing: (doc?: string) => void = () => {};

/** Papers that changed here because of another device: `docs` themselves, and `parts` whose sources or chats did. */
export type Arrived = { docs: string[]; parts: string[] };
const arrivals = new Set<(a: Arrived) => void>();
export function onArrived(f: (a: Arrived) => void): () => void {
  arrivals.add(f);
  return () => void arrivals.delete(f);
}
let others: BroadcastChannel | null = null;
function tell(a: Arrived) {
  if (!a.docs.length && !a.parts.length) return;
  arrivals.forEach((f) => f(a));
  others?.postMessage(a);
}

class Stop extends Error {
  constructor(readonly why: "offline" | "signedOut") {
    super(why);
  }
}
async function post(what: string, body: string): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`/api/sync/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body });
  } catch {
    throw new Stop("offline");
  }
  if (res.status === 401) throw new Stop("signedOut");
  if (res.status >= 500 || res.status === 429) throw new Stop("offline");
  return res;
}

/** One record's body as the account has it now; null if it's gone, undefined if it never had it. */
async function fetchRecord(kind: RecordKind, id: string): Promise<{ seq: number; value: unknown } | undefined> {
  const res = await post("get", JSON.stringify({ kind, id }));
  if (res.status === 404) return undefined;
  return { seq: Number(res.headers.get("x-seq")), value: res.status === 204 ? null : ((await res.json()) as unknown) };
}

/** Puts one record from the account here, whatever has happened to it since. */
async function take(t: Touched, seq: number, got: unknown, arrived: { docs: Set<string>; parts: Set<string> }): Promise<void> {
  const { kind, id, doc } = t;
  if (!SITE && doc === INKY) return marks.setMark(t, (m) => ({ ...m, base: Math.max(seq, m.base) }));
  if (!SITE && got === null && (await keepHere(t, seq))) return;
  // Pictures and scans come with their source.
  if (kind === "media") return marks.setMark(t, (m) => (seq > m.base ? { ...m, base: seq, up: got !== null } : m));
  for (let tries = 0; tries < 8; tries++) {
    const m = await marks.getMark(kind, id);
    if (m && seq <= m.base) return;
    if (kind === "doc" && page.unsaved(id)) await page.save();
    const local = await store.readRecord(kind, id);
    const touched = m ? m.dirty || (kind === "doc" && !!local && (local as Doc).updatedAt > (m.stamp ?? 0)) : local !== undefined;
    const o = settle(kind, local, touched, got, SITE);
    let next = o.set;
    if (kind === "source" && next && (got as { hasMedia?: boolean }).hasMedia && !(next as Source).media) {
      const media = await fetchRecord("media", id);
      if (media?.value) next = { ...(next as Source), media: media.value as Source["media"] };
      if (media) await marks.setMark({ kind: "media", id, doc }, (x) => ({ ...x, base: media.seq, up: !!media.value }));
    }
    // Saved again while we were deciding: decide again.
    if ((next !== undefined || o.remove) && !(await store.swapRecord(kind, id, local, next))) continue;
    await marks.setMark(t, (x) => ({
      ...x,
      doc,
      base: seq,
      dirty: o.dirty || x.rev !== (m?.rev ?? 0),
      gone: o.dirty ? x.gone : got === null,
      up: got !== null,
      ...(kind === "source" ? { full: got !== null && !(got as Source).partial } : {}),
      ...(kind === "doc" ? { stamp: ((next ?? local) as Doc | undefined)?.updatedAt, mine: x.mine || (!!local && !x.base) } : {}),
    }));
    if (o.lost) {
      const text = contentText(o.lost.content);
      await store.addVersion({ docId: id, at: o.lost.updatedAt, reason: "named", name: "Changed on two devices", words: text.split(/\s+/).filter(Boolean).length, content: o.lost.content });
    }
    if (o.whole === "ours") await marks.mark(...(await store.listRecords(id)));
    if (o.whole === "theirs") {
      for (const x of await marks.allMarks()) {
        if (x.doc !== id || !x.gone || !x.dirty || x.kind === "doc" || x.kind === "media") continue;
        await marks.setMark(x, (y) => ({ ...y, dirty: false, base: 0 }));
        const r = await fetchRecord(x.kind, x.id);
        if (r) await take({ kind: x.kind, id: x.id, doc: id }, r.seq, r.value, arrived);
      }
    }
    if (next !== undefined || o.remove || o.lost) (kind === "doc" ? arrived.docs : arrived.parts).add(doc);
    return;
  }
}

async function pull(): Promise<void> {
  for (;;) {
    const link = await marks.getLink();
    if (!link) return;
    const page = (await (await post("changes", JSON.stringify({ after: link.after }))).json()) as Changes;
    const arrived = { docs: new Set<string>(), parts: new Set<string>() };
    try {
      for (let i = 0; i < page.records.length; i += 4) {
        const some = await Promise.all(page.records.slice(i, i + 4).map(bodyOf));
        for (const r of some) if (r) await take({ kind: r.rec.kind, id: r.rec.id, doc: r.rec.doc }, r.seq, r.value, arrived);
      }
    } finally {
      tell({ docs: [...arrived.docs], parts: [...arrived.parts] });
    }
    await marks.setLink({ ...link, after: Math.max(link.after, page.upTo) });
    set({ bytes: page.bytes });
    if (!page.more) return;
  }
}
async function bodyOf(rec: RemoteRecord): Promise<{ rec: RemoteRecord; seq: number; value: unknown } | null> {
  // What this device sent itself.
  if (((await marks.getMark(rec.kind, rec.id))?.base ?? 0) >= rec.seq) return null;
  if (rec.gone || rec.kind === "media") return { rec, seq: rec.seq, value: rec.gone ? null : true };
  if (rec.body !== undefined) return { rec, seq: rec.seq, value: JSON.parse(rec.body) as unknown };
  const r = await fetchRecord(rec.kind, rec.id);
  return r ? { rec, ...r } : null;
}

/** How many changes are still to send, and what's online. */
async function tally(): Promise<Pick<SyncState, "waiting" | "online">> {
  const all = await marks.allMarks();
  const level = await levels();
  const online: SyncState["online"] = {};
  for (const m of all) {
    const l = m.kind === "doc" && !m.gone ? level(m.id) : "off";
    if (l !== "off" && l !== "unknown") online[m.id] = l;
  }
  const toSend = (m: Mark) => {
    const l = level(m.doc);
    return stays(l) ? !!m.up && (l === "off" || (m.dirty && !!m.gone)) : m.dirty;
  };
  return { waiting: all.filter((m) => m.kind !== "media" && toSend(m)).length, online };
}

/** Sends what changed here. Resolves to whether something had changed there too, so it's time to look again. */
async function push(force: boolean): Promise<{ again: boolean; full: boolean }> {
  let again = false;
  let full = false;
  const level = await levels();
  /** Taken off the website, but not deleted here. */
  const takeDown = (m: Mark) => !!m.up && (level(m.doc) === "off" || (m.kind === "media" && level(m.doc) === "lite"));
  // What stays on this computer isn't even read.
  const todo = (await marks.allMarks()).filter((m) => takeDown(m) || (m.dirty && (m.up || !stays(level(m.doc))))).sort(sendOrder);
  for (const m of todo) {
    const media = m.kind === "media";
    const how = level(m.doc);
    const saved = await store.readRecord(media ? "source" : m.kind, m.id);
    const value = media ? (saved as Source | undefined)?.media : saved;
    const done = (more: Partial<Mark>) => marks.setMark(m, (x) => ({ ...x, ...more, dirty: x.rev !== m.rev }));
    if (value === undefined || !isKept(m.kind, value) || takeDown(m)) {
      if (!m.base) {
        await done({ gone: true });
        continue;
      }
      const res = await post("remove", JSON.stringify({ kind: m.kind, id: m.id, doc: m.doc, base: m.base }));
      if (res.ok) await sent(((await res.json()) as { seq: number }).seq, (seq) => done({ gone: value === undefined || !isKept(m.kind, value), up: false, full: false, base: seq || m.base }));
      else again = true;
      continue;
    }
    // Not chosen: it stays here.
    if (stays(how) || (media && how !== "all")) continue;
    const lite = m.kind === "source" && (how === "lite" || (how === "kept" && !m.full));
    if ((!force || lite) && !isSettled(m.kind, value)) continue;
    // A new paper with nothing in it stays here until there is.
    if (m.kind === "doc" && !m.base && isBlank(value as Doc) && !(await store.listSources(m.id)).length) {
      await done({});
      continue;
    }
    const q = new URLSearchParams({ kind: m.kind, id: m.id, doc: m.doc, base: String(m.base) });
    const res = await post(`put?${q}`, JSON.stringify(outgoing(m.kind, value, lite)));
    if (res.ok) await sent(((await res.json()) as { seq: number }).seq, (seq) => done({ gone: false, up: true, base: seq, ...(m.kind === "source" ? { full: !lite && !(value as Source).partial } : {}), ...(m.kind === "doc" ? { stamp: (value as Doc).updatedAt } : {}) }));
    else if (res.status === 413) full = true;
    else again = true;
  }
  return { again, full };
}
/** Notes what was sent; when nothing else came in between, it needn't be fetched back. */
async function sent(seq: number, note: (seq: number) => Promise<void>) {
  await note(seq);
  const link = await marks.getLink();
  if (link && seq === link.after + 1) await marks.setLink({ ...link, after: seq });
}

async function pass(force: boolean): Promise<void> {
  if (!(await marks.getLink())) return;
  set({ on: true, state: "busy" });
  try {
    if (page.unsaved()) await page.save();
    let full = false;
    for (let round = 0; round < 5; round++) {
      await pull();
      const r = await push(force);
      full = r.full;
      if (!r.again) break;
    }
    const now = await tally();
    set({ state: full ? "full" : "idle", ...now, ...(now.waiting ? {} : { at: Date.now() }) });
  } catch (e) {
    set({ state: e instanceof Stop ? e.why : "offline", ...(await tally()) });
    if (!(e instanceof Stop)) console.error("sync", e);
  }
}

let running: Promise<void> | null = null;
let next = false;
/** Syncs now. `force`: also what would normally wait. Resolves when it's done, whether or not it worked. */
export async function syncNow(force = false): Promise<SyncState> {
  if (running && !force) {
    next = true;
    await running;
    return state;
  }
  await running;
  // One tab at a time; if another is at it, it'll tell us what came.
  running = (async () => {
    await navigator.locks.request(`${marks.databaseName()}-sync`, force ? {} : { ifAvailable: true }, async (lock) => {
      if (lock) await pass(force);
    });
  })().finally(() => (running = null));
  await running;
  if (next) {
    next = false;
    void syncNow();
  }
  return state;
}

/** Ties this device to an account. On the website the papers already here go to it too; on your own computer, only those you choose. Resolves to whether it's the first time. */
export async function connect(account: string): Promise<boolean> {
  const link = await marks.getLink();
  if (link?.account === account) return false;
  if (link) await marks.unlink();
  await marks.setLink({ key: "@", account, after: 0 });
  await marks.mark(...(await store.listRecords()));
  return true;
}
/**
 * Whether a paper on this computer goes online, and how much of its sources.
 * "off" takes it off the website, and so off the other devices; it stays here.
 */
export async function setLevel(docs: string[], level: Level): Promise<SyncState> {
  for (const id of docs) {
    await marks.putLevel(id, level);
    // Noted again, so that switching sends the sources with or without their full text.
    if (level !== "off") await marks.mark(...(await store.listRecords(id)));
  }
  set(await tally());
  return syncNow();
}

/** Papers stay here, and stop going to the account. */
export async function disconnect(): Promise<void> {
  await running;
  await marks.unlink();
  set({ on: false, state: "idle", waiting: 0, at: undefined, bytes: undefined, online: {} });
}

const SOON_MS = 3_000;
const MOST_MS = 20_000;
const LOOK_MS = 60_000;

/** Starts syncing whenever there's reason to. Call what it returns to stop. */
export function startSync(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let since = 0;
  const now = () => {
    clearTimeout(timer);
    since = 0;
    void syncNow();
  };
  const soon = (docs: string[]) => {
    // A paper that stays on this computer has nothing to send.
    if (!SITE && !docs.some((d) => state.online[d])) return;
    since ||= Date.now();
    clearTimeout(timer);
    timer = setTimeout(now, Math.max(0, Math.min(SOON_MS, since + MOST_MS - Date.now())));
    if (state.on && !state.waiting) set({ waiting: 1 });
  };
  typing = (doc) => doc && soon([doc]);
  const seen = () => now();
  const offs = [marks.onMark(soon)];
  document.addEventListener("visibilitychange", seen);
  window.addEventListener("online", seen);
  window.addEventListener("focus", seen);
  const every = setInterval(() => document.visibilityState === "visible" && state.state !== "signedOut" && now(), LOOK_MS);
  others = new BroadcastChannel(`${marks.databaseName()}-sync`);
  others.onmessage = (e: MessageEvent<Arrived>) => arrivals.forEach((f) => f(e.data));
  void (async () => {
    if (!(await marks.getLink())) return;
    set({ on: true });
    // A save just before the app closed may not have been noted.
    const by = new Map((await marks.allMarks()).map((m) => [m.key, m]));
    const missed = (await store.listDocs()).filter((d) => {
      const m = by.get(`doc:${d.id}`);
      return !m || (!m.dirty && d.updatedAt > (m.stamp ?? 0));
    });
    await marks.mark(...missed.map((d) => ({ kind: "doc" as const, id: d.id, doc: d.id })));
    now();
  })();
  return () => {
    offs.forEach((f) => f());
    typing = () => {};
    clearTimeout(timer);
    clearInterval(every);
    document.removeEventListener("visibilitychange", seen);
    window.removeEventListener("online", seen);
    window.removeEventListener("focus", seen);
    others?.close();
    others = null;
  };
}
