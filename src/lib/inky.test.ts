import { beforeEach, expect, it, vi } from "vitest";
import type { Doc } from "../types";
import type { Kinds } from "./kinds";
import type { View } from "./view";

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) });
const { canRun, describeForInky, describePapers, runInkyCall } = await import("./inky");
const { DEFAULT_ME, getMe, setMe } = await import("./me");
const { addRequest, getRequests, issueUrl, removeRequest } = await import("./requests");
const { DEFAULT_VIEW } = await import("./view");
const { defaultSettings } = await import("../commands/registry");
const { newDoc } = await import("./storage");

const h = (text: string, level = 2) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
const paper = (over: Partial<Doc>, ...content: unknown[]): Doc => ({ ...newDoc(), content: { type: "doc", content }, ...over });

function app(open: Doc | null = null) {
  let view: View = { ...DEFAULT_VIEW };
  let kinds: Kinds = {};
  let settings = defaultSettings();
  const undos = new Map<string, () => string | null>();
  const did: string[] = [];
  const env = {
    view: () => view,
    setView: (fn: (v: View) => View) => void (view = fn(view)),
    kinds: () => kinds,
    setKinds: (k: Kinds) => void (kinds = k),
    settings: () => settings,
    setSettings: (s: typeof settings) => void (settings = s),
    run: (id: string) => void did.push(`run ${id}`),
    onUndo: (id: string, fn: () => string | null) => void undos.set(id, fn),
    openDoc: () => open,
    papers: () => ["a", "b"],
    openPaper: async (id: string) => (did.push(`open ${id}`), id !== "gone"),
    newPaper: async (x: object) => void did.push(`new ${JSON.stringify(x)}`),
    askPaper: async (id: string, q: string) => (did.push(`ask ${id}: ${q}`), null),
    passedOn: false,
  };
  const call = (name: string, input: unknown, over = {}) => runInkyCall({ id: "x", name, input }, { ...env, ...over });
  return { env, call, did, undo: (id: string) => undos.get(id)!(), now: () => ({ view, kinds, settings }) };
}
beforeEach(() => setMe(DEFAULT_ME));

it("tells Inky about the papers, and nothing they say", () => {
  const secret = "The committee buried the report because its author objected.";
  const docs = [
    paper({ id: "a", title: "Rivers", mode: "report", setup: { ...newDoc().setup, assignment: "SECRET-ASSIGNMENT", thesis: "SECRET-THESIS", points: ["SECRET-POINT"], wordTarget: 900 } }, h("Rivers", 1), p(secret), h("Method"), p("SECRET-BODY")),
    // No heading: the title is its first line.
    paper({ id: "b", title: secret }, p(secret)),
  ];
  const { text, ids } = describePapers(docs, "a");
  expect(ids).toEqual(["a", "b"]);
  expect(text).toContain('P1 "Rivers" · report');
  expect(text).toContain("of 900 words");
  expect(text).toContain("headings: Method");
  expect(text.split("\n")[0]).toContain("open now");
  expect(text).not.toContain("SECRET");
  expect(text).not.toContain("because its author");
  const { env } = app(docs[0]);
  expect(describeForInky(env.settings(), env.view(), env.kinds(), docs[0], getMe())).not.toContain("SECRET");
});

it("can't run what only the writer should", () => {
  for (const id of ["outline", "home", "requests", "backup"]) expect(canRun(id)).toBe(true);
  for (const id of ["update-now", "new", "open-file", "proof-fix-all", "bold", "nonsense", "toString"]) expect(canRun(id)).toBe(false);
});

it("changes settings with no paper open, and puts them back", async () => {
  const a = app();
  const r = await a.call("change_settings", { theme: "dark", font: "times" });
  expect(a.now().view).toMatchObject({ theme: "dark", font: "times" });
  a.undo(r.change!.id);
  expect(a.now().view).toMatchObject({ theme: DEFAULT_VIEW.theme, font: DEFAULT_VIEW.font });
  expect(await a.call("change_settings", { side_panel_order: ["sources"] })).toMatchObject({ failed: true, result: expect.stringMatching(/which kind/) });
  await a.call("change_settings", { kind: "story", side_panel_order: ["sources"], font: "georgia" });
  // For stories only: everything else looks as it did.
  expect(a.now().kinds.story).toMatchObject({ look: { font: "georgia" } });
  expect(a.now().kinds.story!.panel![0]).toBe("sources");
  expect(a.now().view.font).toBe(DEFAULT_VIEW.font);
});

it("a command that needs a paper says so, rather than pretending", async () => {
  expect(await app().call("run_command", { id: "outline" })).toMatchObject({ failed: true });
  const a = app(paper({}));
  expect((await a.call("run_command", { id: "outline" })).failed).toBeUndefined();
  expect(a.did).toEqual(["run outline"]);
});

it("hands a paper's business to its chat, once", async () => {
  const a = app();
  await a.call("ask_paper_chat", { paper: "P2", request: "Sharpen my thesis" });
  expect(a.did).toEqual(["ask b: Sharpen my thesis"]);
  expect(await a.call("ask_paper_chat", { request: "x" })).toMatchObject({ failed: true });
  expect(await a.call("ask_paper_chat", { paper: "P9", request: "x" })).toMatchObject({ failed: true });
  expect(await a.call("ask_paper_chat", { paper: "P1", request: "x" }, { passedOn: true })).toMatchObject({ failed: true });
  expect(a.did).toHaveLength(1);
});

it("renames and restyles itself, with undo", async () => {
  const a = app();
  const r = await a.call("change_inky", { name: "  Professor\nBlotsworth the Third ", ink: "berry", wear: "bow" });
  expect(getMe()).toMatchObject({ name: "Professor Blotsworth", ink: "berry", wear: "bow" });
  expect(r.change!.see).toBe("inky-look");
  a.undo(r.change!.id);
  expect(getMe()).toEqual(DEFAULT_ME);
  expect(await a.call("change_inky", { ink: "blue" })).toMatchObject({ failed: true });
});

it("keeps requests here until they're posted", async () => {
  const a = app();
  const r = await a.call("request_feature", { title: "A word of the day", details: "On Home." });
  expect(getRequests()).toMatchObject([{ title: "A word of the day", details: "On Home." }]);
  expect(getRequests()[0].openedAt).toBeUndefined();
  a.undo(r.change!.id);
  expect(getRequests()).toEqual([]);
  const one = addRequest("x", "y");
  removeRequest(one.id)();
  expect(getRequests()).toHaveLength(1);
});

it("fills in GitHub's form, and never makes an address too long for it", () => {
  const u = new URL(issueUrl({ title: "a & b #1", details: "é?\nx" }));
  expect(u.origin + u.pathname).toBe("https://github.com/ashpfife/paper-editor/issues/new");
  expect(u.searchParams.get("title")).toBe("a & b #1");
  expect(u.searchParams.get("body")).toMatch(/^é\?\nx\n\nInkling /);
  expect(issueUrl({ title: "t", details: "漢字😀".repeat(900) }).length).toBeLessThanOrEqual(7010);
});
