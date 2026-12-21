// The first page of a paper and what's at the top of every page, for MLA, APA
// and Chicago. One description of it, drawn by the page, the PDF and Word.

import { roleFromTitle } from "./modes";
import type { CiteStyle } from "./cite";

export type FrontInfo = {
  style: CiteStyle;
  front: boolean;
  pageNumbers: boolean;
  author: string;
  instructor: string;
  course: string;
  school: string;
  date: string;
};

/** A line on the first page. `gap`: blank lines above it. */
export type FrontLine = { text: string; bold?: boolean; gap?: number };
export type Front =
  /** MLA: a heading above the title, on the paper's first page. */
  | { kind: "heading"; lines: FrontLine[] }
  /** APA and Chicago: a page of its own. */
  | { kind: "page"; lines: FrontLine[]; hasTitle: boolean };

export const blankFront = (style: CiteStyle): FrontInfo => ({
  style,
  front: false,
  pageNumbers: false,
  author: "",
  instructor: "",
  course: "",
  school: "",
  date: "",
});

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** MLA writes 21 December 2026; the others December 21, 2026. */
export function dateFor(style: CiteStyle, d: Date): string {
  const m = MONTHS[d.getMonth()];
  return style === "mla" ? `${d.getDate()} ${m} ${d.getFullYear()}` : `${m} ${d.getDate()}, ${d.getFullYear()}`;
}

/** The first page, or null when it's off or there's nothing to put on it. */
export function frontOf(f: FrontInfo | undefined, title: string): Front | null {
  if (!f?.front) return null;
  const some = (...xs: (FrontLine | null)[]) => xs.filter((x): x is FrontLine => !!x && !!x.text.trim());
  const line = (text: string, extra: Partial<FrontLine> = {}): FrontLine => ({ text: text.trim(), ...extra });
  if (f.style === "mla") {
    const lines = some(line(f.author), line(f.instructor), line(f.course), line(f.date));
    return lines.length ? { kind: "heading", lines } : null;
  }
  const hasTitle = !!title.trim();
  const lines =
    f.style === "apa"
      ? some(line(title, { bold: true, gap: 3 }), line(f.author, { gap: 1 }), line(f.school), line(f.course), line(f.instructor), line(f.date))
      : some(line(title, { bold: true, gap: 6 }), line(f.author, { gap: 6 }), line(f.course), line(f.instructor), line(f.school), line(f.date));
  return lines.length ? { kind: "page", lines, hasTitle } : null;
}

/** What comes before the page number at the top right: MLA puts the surname there. */
export function headerName(f: FrontInfo): string {
  if (f.style !== "mla") return "";
  const name = f.author.trim();
  if (name.includes(",")) return name.split(",")[0].trim();
  const words = name.split(/\s+/).filter((w) => !/^(?:jr|sr|ii|iii|iv)\.?$/i.test(w));
  return words.at(-1) ?? "";
}

/** Chicago leaves the number off its title page. */
export const skipsFirst = (f: FrontInfo, title: string) => f.style === "chicago" && frontOf(f, title)?.kind === "page";

type Json = { type?: string; text?: string; content?: Json[]; attrs?: { level?: number } };
const textIn = (n: Json): string => n.text ?? (n.content ?? []).map(textIn).join("");
/** The paper's title: the heading it opens with, unless that's its first section ("Introduction"). */
export function titleIn(content: unknown): string {
  const blocks = (content as Json | null)?.content ?? [];
  if (blocks[0]?.type !== "heading") return "";
  const title = textIn(blocks[0]).trim();
  const level = blocks[0].attrs?.level ?? 1;
  const section = roleFromTitle(title) || (level > 1 && blocks.slice(1).some((b) => b.type === "heading" && (b.attrs?.level ?? 1) <= level));
  return section ? "" : title;
}

/** What to call the paper in a list: its title, or the first thing in it that isn't a section heading. */
export function nameIn(content: unknown): string {
  const title = titleIn(content);
  if (title) return title.slice(0, 80);
  const first = ((content as Json | null)?.content ?? []).filter((b) => b.type !== "heading").map((b) => textIn(b).trim()).find(Boolean);
  return first?.slice(0, 80) || "Untitled";
}

/** The page numbers, as print CSS. */
export function pageCss(f: FrontInfo | undefined, title: string, font: string): string {
  if (!f?.pageNumbers) return "";
  const name = headerName(f).replace(/["\\\n<]/g, "");
  const css = `@page { @top-right { content: "${name ? `${name} ` : ""}" counter(page); font: 12pt ${font}; color: #000; } }`;
  return skipsFirst(f, title) ? `${css}\n@page :first { @top-right { content: none; } }` : css;
}
