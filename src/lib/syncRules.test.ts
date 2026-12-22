import { describe, expect, it } from "vitest";
import type { ChatThread, Doc, Source } from "../types";
import { incoming, isBlank, isSettled, mergeThreads, outgoing, same, sendOrder, settle, type ChatRecord } from "./syncRules";

const para = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
const doc = (over: Partial<Doc> = {}): Doc => ({
  id: "d",
  title: "A paper",
  createdAt: 1,
  updatedAt: 10,
  setup: { assignment: "", thesis: "", points: [], requirements: [] },
  content: para("one"),
  coverage: { requirements: {}, currentPoint: null, nextPoint: null },
  activeDirection: null,
  ...over,
});
const source = (over: Partial<Source> = {}): Source => ({ id: "s", docId: "d", name: "notes", kind: "text", text: "t", truncated: false, addedAt: 1, status: "ready", ...over });
const thread = (id: string, at: number, ...said: string[]): ChatThread => ({ id, at, messages: said.map((content) => ({ role: "user", content })) });
const chat = (...threads: ChatThread[]): ChatRecord => ({ docId: "d", messages: [], threads });

describe("what's sent", () => {
  it("leaves out what belongs to this device, and puts it back on arrival", () => {
    const mine = doc({ cursor: { anchor: 3, head: 3 }, sourceFolder: "C:/papers" });
    const sent = outgoing("doc", mine);
    expect(sent).not.toHaveProperty("cursor");
    expect(sent).not.toHaveProperty("sourceFolder");
    expect(incoming("doc", sent, mine)).toEqual(mine);

    const scan = source({ media: { kind: "pdf", data: "abc" } as never, folder: { name: "a", size: 1, mtimeMs: 1 } });
    expect(outgoing("source", scan)).toMatchObject({ hasMedia: true });
    expect(JSON.stringify(outgoing("source", scan))).not.toContain("abc");
    expect(incoming("source", outgoing("source", scan), scan)).toEqual(scan);
  });
  it("tells a real change from a look", () => {
    expect(same("doc", doc(), doc({ updatedAt: 99, cursor: { anchor: 1, head: 1 } }))).toBe(true);
    expect(same("doc", doc(), doc({ title: "Another" }))).toBe(false);
  });
  it("knows a paper with nothing in it", () => {
    expect(isBlank(doc({ content: null }))).toBe(true);
    expect(isBlank(doc({ content: para("") }))).toBe(true);
    expect(isBlank(doc())).toBe(false);
    expect(isBlank(doc({ content: null, setup: { assignment: "Write.", thesis: "", points: [], requirements: [] } }))).toBe(false);
  });
  it("waits for a source that's being read", () => {
    expect(isSettled("source", source({ status: "reading" }))).toBe(false);
    expect(isSettled("source", source())).toBe(true);
  });
  it("sends deleted papers first and changed ones last", () => {
    const list = [{ kind: "doc" as const }, { kind: "source" as const }, { kind: "media" as const }, { kind: "doc" as const, gone: true }];
    expect(list.sort(sendOrder).map((x) => x.kind + (x.gone ? " gone" : ""))).toEqual(["doc gone", "media", "source", "doc"]);
  });
});

describe("a source sent without its full text", () => {
  const read = { digest: { title: "T", points: [{ text: "p", quote: "q" }] } } as never;
  const scan = source({ ...(read as object), text: "The whole of it.", media: { kind: "pdf", data: "abc" } as never });
  it("keeps the full text and pictures to this computer", () => {
    const sent = outgoing("source", scan, true) as Source;
    expect(JSON.stringify(sent)).not.toMatch(/whole of it|abc|hasMedia/);
    expect(sent).toMatchObject({ partial: true, text: "", digest: { title: "T" } });
  });
  it("comes back without touching the full text here", () => {
    const sent = outgoing("source", scan, true) as Source;
    expect(incoming("source", sent, scan)).toEqual(scan);
    const o = settle("source", scan, false, { ...sent, digestKey: "new" });
    expect(o).toEqual({ set: { ...scan, digestKey: "new" }, dirty: false });
  });
  it("is let go of on the website", () => {
    const sent = outgoing("source", scan, true) as Source;
    expect(settle("source", scan, false, sent, true).set).toEqual(sent);
    const o = settle("source", { ...scan, digestKey: "x" }, true, sent, true);
    expect(o).toMatchObject({ dirty: true, set: { partial: true, text: "", digestKey: "x" } });
    expect(o.set).not.toHaveProperty("media");
  });
  it("gets its full text when that's chosen after all", () => {
    const sent = outgoing("source", source({ text: "All." }), true);
    expect(settle("source", sent, false, source({ text: "All." }), true).set).toEqual(source({ text: "All." }));
  });
  it("is the same for one with nothing to leave out", () => {
    const book = source({ kind: "manual", text: "" });
    expect(outgoing("source", book, true)).toEqual(book);
  });
});

describe("a paper changed elsewhere", () => {
  it("is taken when this device left it alone", () => {
    const got = doc({ updatedAt: 5, content: para("two") });
    expect(settle("doc", doc(), false, got)).toEqual({ set: got, dirty: false });
  });
  it("needs nothing when both are the same", () => {
    expect(settle("doc", doc(), true, doc({ updatedAt: 50 }))).toEqual({ dirty: false });
  });
  it("wins if it's later, and what was here is kept", () => {
    const mine = doc();
    const got = doc({ updatedAt: 20, content: para("two") });
    expect(settle("doc", mine, true, got)).toEqual({ set: got, dirty: false, lost: mine });
  });
  it("loses if it's earlier, and is kept all the same", () => {
    const got = doc({ updatedAt: 5, content: para("two") });
    expect(settle("doc", doc(), true, got)).toEqual({ dirty: true, lost: got });
  });
  it("leaves no copy behind when the writing is the same", () => {
    expect(settle("doc", doc({ title: "x" }), true, doc({ updatedAt: 5 }))).toEqual({ dirty: true });
  });
});

describe("deleting", () => {
  it("carries over", () => {
    expect(settle("doc", doc(), false, null)).toEqual({ remove: true, dirty: false });
    expect(settle("source", undefined, true, null)).toEqual({ dirty: false });
  });
  it("loses to writing, on either side", () => {
    expect(settle("doc", doc(), true, null)).toEqual({ dirty: true, whole: "ours" });
    expect(settle("doc", undefined, true, doc())).toEqual({ set: doc(), dirty: false, whole: "theirs" });
  });
  it("a source stays deleted even if it was read again elsewhere", () => {
    expect(settle("source", undefined, true, source())).toEqual({ dirty: true });
  });
});

describe("chats", () => {
  it("are put together, each as it was last added to", () => {
    const a = [thread("x", 5, "hi", "more"), thread("y", 1, "only here")];
    const b = [thread("x", 3, "hi"), thread("z", 9, "only there")];
    expect(mergeThreads(a, b).map((t) => [t.id, t.messages.length])).toEqual([
      ["z", 1],
      ["x", 2],
      ["y", 1],
    ]);
  });
  it("go back only if ours had something theirs didn't", () => {
    const more = settle("chat", chat(thread("x", 5, "hi")), true, chat(thread("z", 9, "yo")));
    expect((more.set as ChatRecord).threads).toHaveLength(2);
    expect(more.dirty).toBe(true);
    const less = settle("chat", chat(thread("x", 5, "hi")), true, { ...chat(thread("x", 6, "hi", "and")), messages: [{ role: "user", content: "hi" }, { role: "user", content: "and" }] });
    expect(less.dirty).toBe(false);
  });
});
