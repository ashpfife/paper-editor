// Getting the paper out as a file: Word (.docx) and plain text. Markdown and
// rich-text copy live in editor/markdown.ts. PDF is the page's print layout
// (see @media print in styles.css): saved by the desktop app, printed by the browser.

import type { View } from "./view";
import { fontOf, spacingOf } from "./view";

type Mark = { type: string };
type PMJson = { type: string; text?: string; marks?: Mark[]; attrs?: Record<string, unknown>; content?: PMJson[] };

const TWIPS_PER_INCH = 1440;

/** The draft as plain text: paragraphs separated by a blank line. */
export function toPlainText(doc: PMJson): string {
  const block = (b: PMJson) => (b.content ?? []).map((n) => (n.type === "hardBreak" ? "\n" : (n.text ?? ""))).join("");
  return (doc.content ?? []).map(block).join("\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

/** A Word document with the page's font, line spacing and indents, on US Letter with 1 inch margins. */
export async function toDocx(doc: PMJson, view: View): Promise<Blob> {
  const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import("docx");
  const font = fontOf(view.font).word;
  const line = spacingOf(view.spacing).word;
  // Double-spaced papers have no extra gap between paragraphs; the others get a little.
  const after = view.spacing === "double" ? 0 : 160;

  const runs = (nodes: PMJson[] = []) =>
    nodes.map((n) => {
      if (n.type === "hardBreak") return new TextRun({ break: 1 });
      const marks = new Set((n.marks ?? []).map((m) => m.type));
      return new TextRun({ text: n.text ?? "", bold: marks.has("bold"), italics: marks.has("italic") });
    });

  const LEVELS = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3] as const;
  const children = (doc.content ?? []).map((b) => {
    if (b.type === "heading") {
      const level = Math.min(3, Math.max(1, Number(b.attrs?.level) || 1));
      return new Paragraph({ heading: LEVELS[level - 1], children: runs(b.content) });
    }
    const indent = Number(b.attrs?.indent) || 0;
    const firstLine = view.indentAll || b.attrs?.firstLine === true;
    return new Paragraph({
      children: runs(b.content),
      indent: {
        left: indent ? indent * (TWIPS_PER_INCH / 2) : undefined,
        firstLine: firstLine ? TWIPS_PER_INCH / 2 : undefined,
      },
    });
  });

  const heading = (id: string, name: string, size: number) => ({
    id,
    name,
    basedOn: "Normal",
    next: "Normal",
    quickFormat: true,
    run: { font, size, bold: true, color: "000000" },
    paragraph: { spacing: { before: 240, after: 120 }, keepNext: true },
  });

  const file = new Document({
    creator: "Inkling",
    styles: {
      default: { document: { run: { font, size: 24 }, paragraph: { spacing: { line, after } } } },
      paragraphStyles: [heading("Heading1", "Heading 1", 32), heading("Heading2", "Heading 2", 28), heading("Heading3", "Heading 3", 24)],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 12240, height: 15840 },
            margin: { top: TWIPS_PER_INCH, right: TWIPS_PER_INCH, bottom: TWIPS_PER_INCH, left: TWIPS_PER_INCH },
          },
        },
        children: children.length ? children : [new Paragraph({ children: [] })],
      },
    ],
  });
  return Packer.toBlob(file);
}

export function downloadBlob(name: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Words, characters and the like, for the word-count popover. */
export function textStats(text: string) {
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length : 0;
  const paragraphs = trimmed ? trimmed.split(/\n\s*\n/).filter((p) => p.trim()).length : 0;
  const sentences = trimmed ? (trimmed.match(/[^.!?]+[.!?]+(?=\s|$)/g)?.length ?? 0) || (words ? 1 : 0) : 0;
  return {
    words,
    characters: text.replace(/\n/g, "").length,
    charactersNoSpaces: text.replace(/\s/g, "").length,
    paragraphs,
    sentences,
    /** Minutes, at about 238 words a minute (reading) and 130 (aloud). */
    readMinutes: words / 238,
    speakMinutes: words / 130,
  };
}

export const minutesLabel = (m: number) => (m < 1 ? "under a minute" : `${Math.round(m)} min`);
