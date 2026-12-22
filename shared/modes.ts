// What kind of writing a paper is. The parts are the same for all of them (a
// main idea, a list of points, a plan by paragraph); a mode gives them the
// right names, offers the right roles for a paragraph or section, tells the
// AI what it's helping with, and leaves out the parts that don't fit. Each
// part can also be turned on or off by hand, paper by paper.

import { PARAGRAPH_TYPES, type ParagraphType } from "./api";

export type WritingMode = "essay" | "report" | "story" | "free";
export type Feature = "assignment" | "thesis" | "sources" | "plan";

/** A ready-made set of sections to start a plan from. */
export type Structure = { label: string; sections: { title: string; role: ParagraphType; paragraphs?: number }[] };

export type ModeDef = {
  id: WritingMode;
  label: string;
  hint: string;
  /** Parts that start turned off. */
  off: Feature[];
  assignment: { label: string; placeholder: string };
  /** `short`: how the chat names it, after "your". */
  thesis: { label: string; short: string; hint: string; placeholder: string };
  points: { label: string; one: string; hint: string };
  /** What a paragraph or section can be, most used first. */
  roles: ParagraphType[];
  idea: string;
  notes: string;
  structures: Structure[];
  /** Above the outline's first sentences. */
  outline: string;
  /** For the model, after the prompt's own rules. Empty for an essay, which they're written for. */
  ai: string;
};

export const MODES: ModeDef[] = [
  {
    id: "essay",
    label: "Essay",
    hint: "An argument, for a class or not",
    off: [],
    assignment: { label: "Assignment", placeholder: "Paste the assignment or rubric" },
    thesis: { label: "Thesis", short: "thesis", hint: "your claim, and if you like, why you hold it", placeholder: "Your claim in a sentence, then a few lines on the reasoning, in your own words" },
    points: { label: "Points", one: "Point", hint: "one per line" },
    roles: ["intro", "body", "background", "counter", "rebuttal", "transition", "conclusion", "other"],
    idea: "The main point of this paragraph",
    notes: "Quotes, figures, page numbers, anything you'll need",
    structures: [
      { label: "Introduction, body, conclusion", sections: [{ title: "Introduction", role: "intro" }, { title: "", role: "body", paragraphs: 3 }, { title: "Conclusion", role: "conclusion" }] },
      { label: "With a counterargument", sections: [{ title: "Introduction", role: "intro" }, { title: "", role: "body", paragraphs: 2 }, { title: "Counterargument", role: "counter" }, { title: "Conclusion", role: "conclusion" }] },
    ],
    outline: "Read down these. They should make your argument on their own.",
    ai: "",
  },
  {
    id: "report",
    label: "Report",
    hint: "Science, research or a review",
    off: [],
    assignment: { label: "Assignment", placeholder: "Paste the assignment, brief or journal's instructions" },
    thesis: { label: "Question or finding", short: "question", hint: "what you asked, or what you found", placeholder: "The question in a sentence, and your hypothesis or main finding" },
    points: { label: "Main points", one: "Point", hint: "one per line" },
    roles: ["abstract", "intro", "literature", "methods", "results", "discussion", "limitations", "background", "body", "conclusion", "other"],
    idea: "What this paragraph reports or explains",
    notes: "Figures, methods, sources, page numbers",
    structures: [
      {
        label: "Methods, results, discussion",
        sections: [
          { title: "Introduction", role: "intro", paragraphs: 2 },
          { title: "Methods", role: "methods" },
          { title: "Results", role: "results" },
          { title: "Discussion", role: "discussion", paragraphs: 2 },
          { title: "Conclusion", role: "conclusion" },
        ],
      },
      { label: "Literature review", sections: [{ title: "Introduction", role: "intro" }, { title: "", role: "literature", paragraphs: 2 }, { title: "Discussion", role: "discussion" }, { title: "Conclusion", role: "conclusion" }] },
    ],
    outline: "Read down these. They should tell the whole report in short.",
    ai: `This is a report (science, research or a review), not a persuasive essay. The "thesis" is its question or main finding. Suit the section: methods say what was done and how, results report without interpreting, a discussion interprets and compares, limitations are stated plainly. Prefer precise, measured wording; never overstate a finding.`,
  },
  {
    id: "story",
    label: "Story",
    hint: "Fiction, memoir, a scene",
    off: ["assignment", "sources"],
    assignment: { label: "Prompt", placeholder: "Paste the prompt or brief, if there is one" },
    thesis: { label: "Premise", short: "premise", hint: "who it's about, what they want, what's in the way", placeholder: "The story in a sentence or two" },
    points: { label: "Events", one: "Event", hint: "what happens, in order, one per line" },
    roles: ["opening", "scene", "rising", "turn", "climax", "ending", "flashback", "description", "dialogue", "reflection", "other"],
    idea: "What happens here",
    notes: "Details, lines, images, what the reader should feel",
    structures: [
      { label: "Beginning, middle, end", sections: [{ title: "Beginning", role: "opening" }, { title: "Middle", role: "rising", paragraphs: 2 }, { title: "End", role: "ending" }] },
      { label: "Scenes building to a climax", sections: [{ title: "", role: "opening" }, { title: "", role: "rising", paragraphs: 2 }, { title: "", role: "climax" }, { title: "", role: "ending" }] },
    ],
    outline: "Read down these. Does each one make you want the next?",
    ai: `This is a story or other narrative, not an essay, and the writer is its author. The "thesis" is the premise and the "points" are planned events, in order. Think in scenes: what a character wants, what stands in the way, what changes, what can be seen, heard and felt, and the next planned event. Never ask for claims, evidence, sources, figures or citations. Match the narrator's voice, point of view and tense. Openers make story moves (an action, a sense detail, a thought, a shift in time, someone about to speak) rather than arguing moves. Fragments, dialect and unusual punctuation may be deliberate. Never settle a plot question for the writer: ask it.`,
  },
  {
    id: "free",
    label: "Freeform",
    hint: "Reflection, journal, ideas",
    off: ["assignment", "sources"],
    assignment: { label: "Prompt", placeholder: "Paste the prompt or brief, if there is one" },
    thesis: { label: "What it's about", short: "theme", hint: "a question, a feeling, a thread to follow", placeholder: "As loose as you like" },
    points: { label: "Ideas", one: "Idea", hint: "things to touch on, one per line" },
    roles: ["body", "opening", "moment", "reflection", "question", "description", "turn", "ending", "other"],
    idea: "The idea, image or moment",
    notes: "Anything you want to keep near",
    structures: [{ label: "A moment, then what it means", sections: [{ title: "", role: "moment" }, { title: "", role: "reflection", paragraphs: 2 }, { title: "", role: "ending" }] }],
    outline: "Read down these, and see where it's heading.",
    ai: `This is open-ended writing (a reflection, a journal, an exploration of ideas), not an essay. The "thesis" is only what it's about and the "points" are ideas to touch on, in any order. Follow the writer's thread: ask what an image, memory or idea leads to. Do not push for a claim, evidence, structure or a conclusion. Fragments and an informal voice are fine.`,
  },
];

export const modeOf = (id: WritingMode | undefined): ModeDef => MODES.find((m) => m.id === id) ?? MODES[0];
export const isMode = (x: unknown): x is WritingMode => MODES.some((m) => m.id === x);

export const FEATURES: { id: Feature; label: (m: ModeDef) => string }[] = [
  { id: "assignment", label: (m) => m.assignment.label },
  { id: "thesis", label: (m) => `${m.thesis.label} and ${m.points.label.toLowerCase()}` },
  { id: "plan", label: () => "Paragraph plan" },
  { id: "sources", label: () => "Sources and citations" },
];

type Parts = Partial<Record<Feature, boolean>>;
/**
 * Which parts a paper uses: its own choices, then the writer's defaults for
 * its kind (`own`), then the kind's. `has`: the parts with something in them
 * already, which stay in sight whatever the mode.
 */
export function featuresOf(p: { mode?: WritingMode; features?: Parts }, has: Parts = {}, own: Parts = {}): Record<Feature, boolean> {
  const m = modeOf(p.mode);
  return Object.fromEntries(FEATURES.map((f) => [f.id, p.features?.[f.id] ?? ((own[f.id] ?? !m.off.includes(f.id)) || !!has[f.id])])) as Record<Feature, boolean>;
}

/** Titles compared without case, numbering or punctuation: "2. Methods:" is "methods". */
export const sameTitle = (s: string) =>
  s
    .toLowerCase()
    .replace(/^\s*(?:\d+(?:\.\d+)*|[ivx]+)[.):]?\s+/, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

const TITLES: [RegExp, ParagraphType][] = [
  [/^intro(?:duction)?$/, "intro"],
  [/^(?:background|context|history)$/, "background"],
  [/^(?:literature(?: review)?|related work|previous research)$/, "literature"],
  [/^(?:methods?|methodology|materials and methods|procedure)$/, "methods"],
  [/^(?:results?|findings)$/, "results"],
  [/^(?:discussion|analysis|interpretation)$/, "discussion"],
  [/^limitations?$/, "limitations"],
  [/^(?:counter ?arguments?|objections?)$/, "counter"],
  [/^(?:rebuttal|response)$/, "rebuttal"],
  [/^(?:conclusions?|closing)$/, "conclusion"],
  [/^(?:beginning|opening|prologue)$/, "opening"],
  [/^(?:end|ending|resolution|epilogue)$/, "ending"],
];
/** "Introduction" says what the section is for; most titles don't. */
export function roleFromTitle(title: string): ParagraphType | null {
  const t = sameTitle(title);
  return PARAGRAPH_TYPES.find((x) => x.id !== "other" && sameTitle(x.label) === t)?.id ?? TITLES.find(([re]) => re.test(t))?.[1] ?? null;
}

/** The note the server puts after a prompt's rules. */
export const modeNote = (id: WritingMode | undefined): string => {
  const { ai } = modeOf(id);
  return ai ? `\n\nTHE KIND OF WRITING (where this differs from the rules above, follow this): ${ai}` : "";
};
