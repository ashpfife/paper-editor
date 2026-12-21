// The words in a saved paper, whose content is the editor's JSON.

import { plain, type CiteRun } from "../../shared/cite";

type Json = { type?: string; text?: string; attrs?: Record<string, unknown>; content?: Json[] };
export type TextBlock = { kind: "heading" | "text" | "rule"; text: string };

/** Paragraphs and headings in order; `limit` stops early, for previews. */
export function textBlocks(content: unknown, limit = Infinity): TextBlock[] {
  const out: TextBlock[] = [];
  const inline = (n: Json): string =>
    n.type === "citation" ? plain((n.attrs?.runs as CiteRun[] | undefined) ?? []) : n.type === "hardBreak" ? "\n" : (n.text ?? (n.content ?? []).map(inline).join(""));
  const walk = (n: Json) => {
    if (out.length >= limit) return;
    if (n.type === "paragraph" || n.type === "heading") {
      const text = (n.content ?? []).map(inline).join("");
      if (text.trim()) out.push({ kind: n.type === "heading" ? "heading" : "text", text });
    } else n.content?.forEach(walk);
  };
  if (content && typeof content === "object") walk(content as Json);
  return out;
}

export const contentText = (content: unknown) => textBlocks(content).map((b) => b.text).join("\n\n");
