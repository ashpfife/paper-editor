// What to do when the account has something newer than this device: take it,
// keep ours, or put the two together. Nothing here reads or writes anything, so
// every case can be tested (syncRules.test.ts). The rule behind them all:
// writing is never thrown away. When two devices changed the same paper, the
// later one stays and the other goes into its earlier versions.

import type { RecordKind } from "../../shared/account";
import type { ChatThread, Doc, Source, Version } from "../types";
import { contentText } from "./docText";

export type ChatRecord = { docId: string; messages: { role: "user" | "assistant"; content: string }[]; threads?: ChatThread[]; open?: string[] };

/** A source without its full text: its name, details, and what the AI took from it. */
export function partOf(s: Source): Source {
  if (s.partial || (!s.text && !s.media)) return s;
  const { media: _m, ...rest } = s;
  return { ...rest, text: "", partial: true };
}

/** What's sent of a record: not where the cursor is, or folders on this computer. `lite`: nor a source's full text. */
export function outgoing(kind: RecordKind, value: unknown, lite = false): unknown {
  if (kind === "source" && lite) value = partOf(value as Source);
  if (kind === "doc") {
    const { cursor: _c, sourceFolder: _f, ...d } = value as Doc;
    return d;
  }
  if (kind === "source") {
    const { media, folder: _f, ...s } = value as Source;
    return { ...s, ...(media ? { hasMedia: true } : {}) };
  }
  if (kind === "chat") {
    const { open: _o, ...c } = value as ChatRecord;
    return c;
  }
  return value;
}

/** What arrived, with what belongs to this device put back. `follow`: see `settle`. */
export function incoming(kind: RecordKind, got: unknown, local: unknown, follow = false): unknown {
  if (kind === "doc") {
    const l = local as Doc | undefined;
    return { ...(got as Doc), ...(l?.cursor ? { cursor: l.cursor } : {}), ...(l?.sourceFolder ? { sourceFolder: l.sourceFolder } : {}) };
  }
  if (kind === "source") {
    const { hasMedia: _h, ...s } = got as Source & { hasMedia?: boolean };
    const l = local as Source | undefined;
    const folder = l?.folder ? { folder: l.folder } : {};
    if (s.partial) {
      if (follow || !l || l.partial) return { ...s, ...folder };
      // The full text stayed here when it was sent.
      const { partial: _p, ...known } = s;
      return { ...known, text: l.text, ...(l.media ? { media: l.media } : {}), ...folder };
    }
    return { ...s, ...(l?.media ? { media: l.media } : {}), ...folder };
  }
  if (kind === "chat") {
    const open = (local as ChatRecord | undefined)?.open;
    return { ...(got as ChatRecord), ...(open ? { open } : {}) };
  }
  return got;
}

/** As text, with keys in order, so the same thing is always the same text. */
export function plain(v: unknown): string {
  return JSON.stringify(v, (_k, x: unknown) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x,
  );
}
const withoutTime = (kind: RecordKind, v: unknown) => (kind === "doc" ? { ...(outgoing(kind, v) as Doc), updatedAt: 0 } : outgoing(kind, v));
/** The same but for when it was saved and what's only this device's. */
export const same = (kind: RecordKind, a: unknown, b: unknown) => plain(withoutTime(kind, a)) === plain(withoutTime(kind, b));

/** A paper nobody has put anything in: not worth sending. */
export function isBlank(d: Doc): boolean {
  const s = d.setup;
  return !contentText(d.content).trim() && !JSON.stringify(d.content ?? "").includes('"image"') && !s.assignment && !s.thesis && !s.points.length && !s.requirements.length && !d.plan?.length;
}

/** Two copies of a paper's chats: every chat, and of each the one added to last. */
export function mergeThreads(a: ChatThread[], b: ChatThread[]): ChatThread[] {
  const by = new Map(a.map((t) => [t.id, t]));
  for (const t of b) {
    const mine = by.get(t.id);
    if (!mine || t.at > mine.at || (t.at === mine.at && t.messages.length > mine.messages.length)) by.set(t.id, t);
  }
  return [...by.values()].sort((x, y) => y.at - x.at);
}

export type Outcome = {
  /** Save this here. */
  set?: unknown;
  /** Delete it here. */
  remove?: true;
  /** Ours still has to be sent. */
  dirty: boolean;
  /** The writing that didn't stay, for the earlier versions. */
  lost?: Doc;
  /** A paper deleted on one device and worked on in another stays: everything it had is ours to send again, or theirs to fetch. */
  whole?: "ours" | "theirs";
};

/** `local`: what's here, if anything. `touched`: changed (or deleted) here since we last matched. `got`: what the account has; null if deleted there. `follow`: when the account has a source without its full text, let go of it here too (the website, which would otherwise send it back). */
export function settle(kind: RecordKind, local: unknown, touched: boolean, got: unknown, follow = false): Outcome {
  if (got === null) {
    if (local === undefined) return { dirty: false };
    if (!touched) return { remove: true, dirty: false };
    return { dirty: true, ...(kind === "doc" ? { whole: "ours" as const } : {}) };
  }
  const theirs = incoming(kind, got, local, follow);
  if (local === undefined) {
    if (!touched) return { set: theirs, dirty: false };
    // Deleted here, worked on there: a paper comes back; a source or chat stays gone.
    return kind === "doc" ? { set: theirs, dirty: false, whole: "theirs" } : { dirty: true };
  }
  if (same(kind, local, theirs)) return { dirty: false };
  if (!touched) return { set: theirs, dirty: false };
  if (kind === "chat") {
    const a = local as ChatRecord;
    const b = theirs as ChatRecord;
    const threads = mergeThreads(a.threads ?? [], b.threads ?? []);
    const merged: ChatRecord = { ...b, threads, messages: (threads[0]?.messages ?? []).map(({ role, content }) => ({ role, content })) };
    return { set: merged, dirty: !same(kind, merged, theirs) };
  }
  if (kind === "source") {
    const a = local as Source;
    const b = theirs as Source;
    // Ours stays, with or without the full text as the account has it.
    if (follow && b.partial && !a.partial) return { set: partOf(a), dirty: true };
    if (a.partial && !b.partial) {
      const { partial: _p, ...known } = a;
      return { set: { ...known, text: b.text }, dirty: true };
    }
  }
  if (kind !== "doc") return { dirty: true };
  const mine = local as Doc;
  const other = theirs as Doc;
  const keepMine = mine.updatedAt >= other.updatedAt;
  const loser = keepMine ? other : mine;
  const differs = plain(mine.content) !== plain(other.content) && !!contentText(loser.content).trim();
  return { ...(keepMine ? { dirty: true } : { set: theirs, dirty: false }), ...(differs ? { lost: loser } : {}) };
}

/** Whether a record is one the account keeps. */
export function isKept(kind: RecordKind, value: unknown): boolean {
  if (kind === "version") return (value as Version).reason === "named";
  return true;
}
/** Not while it's being read: the other device would start reading it too. */
export const isSettled = (kind: RecordKind, value: unknown) => kind !== "source" || !["queued", "reading"].includes((value as Source).status);

/** The order changes are sent in: deleted papers first, and a paper after everything it points at. */
export function sendOrder(a: { kind: RecordKind; gone?: boolean }, b: { kind: RecordKind; gone?: boolean }): number {
  const at = (m: { kind: RecordKind; gone?: boolean }) => (m.kind === "doc" ? (m.gone ? 0 : 9) : ["media", "source", "chat", "version"].indexOf(m.kind) + 1);
  return at(a) - at(b);
}
