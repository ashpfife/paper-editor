// Your own defaults for each kind of writing: how the side panel is arranged,
// which parts it uses, how the page looks and how it cites. Kept on this
// computer. What a paper sets for itself always comes first.

import { FEATURES, isMode, modeOf, type Feature, type ModeDef, type WritingMode } from "../../shared/modes";
import { CITE_STYLES, type CiteStyle } from "../../shared/cite";
import { normalizeView, type View } from "./view";

/** The sections of the side panel's Guide tab. */
export type PanelPart = "next" | "words" | "plan" | "requirements" | "thesis" | "sources" | "todo";
export const PANEL_PARTS: { id: PanelPart; label: (m: ModeDef) => string }[] = [
  { id: "next", label: () => "Next up" },
  { id: "words", label: () => "Words" },
  { id: "plan", label: () => "Paragraph plan" },
  { id: "requirements", label: () => "Requirements" },
  { id: "thesis", label: (m) => `${m.thesis.label} and ${m.points.label.toLowerCase()}` },
  { id: "sources", label: () => "Sources" },
  { id: "todo", label: () => "When you're ready" },
];

const ORDER: Record<WritingMode, PanelPart[]> = {
  essay: ["next", "words", "plan", "requirements", "thesis", "sources", "todo"],
  report: ["next", "words", "plan", "requirements", "sources", "thesis", "todo"],
  story: ["next", "plan", "thesis", "words", "requirements", "sources", "todo"],
  free: ["next", "thesis", "plan", "words", "requirements", "sources", "todo"],
};

export const LOOK_KEYS = ["font", "textSize", "spacing", "indentAll", "check", "aiCheck"] as const;
export type Look = Pick<View, (typeof LOOK_KEYS)[number]>;
export const lookOf = (v: View): Look => Object.fromEntries(LOOK_KEYS.map((k) => [k, v[k]])) as Look;

export type Kind = {
  /** The side panel's order, every part once. */
  panel?: PanelPart[];
  /** Parts of the panel that aren't shown. */
  hidden?: PanelPart[];
  /** Parts turned on or off, where that differs from the kind's own. */
  features?: Partial<Record<Feature, boolean>>;
  /** A look of its own; without one it looks like every other paper. */
  look?: Look;
  /** How a new paper cites, until it's changed there. */
  style?: CiteStyle;
};
export type Kinds = Partial<Record<WritingMode, Kind>>;

const isPart = (x: unknown): x is PanelPart => PANEL_PARTS.some((p) => p.id === x);

/** The panel's order for a kind of writing. Parts the saved order doesn't know go where they'd be by default. */
export function panelOrder(kinds: Kinds, mode: WritingMode | undefined): PanelPart[] {
  const base = ORDER[modeOf(mode).id];
  const own = kinds[modeOf(mode).id]?.panel;
  if (!own) return base;
  const out = [...own];
  base.forEach((p, i) => {
    if (out.includes(p)) return;
    const before = base.slice(0, i).reverse().find((x) => out.includes(x));
    out.splice(before ? out.indexOf(before) + 1 : 0, 0, p);
  });
  return out;
}

/** `part` put just before or after `target`. */
export function movePart(order: PanelPart[], part: PanelPart, target: PanelPart, after: boolean): PanelPart[] {
  if (part === target) return order;
  const rest = order.filter((p) => p !== part);
  rest.splice(rest.indexOf(target) + (after ? 1 : 0), 0, part);
  return rest;
}

/** Changes one kind; an empty value goes back to the default. */
export function withKind(kinds: Kinds, mode: WritingMode, patch: Partial<Kind>): Kinds {
  const next: Kind = { ...kinds[mode], ...patch };
  if (next.panel?.join() === ORDER[mode].join()) delete next.panel;
  if (!next.hidden?.length) delete next.hidden;
  const own = modeOf(mode);
  const features = Object.fromEntries(Object.entries(next.features ?? {}).filter(([f, on]) => on === own.off.includes(f as Feature)));
  if (Object.keys(features).length) next.features = features;
  else delete next.features;
  for (const k of ["look", "style"] as const) if (!next[k]) delete next[k];
  const { [mode]: _, ...rest } = kinds;
  return Object.keys(next).length ? { ...rest, [mode]: next } : rest;
}

const KEY = "inkling.kinds";
export function normalizeKinds(raw: unknown): Kinds {
  let out: Kinds = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [mode, v] of Object.entries(raw)) {
    if (!isMode(mode) || !v || typeof v !== "object") continue;
    const o = v as Record<string, unknown>;
    const parts = (x: unknown) => (Array.isArray(x) ? [...new Set(x.filter(isPart))] : undefined);
    const f = (o.features ?? {}) as Record<string, unknown>;
    out = withKind(out, mode, {
      panel: parts(o.panel),
      hidden: parts(o.hidden),
      features: Object.fromEntries(FEATURES.filter((x) => typeof f[x.id] === "boolean").map((x) => [x.id, f[x.id] as boolean])),
      look: o.look && typeof o.look === "object" ? lookOf(normalizeView(o.look)) : undefined,
      style: CITE_STYLES.some((s) => s.id === o.style) ? (o.style as CiteStyle) : undefined,
    });
  }
  return out;
}
export function loadKinds(): Kinds {
  try {
    return normalizeKinds(JSON.parse(localStorage.getItem(KEY) ?? "null"));
  } catch {
    return {};
  }
}
export function saveKinds(k: Kinds): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(k));
  } catch {
    /* storage full or blocked: it still works for this visit */
  }
}

/** "Essays", for a sentence. */
export const manyOf = (mode: WritingMode) => ({ essay: "essays", report: "reports", story: "stories", free: "freeform papers" })[mode];
