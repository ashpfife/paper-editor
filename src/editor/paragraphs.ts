// Which paragraph of the paper the cursor is in, counted the way a writer
// would: body paragraphs with text in them, in order. Headings don't count,
// nor do empty lines, except the one the cursor is on.

import type { Node as PMNode } from "@tiptap/pm/model";
import { PARAGRAPH_TYPES, type CurrentPlan, type ParagraphPlan, type ParagraphType } from "../../shared/api";
import type { PlanEntry } from "../types";

/** 1-based paragraph number at `pos`, or null when the cursor isn't in a paragraph. */
export function paragraphNumberAt(doc: PMNode, pos: number): number | null {
  let n = 0;
  let found: number | null = null;
  doc.forEach((node, offset) => {
    if (found != null) return;
    const inside = pos > offset && pos < offset + node.nodeSize;
    if (node.type.name !== "paragraph") return;
    if (node.textContent.trim() || inside) n++;
    if (inside) found = n;
  });
  return found;
}

/** The type a new paragraph gets: the first is the introduction, the rest body. */
export const defaultType = (index: number): ParagraphType => (index === 0 ? "intro" : "body");

export const blankEntry = (index: number): PlanEntry => ({
  id: crypto.randomUUID(),
  type: defaultType(index),
  idea: "",
  goal: "",
  info: "",
});

export const isBlank = (e: PlanEntry) => !e.idea.trim() && !e.goal.trim() && !e.info.trim();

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
    const type = PARAGRAPH_TYPES.some((t) => t.id === e.type) ? (e.type as ParagraphType) : defaultType(i);
    return {
      id: str(e.id) || crypto.randomUUID(),
      type,
      idea: str(e.idea) || str(e.plan),
      goal: str(e.goal),
      info: str(e.info) || str(e.points),
    };
  });
}

/** One entry in the shape the server takes. */
export const toParagraphPlan = (e: PlanEntry): ParagraphPlan => ({
  type: e.type,
  idea: e.idea.trim(),
  goal: e.goal.trim(),
  info: e.info.trim(),
});

/** The plan for one paragraph, or null when there is none (or it's blank). */
export function planFor(plan: PlanEntry[] | undefined, paragraph: number | null): CurrentPlan | null {
  if (!plan?.length || paragraph == null) return null;
  const e = plan[paragraph - 1];
  if (!e || isBlank(e)) return null;
  return { paragraph, of: plan.length, ...toParagraphPlan(e) };
}
