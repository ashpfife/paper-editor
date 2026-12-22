import { describe, expect, it } from "vitest";
import { checkCall, INKY_TOOLS, PAPER_TOOLS, toolsOf } from "../../server/chatTools";
import { mockCalls } from "../../server/chat";
import { mockInky } from "../../server/inky";
import { changePlan, mergeRequirements } from "./chatEdits";
import type { PlanEntry } from "../types";

const e = (id: string, idea: string, title?: string): PlanEntry => ({ id, type: "body", idea, goal: "", info: "", ...(title ? { section: { title, role: "body" } } : {}) });
const plan = [e("a", "one", "Costs"), e("b", "two"), e("c", "three")];
const ideas = (p: PlanEntry[]) => p.map((x) => x.idea);

describe("changing a plan", () => {
  it("counts every number in the plan as it was", () => {
    const next = changePlan(
      plan,
      [
        { action: "remove", paragraph: 1 },
        { action: "add", paragraph: 2, idea: "new" },
        { action: "change", paragraph: 3, idea: "THREE" },
        { action: "add", paragraph: 4, idea: "last" },
      ],
      "body",
    );
    expect(ideas(next)).toEqual(["new", "two", "THREE", "last"]);
    // The section went to the paragraph that was next in it.
    expect(next[1].section?.title).toBe("Costs");
    expect(next[1].id).toBe("b");
  });
  it("won't change a paragraph that isn't there", () => {
    expect(() => changePlan(plan, [{ action: "remove", paragraph: 9 }], "body")).toThrow(/no paragraph 9/);
  });
});

it("requirements keep their ids, and so their progress", () => {
  const old = [
    { id: "r1", text: "Cite two sources" },
    { id: "r2", text: "1,000 words" },
  ];
  expect(mergeRequirements(old, ["1,000 words", "A counterargument", "A counterargument", " "])).toEqual([
    { id: "r2", text: "1,000 words" },
    { id: "r3", text: "A counterargument" },
  ]);
});

describe("what the model asks for is checked", () => {
  it("takes good calls and explains bad ones", () => {
    expect(checkCall("change_settings", { theme: "dark" }, INKY_TOOLS)).toEqual({ input: { theme: "dark" } });
    expect(checkCall("change_settings", { theme: "purple" }, INKY_TOOLS)).toHaveProperty("error");
    expect(checkCall("write_in_page", { changes: [] }, PAPER_TOOLS)).toHaveProperty("error");
    expect(checkCall("toString", {}, INKY_TOOLS)).toHaveProperty("error");
  });
  it("describes each tool with a plain object schema", () => {
    for (const t of [...toolsOf(PAPER_TOOLS), ...toolsOf(INKY_TOOLS)]) {
      expect(t.input_schema.type).toBe("object");
      expect(t.input_schema).not.toHaveProperty("$schema");
      expect(t.name).toMatch(/^[a-z_]{1,64}$/);
    }
  });
  it("a paper's chats and Inky each have their own tools, and none in common", () => {
    expect(PAPER_TOOLS.filter((t) => INKY_TOOLS.includes(t))).toEqual([]);
    expect(checkCall("change_settings", { theme: "dark" }, PAPER_TOOLS)).toHaveProperty("error");
    expect(checkCall("write_in_page", { changes: [{ where: "end", text: "x" }] }, INKY_TOOLS)).toHaveProperty("error");
  });
  it("demo mode only asks for things that pass", () => {
    const paper = ["make my thesis: x", 'replace "a" with ""', "dark mode, double spaced", "plan paragraph 2: b"].flatMap(mockCalls);
    expect(paper.map((c) => c.name)).toEqual(["update_setup", "write_in_page", "page_look", "ask_inky", "edit_plan"]);
    for (const c of paper) expect(checkCall(c.name, c.input, PAPER_TOOLS)).toHaveProperty("input");
    const inky = ["dark mode, sources first", "use y for synonyms", "show my outline", "call you Blot", "wear glasses", "open P2", "start a new story", "sharpen my thesis", "request a feature: a word of the day"].flatMap(mockInky);
    expect(inky).toHaveLength(10);
    for (const c of inky) expect(checkCall(c.name, c.input, INKY_TOOLS)).toHaveProperty("input");
  });
});
