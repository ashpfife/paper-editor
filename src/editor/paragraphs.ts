// The plan, and where the cursor is in it. Paragraphs are counted the way a
// writer would: body paragraphs with text in them, in order. Headings don't
// count, nor do empty lines, except the one the cursor is on.
//
// A plan is one list of paragraphs. A titled section is marked on its first
// paragraph and runs to the next mark. When the draft has a heading with a
// section's title, counting starts again there, so an extra paragraph in the
// introduction doesn't shift the plan for everything after it.

import type { Node as PMNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { TextSelection } from "@tiptap/pm/state";
import { PARAGRAPH_TYPES, type CurrentPlan, type ParagraphPlan, type ParagraphType, type PlanSection } from "../../shared/api";
import { roleFromTitle, sameTitle as same } from "../../shared/modes";
import type { PlanEntry } from "../types";

/** 1-based paragraph number at `pos`, or null when the cursor isn't in a paragraph. */
export function paragraphNumberAt(doc: PMNode, pos: number): number | null {
  return placeAt(doc, pos, undefined).paragraph;
}

type Span = { start: number; end: number; title: string; level: number; pos: number | null };

/** The plan's titled sections, and the heading each has in the draft, if it's there. */
function titledIn(doc: PMNode, plan: PlanEntry[] | undefined): Span[] {
  const spans: Span[] = [];
  (plan ?? []).forEach((e, i) => {
    if (!e.section?.title.trim()) return;
    if (spans.length) spans[spans.length - 1].end = i;
    spans.push({ start: i, end: plan!.length, title: e.section.title.trim(), level: 2, pos: null });
  });
  doc.forEach((node, offset) => {
    if (node.type.name !== "heading") return;
    const s = spans.find((x) => x.pos == null && same(x.title) === same(node.textContent));
    if (s) {
      s.pos = offset;
      s.level = Number(node.attrs.level) || 2;
    }
  });
  return spans;
}

export type Place = {
  /** 1-based, in the draft. */
  paragraph: number | null;
  /** 1-based, in the plan: the paragraph planned for here. */
  planned: number | null;
};

export function placeAt(doc: PMNode, pos: number, plan: PlanEntry[] | undefined): Place {
  const spans = titledIn(doc, plan);
  const matched = spans.some((s) => s.pos != null);
  /** Paragraphs planned before the first titled section. */
  const lead = spans[0]?.start ?? plan?.length ?? 0;
  let n = 0;
  let since = 0;
  let span: Span | null = null;
  /** Under a heading that isn't in the plan. */
  let off = false;
  let out: Place = { paragraph: null, planned: null };
  let done = false;
  doc.forEach((node, offset) => {
    if (done) return;
    const inside = pos > offset && pos < offset + node.nodeSize;
    if (node.type.name === "heading") {
      const s = spans.find((x) => x.pos === offset);
      if (s) {
        span = s;
        since = 0;
        off = false;
      } else if (span && (Number(node.attrs.level) || 2) <= span.level) {
        span = null;
        off = true;
      }
      if (inside) done = true;
      return;
    }
    if (node.type.name !== "paragraph") return;
    if (node.textContent.trim() || inside) {
      n++;
      since++;
    }
    if (!inside) return;
    done = true;
    const at = span as Span | null;
    const planned = at ? at.start + since : n;
    const limit = at ? at.end : off ? 0 : matched ? lead : (plan?.length ?? 0);
    out = { paragraph: n, planned: planned <= limit ? planned : null };
  });
  return out;
}

/** The type a new paragraph gets: the first is the introduction, the rest body. */
export const defaultType = (index: number): ParagraphType => (index === 0 ? "intro" : "body");

export const blankEntry = (index: number, type: ParagraphType = defaultType(index)): PlanEntry => ({
  id: crypto.randomUUID(),
  type,
  idea: "",
  goal: "",
  info: "",
});

export const isBlank = (e: PlanEntry) => !e.idea.trim() && !e.goal.trim() && !e.info.trim();

const isType = (t: unknown): t is ParagraphType => PARAGRAPH_TYPES.some((x) => x.id === t);

/**
 * A stored plan in the current shape. Plans saved before the idea / goal /
 * info boxes had `plan` and `points`: the plan becomes the idea and the points
 * the info.
 */
export function normalizePlan(plan: unknown): PlanEntry[] {
  if (!Array.isArray(plan)) return [];
  return plan.map((raw, i) => {
    const e = (raw ?? {}) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === "string" ? v : "");
    const type = isType(e.type) ? e.type : defaultType(i);
    const s = e.section as Record<string, unknown> | undefined;
    return {
      id: str(e.id) || crypto.randomUUID(),
      type,
      idea: str(e.idea) || str(e.plan),
      goal: str(e.goal),
      info: str(e.info) || str(e.points),
      ...(s && typeof s === "object" ? { section: { title: str(s.title), role: isType(s.role) ? s.role : type } } : {}),
    };
  });
}

/** One entry in the shape the server takes. */
export const toParagraphPlan = (e: PlanEntry): ParagraphPlan => ({
  type: e.type,
  idea: e.idea.trim(),
  goal: e.goal.trim(),
  info: e.info.trim(),
  ...(e.section ? { section: { title: e.section.title.trim(), role: e.section.role } } : {}),
});

/** The section a planned paragraph (1-based) is in, and where in it. */
export function sectionOf(plan: PlanEntry[], planned: number): (PlanSection & { paragraph: number; of: number }) | null {
  let start = planned - 1;
  while (start >= 0 && !plan[start]?.section) start--;
  if (start < 0) return null;
  let end = start + 1;
  while (end < plan.length && !plan[end].section) end++;
  return { ...plan[start].section!, paragraph: planned - start, of: end - start };
}

/** The plan for one planned paragraph, or null when there is none (or it's blank). */
export function planFor(plan: PlanEntry[] | undefined, paragraph: number | null): CurrentPlan | null {
  if (!plan?.length || paragraph == null) return null;
  const e = plan[paragraph - 1];
  if (!e || isBlank(e)) return null;
  const { section: _, ...p } = toParagraphPlan(e);
  const section = sectionOf(plan, paragraph);
  return { paragraph, of: plan.length, ...p, ...(section ? { section } : {}) };
}

// ---------------------------------------------------------------- the plan as sections, for editing it

/** `titled` is false only for paragraphs before the first section. */
export type PlanGroup = { id: string; titled: boolean; title: string; role: ParagraphType; entries: PlanEntry[] };

export function toGroups(plan: PlanEntry[]): PlanGroup[] {
  const out: PlanGroup[] = [];
  for (const { section, ...e } of plan) {
    if (section || !out.length)
      out.push({ id: crypto.randomUUID(), titled: !!section, title: section?.title ?? "", role: section?.role ?? e.type, entries: [] });
    out[out.length - 1].entries.push(e);
  }
  return out;
}

/** Back to one list. Blank paragraphs at the very end aren't kept, but a titled section always is. */
export function fromGroups(groups: PlanGroup[]): PlanEntry[] {
  const plan = groups.flatMap((g) => {
    if (!g.titled) return g.entries.map((e) => ({ ...e }));
    const entries = g.entries.length ? g.entries : [blankEntry(1, g.role)];
    return entries.map((e, i) => (i ? { ...e } : { ...e, section: { title: g.title.trim(), role: g.role } }));
  });
  while (plan.length && isBlank(plan[plan.length - 1]) && !plan[plan.length - 1].section?.title) plan.pop();
  return plan;
}

/** A plan to fill in from a draft that already has headings: its titles, and a place for each paragraph. */
export function planFromDraft(doc: PMNode): PlanEntry[] {
  const heads: { title: string; level: number; count: number; first: boolean }[] = [];
  let before = 0;
  doc.forEach((node, _offset, i) => {
    const text = node.textContent.trim();
    if (!text) return;
    if (node.type.name === "heading") heads.push({ title: text, level: Number(node.attrs.level) || 2, count: 0, first: i === 0 });
    else if (node.type.name === "paragraph") heads.length ? heads[heads.length - 1].count++ : before++;
  });
  // The paper's own title isn't a section.
  if (heads.length > 1 && heads[0].first && (!heads[0].count || heads.slice(1).every((h) => h.level > heads[0].level))) before += heads.shift()!.count;
  if (!heads.length || (heads.length === 1 && heads[0].first)) return [];
  const plan = Array.from({ length: before }, (_, i) => blankEntry(i));
  for (const h of heads) {
    const role = roleFromTitle(h.title) ?? "body";
    for (let i = 0; i < Math.max(1, h.count); i++) plan.push({ ...blankEntry(1, role), ...(i ? {} : { section: { title: h.title, role } }) });
  }
  return plan;
}

// ---------------------------------------------------------------- the plan's titles, in the draft

export const missingTitles = (doc: PMNode, plan: PlanEntry[] | undefined) => titledIn(doc, plan).filter((s) => s.pos == null).map((s) => s.title);

/** Puts the section titles that aren't in the draft yet where they belong, each with a line to write on. */
export function insertTitles(view: EditorView, plan: PlanEntry[]): number {
  const { state } = view;
  const { heading, paragraph } = state.schema.nodes;
  const spans = titledIn(state.doc, plan);
  const missing = spans.filter((s) => s.pos == null);
  if (!missing.length) return 0;
  const level = spans.find((s) => s.pos != null)?.level ?? 2;
  const tr = state.tr;
  const blank = state.doc.childCount === 1 && !state.doc.textContent.trim() && state.doc.firstChild!.type === paragraph;
  // After the last text, before empty lines and the list of works.
  let at = state.doc.content.size;
  for (let i = state.doc.childCount - 1; i > 0; i--) {
    const n = state.doc.child(i);
    if (n.type.name !== "worksCited" && !(n.type === paragraph && !n.content.size)) break;
    at -= n.nodeSize;
  }
  if (blank) at = 0;
  let first = at;
  for (let i = spans.length - 1; i >= 0; i--) {
    const s = spans[i];
    if (s.pos != null) at = s.pos;
    else {
      tr.insert(at, [heading.create({ level }, state.schema.text(s.title)), paragraph.create()]);
      first = at;
    }
  }
  if (blank) {
    tr.delete(tr.doc.content.size - state.doc.firstChild!.nodeSize, tr.doc.content.size);
    const head = tr.doc.resolve(first).nodeAfter!;
    tr.setSelection(TextSelection.create(tr.doc, first + head.nodeSize + 1));
  }
  view.dispatch(tr.scrollIntoView());
  return missing.length;
}
