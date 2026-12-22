import { describe, expect, it } from "vitest";
import { featuresOf } from "../../shared/modes";
import { lookOf, movePart, normalizeKinds, panelOrder, withKind } from "./kinds";
import { DEFAULT_VIEW } from "./view";

describe("defaults for each kind of writing", () => {
  it("moves a part before or after another", () => {
    const o = panelOrder({}, "essay");
    expect(movePart(o, "sources", "next", false)[0]).toBe("sources");
    expect(movePart(o, "next", "words", true).slice(0, 2)).toEqual(["words", "next"]);
    expect(movePart(o, "next", "next", true)).toBe(o);
  });
  it("keeps only what differs, kind by kind", () => {
    let k = withKind({}, "story", { panel: movePart(panelOrder({}, "story"), "words", "next", false) });
    expect(panelOrder(k, "story")[0]).toBe("words");
    expect(panelOrder(k, "essay")[0]).toBe("next");
    k = withKind(k, "story", { panel: panelOrder({}, "story") });
    expect(k).toEqual({});
    expect(withKind({}, "story", { features: { sources: false, plan: true } })).toEqual({});
    expect(withKind({}, "story", { features: { sources: true } })).toEqual({ story: { features: { sources: true } } });
  });
  it("puts parts a saved order doesn't know where they belong", () => {
    const k = normalizeKinds({ essay: { panel: ["sources", "next", "nonsense", "next"] }, poem: { hidden: ["next"] } });
    const o = panelOrder(k, "essay");
    expect(o.slice(0, 2)).toEqual(["sources", "todo"]);
    expect(new Set(o).size).toBe(7);
    expect(Object.keys(k)).toEqual(["essay"]);
  });
  it("reads saved looks safely", () => {
    const k = normalizeKinds({ free: { look: { font: "wingdings", textSize: 900 }, hidden: ["words", 3], style: "harvard" } });
    expect(k.free!.look).toEqual(lookOf({ ...DEFAULT_VIEW, textSize: 32 }));
    expect(k.free!.hidden).toEqual(["words"]);
    expect(k.free!.style).toBeUndefined();
  });
  it("a paper's own choice wins over the kind's default, and what's written stays in sight", () => {
    expect(featuresOf({ mode: "story" }, {}, { sources: true }).sources).toBe(true);
    expect(featuresOf({ mode: "story", features: { sources: false } }, {}, { sources: true }).sources).toBe(false);
    expect(featuresOf({}, { plan: true }, { plan: false }).plan).toBe(true);
    expect(featuresOf({}, {}, { plan: false }).plan).toBe(false);
  });
});
