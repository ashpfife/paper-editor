import { describe, expect, it } from "vitest";
import { Schema, type Node as PMNode } from "@tiptap/pm/model";
import { normalizePlan, paragraphNumberAt, planFor } from "./paragraphs";

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "text*" },
    heading: { group: "block", content: "text*" },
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
