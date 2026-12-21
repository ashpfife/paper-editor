// How the page looks on this computer: zoom, text size, paragraph indents and
// the widths of the chat and side panel. Kept apart from the key settings, in
// localStorage, and the same for every paper.

import type { AiCheck } from "./proofreader";

export type View = {
  /** Scales the whole page: text and page width together. 1 = 100%. */
  zoom: number;
  /** Body text size in px at 100% zoom. The page width stays the same. */
  textSize: number;
  /** Indent the first line of every paragraph (as most papers want). */
  indentAll: boolean;
  /** Width of the page's text at 100% zoom, in px: the margins are what's left either side. */
  pageWidth: number;
  /** Width of the chat on the left, in px. */
  chatWidth: number;
  /** Width of the side panel on the right, in px. */
  panelWidth: number;
  /** Light, dark, or follow the computer's setting. */
  theme: Theme;
  /** The typeface of the paper itself. */
  font: DocFont;
  /** Line spacing of the paper. */
  spacing: LineSpacing;
  /** Show the text on a sheet of paper (off: straight on the background). */
  sheet: boolean;
  /** Show the toolbar along the top. */
  toolbar: boolean;
  /** Check spelling and grammar as you write. */
  check: boolean;
  /** AI proofreading: off, suggesting, or fixing what's plainly wrong. */
  aiCheck: AiCheck;
  /** Which English the checker expects. */
  dialect: Dialect;
};

export type Dialect = "us" | "uk" | "au" | "ca" | "in";
export const DIALECTS: { id: Dialect; label: string }[] = [
  { id: "us", label: "American English" },
  { id: "uk", label: "British English" },
  { id: "ca", label: "Canadian English" },
  { id: "au", label: "Australian English" },
  { id: "in", label: "Indian English" },
];

export type Theme = "system" | "light" | "dark";
export type DocFont = "book" | "times" | "georgia" | "sans";
export type LineSpacing = "single" | "comfortable" | "oneHalf" | "double";

export const THEMES: { id: Theme; label: string }[] = [
  { id: "system", label: "Match my computer" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

/** css: the page's font stack. word: the font named in a Word export. */
export const DOC_FONTS: { id: DocFont; label: string; css: string; word: string }[] = [
  { id: "book", label: "Book (Charter)", css: 'Charter, "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif', word: "Charter" },
  { id: "times", label: "Times New Roman", css: '"Times New Roman", Times, "Liberation Serif", serif', word: "Times New Roman" },
  { id: "georgia", label: "Georgia", css: 'Georgia, "DejaVu Serif", serif', word: "Georgia" },
  { id: "sans", label: "Sans serif", css: '"Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif', word: "Calibri" },
];

/** css: line-height on the page. word: Word's line spacing in 240ths of a line. */
export const SPACINGS: { id: LineSpacing; label: string; css: number; word: number }[] = [
  { id: "single", label: "Single", css: 1.3, word: 240 },
  { id: "comfortable", label: "Comfortable", css: 1.65, word: 330 },
  { id: "oneHalf", label: "1.5 lines", css: 1.95, word: 360 },
  { id: "double", label: "Double (most class papers)", css: 2.4, word: 480 },
];

export const fontOf = (id: DocFont) => DOC_FONTS.find((f) => f.id === id) ?? DOC_FONTS[0];
export const spacingOf = (id: LineSpacing) => SPACINGS.find((s) => s.id === id) ?? SPACINGS[1];

export const ZOOM_STEPS = [0.5, 0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const;
export const TEXT_MIN = 13;
export const TEXT_MAX = 32;
export const PAGE_MIN = 320;
export const PAGE_MAX = 1600;
export const CHAT_MIN = 260;
export const CHAT_MAX = 760;
export const PANEL_MIN = 200;
export const PANEL_MAX = 600;
/** The page keeps at least this much room between the two sides. */
export const MAIN_MIN = 340;

export const DEFAULT_VIEW: View = {
  zoom: 1,
  textSize: 19,
  indentAll: false,
  pageWidth: 665,
  chatWidth: 360,
  panelWidth: 280,
  theme: "system",
  font: "book",
  spacing: "comfortable",
  sheet: true,
  toolbar: true,
  check: true,
  aiCheck: "off",
  dialect: "us",
};

const KEY = "paper-editor.view";

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

export function normalizeView(v: unknown): View {
  const o = (v && typeof v === "object" ? v : {}) as Partial<Record<keyof View, unknown>>;
  const d = DEFAULT_VIEW;
  return {
    zoom: clamp(num(o.zoom, d.zoom), ZOOM_STEPS[0], ZOOM_STEPS[ZOOM_STEPS.length - 1]),
    textSize: Math.round(clamp(num(o.textSize, d.textSize), TEXT_MIN, TEXT_MAX)),
    indentAll: typeof o.indentAll === "boolean" ? o.indentAll : d.indentAll,
    pageWidth: Math.round(clamp(num(o.pageWidth, d.pageWidth), PAGE_MIN, PAGE_MAX)),
    chatWidth: Math.round(clamp(num(o.chatWidth, d.chatWidth), CHAT_MIN, CHAT_MAX)),
    panelWidth: Math.round(clamp(num(o.panelWidth, d.panelWidth), PANEL_MIN, PANEL_MAX)),
    theme: THEMES.some((t) => t.id === o.theme) ? (o.theme as Theme) : d.theme,
    font: DOC_FONTS.some((f) => f.id === o.font) ? (o.font as DocFont) : d.font,
    spacing: SPACINGS.some((x) => x.id === o.spacing) ? (o.spacing as LineSpacing) : d.spacing,
    sheet: typeof o.sheet === "boolean" ? o.sheet : d.sheet,
    toolbar: typeof o.toolbar === "boolean" ? o.toolbar : d.toolbar,
    check: typeof o.check === "boolean" ? o.check : d.check,
    aiCheck: o.aiCheck === "suggest" || o.aiCheck === "fix" ? o.aiCheck : "off",
    dialect: DIALECTS.some((x) => x.id === o.dialect) ? (o.dialect as Dialect) : d.dialect,
  };
}

export function loadView(): View {
  try {
    const raw = localStorage.getItem(KEY);
    return normalizeView(raw ? JSON.parse(raw) : null);
  } catch {
    return { ...DEFAULT_VIEW };
  }
}

export function saveView(v: View): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* storage full or blocked: the view still works for this visit */
  }
}

/** The next zoom step up (dir 1) or down (dir -1) from any zoom. */
export function stepZoom(zoom: number, dir: 1 | -1): number {
  if (dir > 0) return ZOOM_STEPS.find((s) => s > zoom + 0.001) ?? ZOOM_STEPS[ZOOM_STEPS.length - 1];
  return [...ZOOM_STEPS].reverse().find((s) => s < zoom - 0.001) ?? ZOOM_STEPS[0];
}

export function stepText(size: number, dir: 1 | -1): number {
  return clamp(Math.round(size) + dir, TEXT_MIN, TEXT_MAX);
}

/**
 * A side's width after a drag, kept inside its limits and leaving the page at
 * least MAIN_MIN. `other` is the width the other side takes (0 when hidden).
 */
export function fitWidth(side: "chat" | "panel", want: number, windowWidth: number, other: number): number {
  const [lo, hi] = side === "chat" ? [CHAT_MIN, CHAT_MAX] : [PANEL_MIN, PANEL_MAX];
  const room = windowWidth - other - MAIN_MIN;
  return Math.round(clamp(want, lo, Math.max(lo, Math.min(hi, room))));
}

export const zoomLabel = (z: number) => `${Math.round(z * 100)}%`;

/** Page width after dragging one of its edges by dx screen px (both margins move together). */
export function dragPage(startWidth: number, dx: number, side: "left" | "right", zoom: number): number {
  const grow = side === "right" ? dx : -dx;
  return Math.round(clamp(startWidth + (2 * grow) / zoom, PAGE_MIN, PAGE_MAX));
}
