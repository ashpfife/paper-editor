import { describe, expect, it } from "vitest";
import { isPlanFile, planPrompt, readPlan } from "./planFile";
import { MODES } from "./modes";

const GOOD = `# Inkling plan

## Assignment
Write 1,200 words on remote work.
Thesis: must be arguable.

## Thesis
Remote work moved the cost of the office to workers.

## Points
- Office costs fall
- Workers pay instead

## Paragraph 1
Type: Introduction
Idea: The cost didn't vanish
Goal: End on the thesis
Info:
- "Firms saved 30%" (Chen 12)
- Goal: this line is a note, not the goal

## Paragraph 2
Type: Counterargument
Idea:
Goal: Be fair to it
Info:
-
`;

describe("reading a plan", () => {
  it("reads the layout the prompt asks for", () => {
    expect(isPlanFile(GOOD)).toBe(true);
    expect(readPlan(GOOD)).toEqual({
      assignment: "Write 1,200 words on remote work.\nThesis: must be arguable.",
      thesis: "Remote work moved the cost of the office to workers.",
      points: ["Office costs fall", "Workers pay instead"],
      paragraphs: [
        { type: "intro", idea: "The cost didn't vanish", goal: "End on the thesis", info: '- "Firms saved 30%" (Chen 12)\n- Goal: this line is a note, not the goal' },
        { type: "counter", idea: "", goal: "Be fair to it", info: "" },
      ],
    });
  });

  it("copes with chat around it, bold labels and other names", () => {
    const p = readPlan(
      "Sure! Here's your plan:\n\n```markdown\n**Thesis statement:** Costs moved.\n\n**Main points**\n1. One\n2. Two\n\n**Paragraph 1 (Introduction)**\n- **Main idea:** Hook\n- **Purpose:** Set up【4†source】\n- **Evidence:**\n  - Chen 12\n  - Ruiz 4\n\n### Body Paragraph 2: Training suffers\nNew hires overhear less.\n\n## Conclusion\nIdea: Whose money?\n```\nLet me know if you'd like changes!",
    )!;
    expect(p.thesis).toBe("Costs moved.");
    expect(p.points).toEqual(["One", "Two"]);
    expect(p.paragraphs).toEqual([
      { type: "intro", idea: "Hook", goal: "Set up", info: "- Chen 12\n  - Ruiz 4" },
      { type: "body", idea: "Training suffers", goal: "", info: "New hires overhear less." },
      { type: "conclusion", idea: "Whose money?", goal: "", info: "" },
    ]);
  });

  it("reads it with the marks gone, as Word leaves it", () => {
    const p = readPlan("Inkling plan\n\nThesis\n\nCosts moved.\n\nPoints\n\nOne\n\nParagraph 1\n\nType: Body\n\nIdea: A\n\nInfo:\n\nParagraph 3 of Chen helps here.\n\nParagraph 2\n\nIdea: B")!;
    expect(p.thesis).toBe("Costs moved.");
    expect(p.points).toEqual(["One"]);
    expect(p.paragraphs.map((x) => [x.type, x.idea, x.info])).toEqual([
      ["body", "A", "Paragraph 3 of Chen helps here."],
      ["body", "B", ""],
    ]);
  });

  it("reads JSON", () => {
    expect(readPlan('```json\n{"thesis":"T","points":["a"],"paragraphs":[{"type":"Rebuttal","idea":"i","info":["x","y"]}]}\n```')).toEqual({
      assignment: "",
      thesis: "T",
      points: ["a"],
      paragraphs: [{ type: "rebuttal", idea: "i", goal: "", info: "- x\n- y" }],
    });
  });

  it("finds nothing in something else, or in blanks", () => {
    expect(readPlan("Remote work is a gift to employees. It removes the commute.")).toBeNull();
    expect(readPlan("# Inkling plan\n\n## Thesis\n(blank)\n\n## Points\n-\n\n## Paragraph 1\nType: Introduction\nIdea: none")).toBeNull();
  });

  it("asks for a layout it can read itself", () => {
    for (const m of MODES) {
      const prompt = planPrompt(m.id);
      const layout = prompt.slice(prompt.indexOf("# Inkling plan"), prompt.indexOf("Carry on"));
      const p = readPlan(layout)!;
      expect(isPlanFile(layout)).toBe(true);
      expect(p.mode).toBe(m.id);
      expect(p.assignment, m.id).not.toBe("");
      expect(p.thesis, m.id).not.toBe("");
      expect(p.points, m.id).toHaveLength(1);
      expect(p.paragraphs, m.id).toHaveLength(2);
      expect(p.paragraphs[0].section?.role).toBe(p.paragraphs[0].type);
      expect(p.paragraphs[0].info).toContain("one per line");
      expect(m.roles).toContain(p.paragraphs[1].type);
    }
    expect(readPlan(planPrompt().slice(planPrompt().indexOf("# Inkling")))!.paragraphs.map((x) => x.type)).toEqual(["intro", "body"]);
  });

  it("reads titled sections, with their roles", () => {
    const p = readPlan(`# Inkling plan
Kind: Report

## Question or finding
Do frames hide the narrator?

## Section: Introduction

### Paragraph 1
Idea: Letters within letters

### Paragraph 2
Idea: Booth on reliability

## Section: The clown
Role: Body

### Paragraph 3
Type: Counterargument
Idea: Play is also a pose
Info:
- Section 4 of Riggan
`)!;
    expect(p.mode).toBe("report");
    expect(p.thesis).toBe("Do frames hide the narrator?");
    expect(p.paragraphs).toEqual([
      { type: "intro", idea: "Letters within letters", goal: "", info: "", section: { title: "Introduction", role: "intro" } },
      { type: "intro", idea: "Booth on reliability", goal: "", info: "" },
      { type: "counter", idea: "Play is also a pose", goal: "", info: "- Section 4 of Riggan", section: { title: "The clown", role: "body" } },
    ]);
  });

  it("takes headings above the paragraphs as sections, but not the plan's own title", () => {
    const p = readPlan("# My essay plan\n\n## Introduction\n### Paragraph 1\nIdea: a\n\n## Three types\n### Paragraph 2\nIdea: b\n### Paragraph 3\nIdea: c")!;
    expect(p.paragraphs.map((x) => [x.idea, x.type, x.section?.title])).toEqual([
      ["a", "intro", "Introduction"],
      ["b", "body", "Three types"],
      ["c", "body", undefined],
    ]);
    expect(readPlan("# My essay plan\n\n## Paragraph 1\nIdea: a")!.paragraphs[0].section).toBeUndefined();
    expect(readPlan('{"kind":"Story","premise":"P","sections":[{"title":"Dawn","role":"Opening","paragraphs":[{"idea":"x"},{"idea":"y"}]}]}')).toEqual({
      mode: "story",
      assignment: "",
      thesis: "P",
      points: [],
      paragraphs: [
        { type: "opening", idea: "x", goal: "", info: "", section: { title: "Dawn", role: "opening" } },
        { type: "opening", idea: "y", goal: "", info: "" },
      ],
    });
  });
});
