import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { Citation, WorksCited } from "./citations";
import { CantWrite, findText, stretch } from "./chatWrite";

const schema = getSchema([StarterKit, Citation, WorksCited]);
const p = (...c: (string | object)[]) => schema.node("paragraph", null, c.map((x) => (typeof x === "string" ? schema.text(x) : (x as never))));
const cite = schema.node("citation", { items: [{ id: "c", page: "4" }], runs: [{ text: "(Chen 4)" }] });
const doc = schema.node("doc", null, [
  schema.node("heading", { level: 1 }, [schema.text("Remote work")]),
  p("New hires don\u2019t overhear \u201cthe tour\u201d ", cite, ". Then they ask."),
  p("Then they ask again."),
]);
const words = (find: string) => {
  const { from, to } = findText(doc, find);
  return doc.textBetween(from, to, "|");
};

describe("finding the words the chat means", () => {
  it("matches through curly quotes and citations, and gives real places", () => {
    expect(words(`don't overhear "the tour"`)).toBe("don\u2019t overhear \u201cthe tour\u201d");
    expect(words("(Chen 4). Then")).toBe("(Chen 4). Then");
    expect(words("# Remote work")).toBe("Remote work");
  });
  it("matches whole paragraphs together", () => {
    expect(words("Then they ask.\n\nThen they ask again.")).toBe("Then they ask.|Then they ask again.");
  });
  it("won't guess", () => {
    expect(() => findText(doc, "Then they ask")).toThrow(/more than once/);
    expect(() => findText(doc, "nothing like it")).toThrow(CantWrite);
    expect(() => findText(doc, " ")).toThrow(CantWrite);
  });
});

describe("the stretch that changed", () => {
  const d = (...c: string[]) => schema.node("doc", null, c.map((x) => p(x)));
  it("covers just the change, repeated letters included", () => {
    const s = stretch(d("one", "aaa", "three"), d("one", "aaaa", "three"))!;
    expect(s.newTo - s.from - (s.oldTo - s.from)).toBe(1);
    expect(s.oldTo).toBeGreaterThanOrEqual(s.from);
    expect(stretch(d("one"), d("one"))).toBeNull();
  });
  it("leaves the list of works out", () => {
    const list = schema.node("worksCited", { entries: [{ id: "c", runs: [{ text: "Chen." }] }] });
    const a = schema.node("doc", null, [p("one"), p("two")]);
    const b = schema.node("doc", null, [p("one!"), p("two"), list]);
    expect(stretch(a, b)).toEqual({ from: 4, oldTo: 4, newTo: 5 });
  });
});
