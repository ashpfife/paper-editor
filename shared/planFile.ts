// A plan made outside Inkling. The writer gives PLAN_PROMPT to the AI they
// planned with, it answers with a small Markdown file, and readPlan turns that
// into the thesis, points and paragraph plans. AIs drift from any format, so
// the reader is forgiving: other names for the parts, bold instead of
// headings, chat around the plan, or the same thing as JSON.

import { PARAGRAPH_TYPES, paragraphTypeLabel, type ParagraphPlan, type ParagraphType } from "./api";
import { MODES, modeOf, roleFromTitle, type WritingMode } from "./modes";

/** `mode`: the kind of writing, when the file says. */
export type PlanFile = { mode?: WritingMode; assignment: string; thesis: string; points: string[]; paragraphs: ParagraphPlan[] };

export const PLAN_FILE_NAME = "inkling-plan.md";

const NOUN: Record<WritingMode, string> = { essay: "paper", report: "report", story: "story", free: "piece" };
const HEADS: Record<WritingMode, { thesis: string; about: string; points: string; point: string; info: string }> = {
  essay: { thesis: "Thesis", about: "my claim, and my reasoning if we discussed it", points: "Points", point: "each main point, one per line, in order", info: "evidence, quotes with their source and page, figures, notes; one per line" },
  report: { thesis: "Question or finding", about: "what I'm asking or what I found, and my hypothesis if there is one", points: "Points", point: "each main point, one per line, in order", info: "figures, methods, quotes with their source and page, notes; one per line" },
  story: { thesis: "Premise", about: "who it's about, what they want and what's in the way", points: "Events", point: "each thing that happens, one per line, in order", info: "details, images, lines of dialogue I came up with, what the reader should feel; one per line" },
  free: { thesis: "About", about: "what the piece is about, as loosely as we left it", points: "Ideas", point: "each idea, image or moment to touch on, one per line", info: "details, images, memories, notes; one per line" },
};

/** What the writer gives the AI they planned with. */
export function planPrompt(mode: WritingMode = "essay"): string {
  const m = modeOf(mode);
  const h = HEADS[mode];
  const [first, second] = [m.roles.includes("intro") ? "intro" : "opening", m.roles.find((r) => r !== "abstract" && r !== "intro" && r !== "opening")!].map(paragraphTypeLabel);
  return `Turn the plan we made for my ${NOUN[mode]} into a file I can open in Inkling, the app I write in.

Use only what we decided or discussed here. Keep my own wording where you can. Don't add ideas, evidence, quotes or sources we didn't talk about, and don't write any of the ${NOUN[mode]}'s sentences for me: these are notes to write from. If we never settled something, leave it blank.

Give me a downloadable file called ${PLAN_FILE_NAME}. If you can't make files, put it all in one code block. Use exactly this layout, with nothing before or after it:

# Inkling plan
Kind: ${m.label}

## ${m.assignment.label}
(the ${m.assignment.label.toLowerCase()}, word for word, only if I gave it to you)

## ${h.thesis}
(${h.about})

## ${h.points}
- (${h.point})

## Section: (its title)
Role: ${first}

### Paragraph 1
Idea: (the main thing in it, in one line)
Goal: (only if we discussed what it has to do)
Info:
- (${h.info})

### Paragraph 2
Type: ${second}
Idea:
Info:
-

Carry on with one "### Paragraph" part for every paragraph we planned, in order, to the end, numbered straight through. Put a "## Section:" line before the first paragraph of each titled section; if we didn't plan titled sections, leave those lines out. Role and Type must each be one of: ${m.roles.map(paragraphTypeLabel).join(", ")}. A paragraph only needs a Type when it differs from its section's Role.`;
}
export const PLAN_PROMPT = planPrompt();

type Section = "assignment" | "thesis" | "points";
type Field = "type" | "idea" | "goal" | "info";

const SECTIONS: [RegExp, Section][] = [
  [/^(?:the )?(?:assignment|essay prompt|prompt)$/i, "assignment"],
  [/^(?:my |working |the )?(?:thesis(?: statement)?|premise|question or finding|research question|hypothesis|about|what it['’]s about)$/i, "thesis"],
  [/^(?:my |the )?(?:main |key |outline |plot )?(?:points|events|ideas)$|^outline$/i, "points"],
];
const FIELDS: [RegExp, Field][] = [
  [/^(?:paragraph )?type$/i, "type"],
  [/^(?:main |central )?idea$|^main point$|^topic$/i, "idea"],
  [/^goal$|^purpose$/i, "goal"],
  [/^info(?:rmation)?$|^evidence$|^notes$|^details$|^material$/i, "info"],
];
const named = <T,>(list: [RegExp, T][], name: string) => list.find(([re]) => re.test(name.trim()))?.[1];

export function typeFrom(text: string): ParagraphType | null {
  const t = text.toLowerCase();
  const exact = PARAGRAPH_TYPES.find((x) => x.label.toLowerCase() === t.replace(/[^a-z ]+/g, "").trim());
  if (exact) return exact.id;
  const rules: [RegExp, ParagraphType][] = [
    [/rebut|refut/, "rebuttal"],
    [/counter|opposing/, "counter"],
    [/intro|opening/, "intro"],
    [/conclu|closing/, "conclusion"],
    [/background|context/, "background"],
    [/transition/, "transition"],
    [/body|support|evidence|argument/, "body"],
    [/literature|lit\.? review|related work/, "literature"],
    [/method|procedure/, "methods"],
    [/result|finding/, "results"],
    [/discuss|analysis/, "discussion"],
    [/limitation/, "limitations"],
    [/abstract|summary/, "abstract"],
    [/climax/, "climax"],
    [/rising|build/, "rising"],
    [/turn/, "turn"],
    [/\bend(?:ing)?\b|resolution|denouement/, "ending"],
    [/flashback/, "flashback"],
    [/scene/, "scene"],
    [/dialog/, "dialogue"],
    [/descri/, "description"],
    [/reflect/, "reflection"],
  ];
  return rules.find(([re]) => re.test(t))?.[1] ?? null;
}

/** Marks an AI adds that aren't the writer's words, and "none" for a blank. */
function clean(s: string): string {
  const t = s
    .replace(/【[^】]*】/g, "")
    .replace(/\*\*([^*]+)\*\*|__([^_]+)__/g, "$1$2")
    .replace(/[ \t]+$/gm, "")
    .trim();
  return /^[-*•\s]*(?:\(?(?:blank|none|n\/a|tbd|not (?:discussed|decided|settled))\)?\.?)?$/i.test(t) ? "" : t;
}
const oneLine = (s: string) => clean(s).replace(/^[-*•]\s+/, "").replace(/\s*\n\s*/g, " ");
const bullets = (s: string) =>
  s
    .split("\n")
    .map((l) => clean(l.replace(/^\s*(?:[-*+•]|\d+[.)])\s*/, "")))
    .filter(Boolean);

type Line = { raw: string; name: string; rest: string; heading: boolean; bullet: boolean; colon: boolean };

/** "**Goal:** x", "## Goal", "- Goal: x" and "Goal" all name a part. */
function lineOf(raw: string): Line {
  const m = /^(\s*)(#{1,6}\s+)?([-*+•]\s+)?(.*)$/.exec(raw)!;
  const text = m[4].trim();
  const bold = /^(?:\*\*|__)(.+?)(?:\*\*|__)\s*:?\s*$/.exec(text);
  const plain = text.replace(/\*\*|__/g, "").trim();
  const at = plain.indexOf(":");
  return {
    raw,
    name: (at < 0 ? plain : plain.slice(0, at)).trim(),
    rest: at < 0 ? "" : plain.slice(at + 1).trim(),
    heading: !!m[2] || (!!bold && !m[3]),
    bullet: !!m[3],
    colon: at >= 0,
  };
}

const PARAGRAPH = /^(?:([a-z]+)\s+)?paragraph\s+(\d+|[ivx]+|one|two|three|four|five|six|seven|eight|nine|ten)\b\s*(.*)$/i;

/** The start of a paragraph's plan, with whatever its heading says about it. */
function paragraphStart(l: Line): { type: ParagraphType | null; idea: string } | null {
  const whole = l.colon ? `${l.name}: ${l.rest}` : l.name;
  const m = PARAGRAPH.exec(whole);
  if (m) {
    const after = m[3].trim();
    // "Paragraph 3 argues that…" is a sentence, not a heading.
    if (!l.heading && (l.bullet || (after && !/^[:(\u2013\u2014.-]/.test(after)))) return null;
    let idea = after.replace(/^[\s:.\u2013\u2014-]+/, "");
    let type = m[1] ? typeFrom(m[1]) : null;
    const tag = /^\(([^)]*)\)|\(([^)]*)\)$/.exec(idea);
    const tagged = tag ? typeFrom(tag[1] ?? tag[2]) : null;
    if (tag && tagged) {
      type = tagged;
      idea = idea.replace(tag[0], "").replace(/^[\s:.\u2013\u2014-]+/, "").trim();
    }
    const lead = /^([a-z]+)(?:\s*[:\u2013\u2014-]\s*(.*))?$/i.exec(idea);
    if (lead && typeFrom(lead[1])) {
      type = typeFrom(lead[1]);
      idea = lead[2] ?? "";
    }
    return { type, idea };
  }
  // "## Introduction", "## Conclusion: …"
  if (l.heading && /^(?:\d+[.)]\s*)?(?:introduction|intro|background|counter-?argument|rebuttal|transition|conclusion)$/i.test(l.name))
    return { type: typeFrom(l.name), idea: l.rest };
  return null;
}

type Head = { title: string; role: ParagraphType | null };
type Draft = { type: ParagraphType | null; idea: string; goal: string; info: string; section?: Head };
const depthOf = (raw: string) => /^\s*(#{1,6})\s/.exec(raw)?.[1].length ?? 0;

function fromMarkdown(text: string): PlanFile {
  const top: Record<Section, string[]> = { assignment: [], thesis: [], points: [] };
  const drafts: (Draft & { seen: Set<Field>; depth: number; named?: string })[] = [];
  let mode: WritingMode | undefined;
  /** A section's title, waiting for its first paragraph. `loose`: a heading that only might be one. */
  let head: (Head & { depth: number; loose?: boolean }) | null = null;
  let into: ((line: string) => void) | null = null;
  let inAssignment = false;
  /** The plan came inside a code block: what follows the block is chat. */
  let block = false;
  for (const raw of text.split("\n")) {
    if (/^\s*(?:```|~~~)/.test(raw)) {
      if (block && (drafts.length || top.thesis.length)) break;
      if (!drafts.length && !top.thesis.length && !top.assignment.length) block = !block;
      continue;
    }
    const l = lineOf(raw);
    const cur = drafts.at(-1);
    if (!cur && !top.thesis.length && !top.assignment.length && /^kind(?: of writing)?$/i.test(l.name) && l.rest) {
      mode = MODES.find((m) => m.label.toLowerCase() === l.rest.toLowerCase())?.id;
      continue;
    }
    if (/^section(?:\s+(?:\d+|[ivx]+))?$/i.test(l.name) && !l.bullet && (l.heading || (l.colon && !inAssignment))) {
      inAssignment = false;
      into = null;
      head = { title: clean(l.rest), role: null, depth: depthOf(raw) };
      continue;
    }
    if (head && /^(?:role|type|purpose)$/i.test(l.name) && l.colon) {
      head.role = typeFrom(l.rest);
      continue;
    }
    const start = inAssignment && !l.heading ? null : paragraphStart(l);
    if (start) {
      inAssignment = false;
      const depth = depthOf(raw);
      const d: (typeof drafts)[number] = { type: start.type, idea: start.idea, goal: "", info: "", seen: new Set<Field>(), depth };
      if (l.heading && !PARAGRAPH.test(l.name)) d.named = l.name;
      // "## Introduction" with "### Paragraph 1" under it was a section, not a paragraph.
      if (cur?.named && !d.named && depth > cur.depth && !cur.idea && !cur.goal && !cur.info.trim()) {
        drafts.pop();
        head = { title: cur.named, role: cur.type, depth: cur.depth };
      }
      if (head && (!head.loose || depth > head.depth)) d.section = { title: head.title, role: head.role };
      head = null;
      drafts.push(d);
      into = null;
      continue;
    }
    const section = named(SECTIONS, l.name);
    // Inside a paragraph, or the pasted assignment, only a heading starts another part.
    if (section && !l.bullet && (l.heading || (!cur && !inAssignment && (l.colon || l.name === raw.trim()))) && !top[section].length) {
      top[section].push(l.rest);
      into = (line) => top[section].push(line);
      inAssignment = section === "assignment";
      continue;
    }
    const field = cur && named(FIELDS, l.name);
    if (cur && field && !cur.seen.has(field) && (l.heading || l.colon || l.name === raw.trim())) {
      cur.seen.add(field);
      if (field === "type") {
        cur.type = typeFrom(l.rest) ?? cur.type;
        into = null;
      } else {
        // What the heading said is only a stand-in for a real idea.
        if (l.rest || field !== "idea") cur[field] = l.rest;
        into = (line) => (cur[field] += `\n${line}`);
      }
      continue;
    }
    if (/^\s*(?:---+|\*\*\*+)\s*$/.test(raw)) continue;
    if (l.heading && /^#{1,6}\s/.test(raw.trim())) {
      // A heading that isn't ours ends the part above it, except in the assignment.
      if (!inAssignment) {
        into = null;
        const depth = depthOf(raw);
        if (depth > 1) head = { title: clean(raw.replace(/^\s*#+\s*/, "")), role: null, depth, loose: true };
      } else into?.(raw);
      continue;
    }
    if (into) into(raw);
    else if (cur && raw.trim()) {
      // Notes under a paragraph with no label are its info.
      cur.info += `\n${raw}`;
    }
  }
  return finish({ mode, assignment: top.assignment.join("\n"), thesis: top.thesis.join("\n"), points: bullets(top.points.join("\n")), paragraphs: drafts });
}

function fromJson(text: string): PlanFile | null {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b < a) return null;
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(text.slice(a, b + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
  const low = (x: unknown) =>
    x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k.toLowerCase(), v])) : {};
  const str = (x: unknown): string => (Array.isArray(x) ? x.map((v) => `- ${str(v)}`).join("\n") : typeof x === "string" || typeof x === "number" ? String(x) : "");
  const t = low(o);
  const paragraph = (x: unknown): Draft => {
    const p = low(x);
    const s = low(p.section);
    return {
      type: typeFrom(str(p.type)),
      idea: str(p.idea),
      goal: str(p.goal),
      info: str(p.info ?? p.evidence ?? p.notes),
      ...(s.title ? { section: { title: str(s.title), role: typeFrom(str(s.role)) } } : {}),
    };
  };
  const list = [t.paragraphs, t.plan].find(Array.isArray) as unknown[] | undefined;
  const sections = Array.isArray(t.sections) ? (t.sections as unknown[]).map(low) : [];
  return finish({
    mode: MODES.find((m) => m.label.toLowerCase() === str(t.kind).toLowerCase())?.id,
    assignment: str(t.assignment ?? t.prompt),
    thesis: str(t.thesis ?? t.premise ?? t.about),
    points: bullets(str(t.points ?? t.events ?? t.ideas ?? t.outline)),
    paragraphs: [
      ...(list ?? []).map(paragraph),
      ...sections.flatMap((x) => {
        const inside = Array.isArray(x.paragraphs) && x.paragraphs.length ? (x.paragraphs as unknown[]).map(paragraph) : [paragraph({})];
        inside[0].section = { title: str(x.title ?? x.name), role: typeFrom(str(x.role ?? x.type)) };
        return inside;
      }),
    ],
  });
}

function finish(p: { mode?: WritingMode; assignment: string; thesis: string; points: string[]; paragraphs: Draft[] }): PlanFile {
  const last = p.paragraphs.length - 1;
  let role: ParagraphType | null = null;
  return {
    ...(p.mode ? { mode: p.mode } : {}),
    assignment: clean(p.assignment),
    thesis: clean(p.thesis),
    points: p.points,
    paragraphs: p.paragraphs
      .map((d, i): ParagraphPlan => {
        const guess = i === 0 ? "intro" : i === last && last > 1 ? "conclusion" : "body";
        const title = clean(d.section?.title ?? "").replace(/^\((?:its title|untitled|no title)\)$/i, "");
        if (d.section) role = d.section.role ?? roleFromTitle(title) ?? "body";
        const type = d.type ?? role ?? guess;
        return {
        type,
        idea: oneLine(d.idea),
        goal: oneLine(d.goal),
        info: clean(d.info)
          .split("\n")
          .filter((l) => !/^\s*[-*•]?\s*$/.test(l))
          .join("\n"),
          ...(d.section ? { section: { title, role: role! } } : {}),
        };
      })
      .slice(0, 200),
  };
}

/** The plan in some text, or null when there's no thesis, point or paragraph in it. */
export function readPlan(raw: string): PlanFile | null {
  const text = raw.replace(/^\ufeff/, "").replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ");
  const p = (/^\s*(?:```\w*\s*)?\{/.test(text) && fromJson(text)) || fromMarkdown(text);
  return p.thesis || p.points.length || p.paragraphs.some((x) => x.idea || x.goal || x.info || x.section?.title) ? p : null;
}

/** A file made with PLAN_PROMPT, told apart from a paper to open. */
export const isPlanFile = (text: string) => /^\ufeff?\s*(?:```\w*\s*)?#\s*Inkling plan\b/i.test(text);
