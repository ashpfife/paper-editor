// Getting the paper out as a file: Word (.docx) and plain text. Markdown and
// rich-text copy live in editor/markdown.ts. PDF is the page's print layout
// (see @media print in styles.css): saved by the desktop app, printed by the browser.

import type { View } from "./view";
import { fontOf, spacingOf } from "./view";
import { hexOf } from "../editor/formatting";
import { plain, type CiteRun, type WorkEntry } from "../../shared/cite";
import { frontOf, headerName, skipsFirst, titleIn, type FrontInfo } from "../../shared/front";

type Mark = { type: string; attrs?: Record<string, unknown> };
type PMJson = { type: string; text?: string; marks?: Mark[]; attrs?: Record<string, unknown>; content?: PMJson[] };

const TWIPS_PER_INCH = 1440;
/** Widest a picture can be on the page: 6.5 inches, in pixels at 96 per inch. */
const PAGE_PX = 624;

/** The draft as plain text: paragraphs separated by a blank line, lists one item a line. */
export function toPlainText(doc: PMJson, format?: FrontInfo): string {
  const front = frontOf(format, titleIn(doc));
  const head = front ? front.lines.map((l) => l.text).join("\n") + "\n\n" : "";
  const inline = (nodes: PMJson[] = []) =>
    nodes
      .map((n) => (n.type === "hardBreak" ? "\n" : n.type === "citation" ? plain((n.attrs?.runs as CiteRun[]) ?? []) : n.type === "image" ? `[Picture${n.attrs?.alt ? `: ${n.attrs.alt}` : ""}]` : (n.text ?? "")))
      .join("");
  const blocks = (nodes: PMJson[] = [], indent = ""): string[] =>
    nodes.flatMap((b): string[] => {
      switch (b.type) {
        case "bulletList":
        case "orderedList":
        case "taskList": {
          const start = Number(b.attrs?.start ?? 1) || 1;
          const lines = (b.content ?? []).map((item, i) => {
            const marker = b.type === "orderedList" ? `${start + i}. ` : b.type === "taskList" ? (item.attrs?.checked ? "☑ " : "☐ ") : "• ";
            const inner = blocks(item.content, indent + "   ");
            return [indent + marker + (inner[0] ?? "").trimStart(), ...inner.slice(1)].join("\n");
          });
          return [lines.join("\n")];
        }
        case "blockquote":
          return blocks(b.content, indent + "    ");
        case "horizontalRule":
          return [indent + "———"];
        case "pageBreak":
          return [];
        case "worksCited":
          return [String(b.attrs?.title ?? "Works Cited"), ...((b.attrs?.entries as WorkEntry[]) ?? []).map((e) => plain(e.runs))];
        case "image":
          return [indent + inline([b])];
        case "table":
          return [
            (b.content ?? [])
              .map((r) => (r.content ?? []).map((c) => blocks(c.content).join(" ").replace(/\s+/g, " ").trim()).join("\t"))
              .map((l) => indent + l)
              .join("\n"),
          ];
        default:
          return [indent + inline(b.content)];
      }
    });
  return head + blocks(doc.content).join("\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

const DOCX_IMAGE = { "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/gif": "gif", "image/bmp": "bmp" } as const;

/** A picture's bytes, its type for Word, and its size in pixels (other types become PNG). */
async function pictureFor(src: string, width?: number): Promise<{ data: Uint8Array; type: "png" | "jpg" | "gif" | "bmp"; w: number; h: number } | null> {
  const m = /^data:(image\/[\w+.-]+);base64,(.*)$/s.exec(src);
  if (!m) return null;
  let mime = m[1].toLowerCase();
  let data = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  let w = 0;
  let h = 0;
  if (typeof createImageBitmap === "function") {
    try {
      const bmp = await createImageBitmap(new Blob([data], { type: mime }));
      w = bmp.width;
      h = bmp.height;
      if (!(mime in DOCX_IMAGE)) {
        const c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        c.getContext("2d")!.drawImage(bmp, 0, 0);
        const png = await new Promise<Blob | null>((r) => c.toBlob(r, "image/png"));
        if (!png) return null;
        data = new Uint8Array(await png.arrayBuffer());
        mime = "image/png";
      }
    } catch {
      /* fall back to the stored size */
    }
  }
  const type = DOCX_IMAGE[mime as keyof typeof DOCX_IMAGE];
  if (!type) return null;
  if (!w || !h) {
    w = 480;
    h = 360;
  }
  const shown = Math.min(PAGE_PX, width && width > 0 ? width : w);
  return { data, type, w: Math.round(shown), h: Math.round((shown * h) / w) };
}

/**
 * A Word document of the paper: its font, line spacing and indents, on US
 * Letter with 1 inch margins, with lists, tables, pictures, links and every
 * text style as Word has them.
 */
export async function toDocx(doc: PMJson, view: View, format?: FrontInfo): Promise<Blob> {
  const d = await import("docx");
  const { Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, ExternalHyperlink, ImageRun, PageBreak, Header, PageNumber } = d;
  const { Table, TableRow, TableCell, WidthType, ShadingType, BorderStyle, LevelFormat } = d;
  type Child = InstanceType<typeof d.Paragraph> | InstanceType<typeof d.Table>;
  type Inline = InstanceType<typeof d.TextRun> | InstanceType<typeof d.ExternalHyperlink> | InstanceType<typeof d.ImageRun>;

  const font = fontOf(view.font).word;
  const line = spacingOf(view.spacing).word;
  // Double-spaced papers have no extra gap between paragraphs; the others get a little.
  const after = view.spacing === "double" ? 0 : 160;
  const ALIGN: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
    center: AlignmentType.CENTER,
    right: AlignmentType.RIGHT,
    justify: AlignmentType.JUSTIFIED,
  };

  const image = async (n: PMJson): Promise<InstanceType<typeof d.ImageRun> | null> => {
    const pic = await pictureFor(String(n.attrs?.src ?? ""), Number(n.attrs?.width) || undefined);
    if (!pic) return null;
    return new ImageRun({ type: pic.type, data: pic.data, transformation: { width: pic.w, height: pic.h }, altText: { name: String(n.attrs?.alt ?? "Picture"), description: String(n.attrs?.alt ?? ""), title: "" } });
  };

  const cited = (list: unknown) => ((list as CiteRun[]) ?? []).map((r) => new TextRun({ text: r.text, italics: r.italic }));

  const runs = async (nodes: PMJson[] = [], extra: { bold?: boolean } = {}): Promise<Inline[]> => {
    const out: Inline[] = [];
    for (const n of nodes) {
      if (n.type === "hardBreak") {
        out.push(new TextRun({ break: 1 }));
        continue;
      }
      if (n.type === "citation") {
        out.push(...cited(n.attrs?.runs));
        continue;
      }
      if (n.type === "image") {
        const r = await image(n);
        if (r) out.push(r);
        continue;
      }
      const marks = n.marks ?? [];
      const has = (t: string) => marks.some((m) => m.type === t);
      const ts = marks.find((m) => m.type === "textStyle")?.attrs ?? {};
      const hl = marks.find((m) => m.type === "highlight");
      const link = marks.find((m) => m.type === "link");
      const run = new TextRun({
        text: n.text ?? "",
        bold: has("bold") || extra.bold,
        italics: has("italic"),
        underline: has("underline") || link ? {} : undefined,
        strike: has("strike"),
        superScript: has("superscript"),
        subScript: has("subscript"),
        font: ts.fontFamily ? String(ts.fontFamily) : undefined,
        size: ts.fontSize ? Math.round(Number(ts.fontSize) * 2) : undefined,
        color: hexOf(ts.color as string) ?? (link ? "1F5FBF" : undefined),
        shading: hl ? { type: ShadingType.CLEAR, color: "auto", fill: hexOf(hl.attrs?.color as string) ?? "FFF176" } : undefined,
      });
      out.push(link ? new ExternalHyperlink({ link: String(link.attrs?.href ?? ""), children: [run] }) : run);
    }
    return out;
  };

  type Ctx = {
    /** List depth of the item being written (-1 outside lists). */
    level: number;
    numbering?: { reference: string; level: number; instance?: number };
    /** A checklist box to put before the text. */
    box?: string;
    /** Left indent for the following paragraphs of a list item, in twips. */
    hang?: number;
    quote: number;
    cell?: { header: boolean };
  };
  let lists = 0;

  const paragraph = async (b: PMJson, ctx: Ctx): Promise<InstanceType<typeof d.Paragraph>> => {
    const align = ALIGN[String(b.attrs?.textAlign ?? "")];
    const children = await runs(b.content, { bold: ctx.cell?.header });
    if (ctx.box) children.unshift(new TextRun({ text: ctx.box + " " }));
    const quoteLeft = ctx.quote * 720;
    if (b.type === "heading" && b === doc.content?.[0] && format?.front) {
      // The title the way the style has it: centred, the size of the text.
      const title = (await runs(b.content, { bold: format.style !== "mla" })) as InstanceType<typeof TextRun>[];
      return new Paragraph({ alignment: AlignmentType.CENTER, outlineLevel: 0, children: title });
    }
    if (b.type === "heading") {
      const level = Math.min(3, Math.max(1, Number(b.attrs?.level) || 1));
      return new Paragraph({ heading: [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3][level - 1], alignment: align, children });
    }
    if (ctx.cell) return new Paragraph({ alignment: align, children, spacing: { after: 0, line: 240 } });
    if (ctx.numbering) return new Paragraph({ alignment: align, children, numbering: ctx.numbering, spacing: { after: 60 } });
    if (ctx.level >= 0) return new Paragraph({ alignment: align, children, indent: { left: ctx.hang }, spacing: { after: 60 } });
    const indent = Number(b.attrs?.indent) || 0;
    const firstLine = !ctx.quote && !align && (view.indentAll || b.attrs?.firstLine === true);
    return new Paragraph({
      alignment: align,
      children,
      indent: {
        left: indent * (TWIPS_PER_INCH / 2) + quoteLeft || undefined,
        firstLine: firstLine ? TWIPS_PER_INCH / 2 : undefined,
      },
      border: ctx.quote ? { left: { style: BorderStyle.SINGLE, size: 12, color: "BBBBBB", space: 12 } } : undefined,
    });
  };

  const blocks = async (nodes: PMJson[] = [], ctx: Ctx): Promise<Child[]> => {
    const out: Child[] = [];
    for (const b of nodes) {
      switch (b.type) {
        case "paragraph":
        case "heading":
          out.push(await paragraph(b, ctx));
          break;
        case "bulletList":
        case "orderedList":
        case "taskList": {
          const level = Math.min(8, ctx.level + 1);
          const numbered = b.type === "orderedList";
          const instance = numbered ? ++lists : undefined;
          for (const item of b.content ?? []) {
            const kids = item.content ?? [];
            let first = true;
            for (const k of kids) {
              if (k.type === "paragraph" || k.type === "heading") {
                const box = b.type === "taskList" && first ? (item.attrs?.checked ? "☒" : "☐") : undefined;
                const numbering =
                  first && b.type !== "taskList" ? { reference: numbered ? "numbers" : "bullets", level, ...(numbered ? { instance } : {}) } : undefined;
                out.push(await paragraph(k, { ...ctx, level, numbering, box, hang: 720 * (level + 1) }));
                first = false;
              } else out.push(...(await blocks([k], { ...ctx, level, numbering: undefined, box: undefined })));
            }
          }
          break;
        }
        case "blockquote":
          out.push(...(await blocks(b.content, { ...ctx, quote: ctx.quote + 1 })));
          break;
        case "horizontalRule":
          out.push(new Paragraph({ children: [], border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "999999", space: 1 } } }));
          break;
        case "pageBreak":
          out.push(new Paragraph({ children: [new PageBreak()] }));
          break;
        case "worksCited":
          out.push(
            new Paragraph({ alignment: AlignmentType.CENTER, pageBreakBefore: true, children: [new TextRun({ text: String(b.attrs?.title ?? "Works Cited"), bold: format?.style === "apa" })] }),
            ...((b.attrs?.entries as WorkEntry[]) ?? []).map(
              (e) => new Paragraph({ children: cited(e.runs), indent: { left: TWIPS_PER_INCH / 2, hanging: TWIPS_PER_INCH / 2 } }),
            ),
          );
          break;
        case "image": {
          const r = await image(b);
          if (r) out.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [r] }));
          break;
        }
        case "table": {
          const rows = [];
          for (const r of b.content ?? []) {
            const header = (r.content ?? []).every((c) => c.type === "tableHeader");
            const cells = [];
            for (const c of r.content ?? []) {
              const kids = await blocks(c.content, { level: -1, quote: 0, cell: { header: c.type === "tableHeader" } });
              cells.push(
                new TableCell({
                  children: kids.length ? kids : [new Paragraph({ children: [] })],
                  columnSpan: Number(c.attrs?.colspan) > 1 ? Number(c.attrs?.colspan) : undefined,
                  rowSpan: Number(c.attrs?.rowspan) > 1 ? Number(c.attrs?.rowspan) : undefined,
                  shading: c.type === "tableHeader" ? { type: ShadingType.CLEAR, color: "auto", fill: "EEF2F9" } : undefined,
                  margins: { top: 60, bottom: 60, left: 100, right: 100 },
                }),
              );
            }
            if (cells.length) rows.push(new TableRow({ children: cells, tableHeader: header }));
          }
          if (rows.length) {
            out.push(new Table({ rows, width: { size: 100, type: WidthType.PERCENTAGE } }));
            out.push(new Paragraph({ children: [], spacing: { after: 0 } }));
          }
          break;
        }
        default:
          if (b.content) out.push(...(await blocks(b.content, ctx)));
      }
    }
    return out;
  };

  const children = await blocks(doc.content, { level: -1, quote: 0 });

  const title = titleIn(doc);
  const front = frontOf(format, title);
  if (front) {
    const own = front.kind === "page";
    const lines = front.lines.flatMap((l) => [
      ...Array.from({ length: l.gap ?? 0 }, () => new Paragraph({ children: [] })),
      new Paragraph({ alignment: own ? AlignmentType.CENTER : undefined, children: [new TextRun({ text: l.text, bold: l.bold })] }),
    ]);
    children.unshift(...lines, ...(own ? [new Paragraph({ children: [new PageBreak()] })] : []));
  }
  const name = format ? headerName(format) : "";
  const pageHeader = format?.pageNumbers
    ? new Header({
        children: [new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ children: [name ? `${name} ` : "", PageNumber.CURRENT] })] })],
      })
    : undefined;
  const bareFirst = !!format && !!pageHeader && skipsFirst(format, title);

  const heading = (id: string, name: string, size: number) => ({
    id,
    name,
    basedOn: "Normal",
    next: "Normal",
    quickFormat: true,
    run: { font, size, bold: true, color: "000000" },
    paragraph: { spacing: { before: 240, after: 120 }, keepNext: true },
  });
  const levels = (kind: "bullets" | "numbers") =>
    Array.from({ length: 9 }, (_, level) => ({
      level,
      format:
        kind === "bullets"
          ? LevelFormat.BULLET
          : [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][level % 3],
      text: kind === "bullets" ? ["•", "◦", "▪"][level % 3] : `%${level + 1}.`,
      alignment: AlignmentType.LEFT,
      style: { paragraph: { indent: { left: 720 * (level + 1), hanging: 360 } } },
    }));

  const file = new Document({
    creator: "Inkling",
    styles: {
      default: { document: { run: { font, size: 24 }, paragraph: { spacing: { line, after } } } },
      paragraphStyles: [heading("Heading1", "Heading 1", 32), heading("Heading2", "Heading 2", 28), heading("Heading3", "Heading 3", 24)],
    },
    numbering: {
      config: [
        { reference: "bullets", levels: levels("bullets") },
        { reference: "numbers", levels: levels("numbers") },
      ],
    },
    sections: [
      {
        ...(pageHeader ? { headers: { default: pageHeader, ...(bareFirst ? { first: new Header({ children: [new Paragraph({ children: [] })] }) } : {}) } } : {}),
        properties: {
          titlePage: bareFirst || undefined,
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
