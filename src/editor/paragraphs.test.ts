import { describe, expect, it } from "vitest";
import { Schema, type Node as PMNode } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { fromGroups, insertTitles, missingTitles, normalizePlan, paragraphNumberAt, placeAt, planFor, planFromDraft, toGroups } from "./paragraphs";
import type { PlanEntry } from "../types";

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "text*" },
    heading: { group: "block", content: "text*", attrs: { level: { default: 2 } } },
    text: {},
  },
});
const p = (t: string) => schema.node("paragraph", null, t ? [schema.text(t)] : []);
const h = (t: string) => schema.node("heading", null, [schema.text(t)]);

/** Position just inside the start of the i-th top-level node. */
function inside(doc: PMNode, i: number): number {
  let pos = 0;
  for (let j = 0; j < i; j++) pos += doc.child(j).nodeSize;
  return pos + 1;
}

describe("paragraphNumberAt", () => {
  const doc = schema.node("doc", null, [h("Title"), p("Intro."), p(""), p("Body one."), h("Part 2"), p("Body two.")]);

  it("counts paragraphs with text, skipping headings and empty lines", () => {
    expect(paragraphNumberAt(doc, inside(doc, 1))).toBe(1);
    expect(paragraphNumberAt(doc, inside(doc, 3))).toBe(2);
    expect(paragraphNumberAt(doc, inside(doc, 5))).toBe(3);
  });

  it("counts the empty line the cursor is on (a paragraph being started)", () => {
    expect(paragraphNumberAt(doc, inside(doc, 2))).toBe(2);
  });

  it("is null in a heading", () => {
    expect(paragraphNumberAt(doc, inside(doc, 0))).toBeNull();
  });
});

const e = (idea: string, section?: string): PlanEntry => ({ id: idea, type: "body", idea, goal: "", info: "", ...(section !== undefined ? { section: { title: section, role: "body" } } : {}) });

describe("sections", () => {
  const plan = [e("a", "Introduction"), e("b", "Three types"), e("c"), e("d", "Conclusion")];
  const at = (doc: PMNode, i: number) => placeAt(doc, inside(doc, i), plan).planned;

  it("follows the headings, so an extra paragraph shifts nothing after it", () => {
    const doc = schema.node("doc", null, [h("INTRODUCTION"), p("One."), p("Two."), h("2. Three types"), p("Three."), p("Four."), h("Conclusion"), p("Five.")]);
    expect([1, 2, 4, 5, 7].map((i) => at(doc, i))).toEqual([1, null, 2, 3, 4]);
    expect(placeAt(doc, inside(doc, 7), plan).paragraph).toBe(5);
  });
  it("counts straight through when the titles aren't in the draft", () => {
    const doc = schema.node("doc", null, [h("My paper"), p("One."), p("Two."), p("Three.")]);
    expect([1, 2, 3].map((i) => at(doc, i))).toEqual([1, 2, 3]);
  });
  it("has no plan for a section the writer added", () => {
    const doc = schema.node("doc", null, [p("Before."), h("Introduction"), p("One."), h("An aside"), p("Two."), h("Conclusion"), p("Three.")]);
    expect([0, 2, 4, 6].map((i) => at(doc, i))).toEqual([null, 1, null, 4]);
  });
  it("says which section, and where in it", () => {
    expect(planFor(plan, 3)?.section).toEqual({ title: "Three types", role: "body", paragraph: 2, of: 2 });
  });
  it("groups and flattens without losing anything", () => {
    const flat = [e("lead"), ...plan];
    expect(toGroups(flat).map((g) => [g.titled, g.title, g.entries.length])).toEqual([[false, "", 1], [true, "Introduction", 1], [true, "Three types", 2], [true, "Conclusion", 1]]);
    expect(fromGroups(toGroups(flat))).toEqual(flat);
    // An emptied section keeps its title; blanks at the end go.
    const g = toGroups(flat);
    g[1].entries = [];
    g[3].entries.push({ ...e(""), id: "x" });
    expect(fromGroups(g).map((x) => x.section?.title ?? x.idea)).toEqual(["lead", "Introduction", "Three types", "c", "Conclusion"]);
  });
  it("starts from a draft's headings", () => {
    const doc = schema.node("doc", null, [schema.node("heading", { level: 1 }, [schema.text("Frames")]), h("Introduction"), p("One."), p("Two."), h("Three types"), h("Conclusion"), p("End.")]);
    expect(planFromDraft(doc).map((x) => [x.section?.title, x.type])).toEqual([["Introduction", "intro"], [undefined, "intro"], ["Three types", "body"], ["Conclusion", "conclusion"]]);
    expect(planFromDraft(schema.node("doc", null, [schema.node("heading", { level: 1 }, [schema.text("Only a title")]), p("One.")]))).toEqual([]);
  });
  it("puts missing titles in the draft, in order", () => {
    const put = (doc: PMNode) => {
      const view = { state: EditorState.create({ doc }), dispatch(tr: any) { this.state = this.state.apply(tr); } };
      insertTitles(view as unknown as EditorView, plan);
      const out: string[] = [];
      view.state.doc.forEach((n) => out.push(n.type.name === "heading" ? `# ${n.textContent}` : n.textContent));
      return { out, view };
    };
    const { out, view } = put(schema.node("doc", null, [p("")]));
    expect(out).toEqual(["# Introduction", "", "# Three types", "", "# Conclusion", ""]);
    expect(view.state.selection.$head.index(0)).toBe(1);
    expect(missingTitles(view.state.doc, plan)).toEqual([]);
    expect(put(schema.node("doc", null, [p("Hello."), h("Three types"), p("Body."), p("")])).out).toEqual(["Hello.", "# Introduction", "", "# Three types", "Body.", "# Conclusion", "", ""]);
  });
});

describe("planFor", () => {
  const plan = [
    { id: "a", type: "intro" as const, idea: " Intro: the commute ", goal: "Hook the reader", info: "54 minutes a day\nThesis last" },
    { id: "b", type: "body" as const, idea: "", goal: "", info: "  " },
  ];
  it("gives that paragraph's plan, trimmed", () => {
    expect(planFor(plan, 1)).toEqual({
      paragraph: 1,
      of: 2,
      type: "intro",
      idea: "Intro: the commute",
      goal: "Hook the reader",
      info: "54 minutes a day\nThesis last",
    });
  });
  it("is null for a blank entry, past the end, or no paragraph", () => {
    expect(planFor(plan, 2)).toBeNull();
    expect(planFor(plan, 3)).toBeNull();
    expect(planFor(plan, null)).toBeNull();
    expect(planFor(undefined, 1)).toBeNull();
  });
});

describe("normalizePlan", () => {
  it("turns an old plan / points entry into idea / info, with a default type", () => {
    const [a, b] = normalizePlan([
      { id: "a", plan: "Intro", points: "one\ntwo" },
      { id: "b", plan: "Body", points: "", type: "nonsense" },
    ]);
    expect(a).toEqual({ id: "a", type: "intro", idea: "Intro", goal: "", info: "one\ntwo" });
    expect(b.type).toBe("body");
  });
  it("keeps the new shape as it is", () => {
    const e = { id: "c", type: "conclusion", idea: "i", goal: "g", info: "x" };
    expect(normalizePlan([e])).toEqual([e]);
  });
  it("is empty for anything that isn't a list", () => {
    expect(normalizePlan(undefined)).toEqual([]);
  });
});
