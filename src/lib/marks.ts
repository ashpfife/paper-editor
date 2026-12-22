// What the account has of each paper, source and chat on this device, and what
// has changed here since. Written by storage.ts as things are saved, read by
// sync.ts. In a database of its own, so the papers' database stays one that
// earlier versions of Inkling can open. Empty, and left alone, until you sign in.

import { openDB, type IDBPDatabase } from "idb";
import type { RecordKind } from "../../shared/account";

export type Mark = {
  /** `kind:id`. */
  key: string;
  kind: RecordKind;
  id: string;
  doc: string;
  /** The account's number for it when we last matched; 0 if it isn't there. */
  base: number;
  /** Changed here since. */
  dirty: boolean;
  /** Goes up with each change here, so one made while an earlier one is sent isn't missed. */
  rev: number;
  /** Deleted here. */
  gone?: boolean;
  /** A paper's updatedAt when we last matched. */
  stamp?: number;
  /** The account has it now. */
  up?: boolean;
  /** Of a paper: it was on this computer before it was online, so deleting it there leaves it here. */
  mine?: boolean;
  /** Of a source: the account has its full text. */
  full?: boolean;
};
/** Whether a paper on this computer goes online: with everything, without its sources' full text, or not at all. */
export type Level = "all" | "lite" | "off";
type Choice = { key: string; choice: Level; doc: string };
/** Which account, and how far through its changes we are. */
export type Link = { key: "@"; account: string; after: number };

let name = "paper-editor";
/** The website keeps each account's papers apart in the browser. Called before anything is opened. */
export function useDatabase(n: string) {
  name = n;
}
export const databaseName = () => name;

let opened: Promise<IDBPDatabase> | null = null;
const db = () =>
  (opened ??= openDB(`${name}-sync`, 1, {
    upgrade: (d) => void d.createObjectStore("marks", { keyPath: "key" }),
    blocking: (_a, _b, e) => (e.target as IDBDatabase).close(),
  }));

let linked: Promise<Link | undefined> | null = null;
/** The account this device's papers go to, if any. */
export function getLink(): Promise<Link | undefined> {
  return (linked ??= db()
    .then((d) => d.get("marks", "@") as Promise<Link | undefined>)
    .catch(() => undefined));
}
export async function setLink(l: Link): Promise<void> {
  await (await db()).put("marks", l);
  linked = Promise.resolve(l);
}
/** Forgets the account. The papers here stay. */
export async function unlink(): Promise<void> {
  await (await db()).clear("marks");
  linked = Promise.resolve(undefined);
}
/** Closes and deletes both databases (signing out of the website). */
export async function dropDatabases(): Promise<void> {
  (await opened)?.close();
  await Promise.all(
    [name, `${name}-sync`].map(
      (n) =>
        new Promise<void>((done) => {
          const r = indexedDB.deleteDatabase(n);
          r.onsuccess = r.onerror = r.onblocked = () => done();
        }),
    ),
  );
}

const listeners = new Set<(docs: string[]) => void>();
/** Told which papers have changed here. */
export function onMark(f: (docs: string[]) => void): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}

const keyOf = (kind: RecordKind, id: string) => `${kind}:${id}`;
export type Touched = { kind: RecordKind; id: string; doc: string; gone?: boolean };

/** Notes changes made here. Does nothing unless signed in. */
export async function mark(...changes: Touched[]): Promise<void> {
  if (!changes.length || !(await getLink())) return;
  const tx = (await db()).transaction("marks", "readwrite");
  for (const c of changes) {
    const key = keyOf(c.kind, c.id);
    const was = (await tx.store.get(key)) as Mark | undefined;
    await tx.store.put({ ...was, key, kind: c.kind, id: c.id, doc: c.doc, base: was?.base ?? 0, dirty: true, rev: (was?.rev ?? 0) + 1, gone: c.gone } satisfies Mark);
  }
  await tx.done;
  const docs = [...new Set(changes.map((c) => c.doc))];
  listeners.forEach((f) => f(docs));
}

/** What was chosen for each paper; one that nobody has chosen for isn't in it. */
export async function getLevels(): Promise<Map<string, Level>> {
  const all = (await (await db()).getAll("marks")) as (Mark | Link | Choice)[];
  return new Map(all.filter((x): x is Choice => "choice" in x).map((x) => [x.doc, x.choice]));
}
export async function putLevel(doc: string, choice: Level): Promise<void> {
  await (await db()).put("marks", { key: `choice:${doc}`, doc, choice } satisfies Choice);
}

export async function getMark(kind: RecordKind, id: string): Promise<Mark | undefined> {
  return (await db()).get("marks", keyOf(kind, id));
}
export async function allMarks(): Promise<Mark[]> {
  return ((await (await db()).getAll("marks")) as (Mark | Link | Choice)[]).filter((m): m is Mark => "kind" in m);
}
/** Changes a mark as it is now, not as it was read. `t` is for one that isn't there yet. */
export async function setMark(t: Touched, fn: (m: Mark) => Mark): Promise<void> {
  const tx = (await db()).transaction("marks", "readwrite");
  const key = keyOf(t.kind, t.id);
  const was = ((await tx.store.get(key)) as Mark | undefined) ?? { key, kind: t.kind, id: t.id, doc: t.doc, base: 0, dirty: false, rev: 0 };
  await tx.store.put(fn(was));
  await tx.done;
}
