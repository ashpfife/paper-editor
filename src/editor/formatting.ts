// The word-processor side of the editor: fonts, sizes, colours, highlights,
// alignment, lists, checklists, links, tables, pictures and page breaks.
// The format bar, the palette, the desktop menu and the keys all go through
// here, so each thing is done one way.
//
// Text sizes are kept in points, as in Word and Google Docs: 12 pt is the
// paper's normal size. On screen a size is drawn relative to the paper's text
// size and zoom (Settings), so making the page bigger keeps the proportions.

import { Extension, Node, mergeAttributes, type Editor } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { TextStyle } from "@tiptap/extension-text-style";
import { Highlight } from "@tiptap/extension-highlight";
import { TextAlign } from "@tiptap/extension-text-align";
import { Subscript } from "@tiptap/extension-subscript";
import { Superscript } from "@tiptap/extension-superscript";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Table, TableCell, TableHeader, TableRow } from "@tiptap/extension-table";
import { Image } from "@tiptap/extension-image";
import { indentParagraphs } from "./indent";

// ---------------------------------------------------------------- fonts

export type FontChoice = { name: string; css: string };

/** Fonts most computers have (with look-alikes where they don't), as in Word and Docs. */
export const FONTS: FontChoice[] = [
  { name: "Arial", css: "Arial, Helvetica, 'Liberation Sans', sans-serif" },
  { name: "Calibri", css: "Calibri, Carlito, 'Segoe UI', sans-serif" },
  { name: "Cambria", css: "Cambria, Caladea, Georgia, serif" },
  { name: "Comic Sans MS", css: "'Comic Sans MS', 'Comic Neue', 'Chalkboard SE', cursive" },
  { name: "Courier New", css: "'Courier New', Courier, 'Liberation Mono', monospace" },
  { name: "Garamond", css: "Garamond, 'EB Garamond', 'Apple Garamond', serif" },
  { name: "Georgia", css: "Georgia, serif" },
  { name: "Helvetica", css: "Helvetica, Arial, 'Liberation Sans', sans-serif" },
  { name: "Palatino", css: "'Palatino Linotype', Palatino, 'Book Antiqua', serif" },
  { name: "Tahoma", css: "Tahoma, Verdana, sans-serif" },
  { name: "Times New Roman", css: "'Times New Roman', Times, 'Liberation Serif', serif" },
  { name: "Trebuchet MS", css: "'Trebuchet MS', 'Lucida Grande', sans-serif" },
  { name: "Verdana", css: "Verdana, Geneva, sans-serif" },
];

const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-\w+|-apple-system|blinkmacsystemfont|inherit|initial|unset)$/i;

/** The font a CSS font-family names, or null for the paper's own font. */
export function fontNameFrom(css: string | null | undefined): string | null {
  if (!css) return null;
  const first = css.split(",")[0]?.trim().replace(/^['"]|['"]$/g, "").trim();
  if (!first || GENERIC.test(first)) return null;
  const known = FONTS.find((f) => f.name.toLowerCase() === first.toLowerCase());
  return known ? known.name : first.slice(0, 60);
}

export function fontCss(name: string): string {
  const known = FONTS.find((f) => f.name === name);
  if (known) return known.css;
  return `"${name.replace(/["\\]/g, "")}", var(--doc-font)`;
}

// ---------------------------------------------------------------- sizes

/** The sizes in the size menu, in points. */
export const SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72];
export const BASE_PT = 12;
export const MIN_PT = 4;
export const MAX_PT = 200;

const clampPt = (n: number) => Math.round(Math.min(MAX_PT, Math.max(MIN_PT, n)) * 2) / 2;

/** A size in points from CSS (pt, px, em, %), or null. */
export function ptFromCss(css: string | null | undefined): number | null {
  if (!css) return null;
  const m = /^(-?[\d.]+)\s*(pt|px|em|rem|%)$/i.exec(css.trim());
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  const unit = m[2].toLowerCase();
  const pt = unit === "pt" ? n : unit === "px" ? n * 0.75 : unit === "%" ? (n / 100) * BASE_PT : n * BASE_PT;
  return clampPt(pt);
}

/** The next size up or down the menu's ladder (Ctrl+Shift+> and <). */
export function stepPt(pt: number, dir: 1 | -1): number {
  if (dir > 0) return SIZES.find((s) => s > pt) ?? clampPt(pt + 12);
  return [...SIZES].reverse().find((s) => s < pt) ?? clampPt(Math.max(MIN_PT, pt - 1));
}

// ---------------------------------------------------------------- colours

export const TEXT_COLORS: { name: string; value: string }[] = [
  { name: "Grey", value: "#6b6b6b" },
  { name: "Red", value: "#c62828" },
  { name: "Orange", value: "#d35400" },
  { name: "Gold", value: "#a87700" },
  { name: "Green", value: "#2e7d32" },
  { name: "Teal", value: "#00796b" },
  { name: "Blue", value: "#1f5fbf" },
  { name: "Ink blue", value: "#2f4a8a" },
  { name: "Purple", value: "#7b3fa0" },
  { name: "Pink", value: "#c2185b" },
];

export const HIGHLIGHTS: { name: string; value: string }[] = [
  { name: "Yellow", value: "#fff176" },
  { name: "Green", value: "#b9f6ca" },
  { name: "Blue", value: "#b3e5fc" },
  { name: "Pink", value: "#f8bbd0" },
  { name: "Orange", value: "#ffcc80" },
  { name: "Purple", value: "#e1bee7" },
  { name: "Grey", value: "#e0e0e0" },
];

/** [r, g, b] from #rgb, #rrggbb or rgb()/rgba() (alpha 0 gives null). */
export function parseRgb(css: string | null | undefined): [number, number, number] | null {
  if (!css) return null;
  const s = css.trim().toLowerCase();
  let m = /^#([0-9a-f]{3})$/.exec(s);
  if (m) return [...m[1]].map((c) => parseInt(c + c, 16)) as [number, number, number];
  m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/.exec(s);
  if (m) {
    if (m[2] === "00") return null;
    return [0, 2, 4].map((i) => parseInt(m![1].slice(i, i + 2), 16)) as [number, number, number];
  }
  m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+%?))?\s*\)$/.exec(s);
  if (m) {
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
    return [m[1], m[2], m[3]].map((v) => Math.round(Number(v))) as [number, number, number];
  }
  if (s === "black") return [0, 0, 0];
  if (s === "white") return [255, 255, 255];
  return null;
}

export const toHex = (rgb: [number, number, number]) => rgb.map((v) => v.toString(16).padStart(2, "0")).join("");

/** A colour as 6-digit hex without the #, for Word; null if it can't be read. */
export function hexOf(css: string | null | undefined): string | null {
  const rgb = parseRgb(css);
  return rgb ? toHex(rgb) : null;
}

/** Pasted text often says "black": that's the normal colour, so it isn't kept (it would vanish in the dark theme). */
const isPlainInk = (rgb: [number, number, number]) => Math.max(...rgb) < 70;
/** Pasted backgrounds that are white or nearly so aren't highlights. */
const isPaper = (rgb: [number, number, number]) => Math.min(...rgb) > 238;

// ---------------------------------------------------------------- extensions

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    textFormat: {
      setFont: (name: string) => ReturnType;
      unsetFont: () => ReturnType;
      setSize: (pt: number) => ReturnType;
      unsetSize: () => ReturnType;
      setTextColor: (color: string) => ReturnType;
      unsetTextColor: () => ReturnType;
    };
    pageBreak: {
      setPageBreak: () => ReturnType;
    };
  }
}

/** Font, size and colour on runs of text (the textStyle mark). */
const TextFormat = Extension.create({
  name: "textFormat",
  addKeyboardShortcuts() {
    return { "Mod-\\": () => this.editor.chain().unsetAllMarks().unsetTextAlign().run() };
  },
  addGlobalAttributes() {
    return [
      {
        types: ["textStyle"],
        attributes: {
          fontFamily: {
            default: null,
            parseHTML: (el) => fontNameFrom(el.style.fontFamily),
            renderHTML: (a) => (a.fontFamily ? { style: `font-family: ${fontCss(a.fontFamily)}`, "data-font": a.fontFamily } : {}),
          },
          fontSize: {
            default: null,
            parseHTML: (el) => {
              const d = Number(el.getAttribute("data-size"));
              if (d > 0) return clampPt(d);
              return ptFromCss(el.style.fontSize);
            },
            renderHTML: (a) => {
              const pt = Number(a.fontSize);
              if (!pt) return {};
              return { style: `font-size: calc(var(--base-size, 1em) * ${+(pt / BASE_PT).toFixed(4)})`, "data-size": String(pt) };
            },
          },
          color: {
            default: null,
            parseHTML: (el) => {
              const rgb = parseRgb(el.style.color);
              return rgb && !isPlainInk(rgb) ? `#${toHex(rgb)}` : null;
            },
            renderHTML: (a) => (a.color ? { style: `color: ${a.color}` } : {}),
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setFont:
        (name: string) =>
        ({ chain }) =>
          chain().setMark("textStyle", { fontFamily: name }).run(),
      unsetFont:
        () =>
        ({ chain }) =>
          chain().setMark("textStyle", { fontFamily: null }).removeEmptyTextStyle().run(),
      setSize:
        (pt: number) =>
        ({ chain }) =>
          chain().setMark("textStyle", { fontSize: clampPt(pt) }).run(),
      unsetSize:
        () =>
        ({ chain }) =>
          chain().setMark("textStyle", { fontSize: null }).removeEmptyTextStyle().run(),
      setTextColor:
        (color: string) =>
        ({ chain }) =>
          chain().setMark("textStyle", { color }).run(),
      unsetTextColor:
        () =>
        ({ chain }) =>
          chain().setMark("textStyle", { color: null }).removeEmptyTextStyle().run(),
    };
  },
});

/** Highlights; pasted spans with a coloured background count too (Google Docs pastes them that way). */
const Highlighter = Highlight.extend({
  parseHTML() {
    return [
      { tag: "mark" },
      {
        tag: "span",
        consuming: false,
        getAttrs: (el) => {
          const rgb = parseRgb((el as HTMLElement).style.backgroundColor);
          return rgb && !isPaper(rgb) ? {} : false;
        },
      },
    ];
  },
}).configure({ multicolor: true });

/** A page break: the next thing starts on a new page when printed or exported. Ctrl+Enter, as in Word. */
const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML: () => [{ tag: "div[data-page-break]" }],
  renderHTML: ({ HTMLAttributes }) => ["div", mergeAttributes(HTMLAttributes, { "data-page-break": "", class: "page-break" })],
  addCommands() {
    return {
      setPageBreak:
        () =>
        ({ chain }) =>
          chain().insertContent([{ type: this.name }, { type: "paragraph" }]).run(),
    };
  },
  addKeyboardShortcuts() {
    return { "Mod-Enter": () => this.editor.commands.setPageBreak() };
  },
});

const MAX_IMAGE_W = 1600;

/** A picture file as a data URL, made smaller first if it's very big. */
export async function imageDataUrl(file: Blob): Promise<string> {
  const raw = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
  if (file.size < 1_500_000 || typeof createImageBitmap !== "function") return raw;
  try {
    const bmp = await createImageBitmap(file);
    if (bmp.width <= MAX_IMAGE_W) return raw;
    const scale = MAX_IMAGE_W / bmp.width;
    const c = document.createElement("canvas");
    c.width = MAX_IMAGE_W;
    c.height = Math.round(bmp.height * scale);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.88);
  } catch {
    return raw;
  }
}

/** Puts pictures in at `pos` (or the cursor). */
export async function insertImages(view: EditorView, files: File[], pos?: number) {
  for (const f of files.filter((f) => f.type.startsWith("image/"))) {
    const src = await imageDataUrl(f);
    const node = view.state.schema.nodes.image?.create({ src, alt: f.name.replace(/\.[^.]+$/, "") });
    if (!node) return;
    const at = pos ?? view.state.selection.from;
    view.dispatch(view.state.tr.insert(Math.min(at, view.state.doc.content.size), node).scrollIntoView());
  }
}

/** Pictures pasted or dropped in from files. */
const ImageFiles = Extension.create({
  name: "imageFiles",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handlePaste: (view, event) => {
            const files = [...(event.clipboardData?.files ?? [])].filter((f) => f.type.startsWith("image/"));
            if (!files.length) return false;
            void insertImages(view, files);
            return true;
          },
          handleDrop: (view, event) => {
            const files = [...((event as DragEvent).dataTransfer?.files ?? [])].filter((f) => f.type.startsWith("image/"));
            if (!files.length) return false;
            const at = view.posAtCoords({ left: (event as DragEvent).clientX, top: (event as DragEvent).clientY });
            void insertImages(view, files, at?.pos);
            return true;
          },
        },
      }),
    ];
  },
});

/** Ctrl/⌘+click opens a link (a plain click puts the cursor in it, for editing). */
const LinkClicks = Extension.create({
  name: "linkClicks",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleClick: (_view, _pos, event) => {
            if (!(event.ctrlKey || event.metaKey)) return false;
            const a = (event.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
            if (!a) return false;
            window.open(a.href, "_blank", "noopener,noreferrer");
            return true;
          },
        },
      }),
    ];
  },
});

/** StarterKit options for the parts the paper uses. */
export const starterKitOptions = {
  code: false,
  codeBlock: false,
  heading: { levels: [1, 2, 3] as (1 | 2 | 3)[] },
  link: {
    openOnClick: false,
    autolink: true,
    linkOnPaste: true,
    defaultProtocol: "https",
    HTMLAttributes: { rel: "noopener noreferrer nofollow", target: "_blank" },
  },
} as const;

/** Everything above, for useEditor's extension list. */
export function formattingExtensions() {
  return [
    TextStyle,
    TextFormat,
    Highlighter,
    TextAlign.extend({
      // Left is the normal alignment: going back to it clears the setting.
      addKeyboardShortcuts() {
        return {
          ...this.parent?.(),
          "Mod-Shift-l": () => this.editor.commands.unsetTextAlign(),
        };
      },
    }).configure({ types: ["heading", "paragraph"], alignments: ["left", "center", "right", "justify"] }),
    Subscript,
    Superscript,
    TaskList,
    TaskItem.configure({ nested: true }),
    Table.configure({ resizable: true, lastColumnResizable: false, allowTableNodeSelection: true }),
    TableRow,
    TableHeader,
    TableCell,
    Image.configure({
      allowBase64: true,
      inline: false,
      resize: { enabled: true, alwaysPreserveAspectRatio: true, minWidth: 40, minHeight: 40, directions: ["bottom-right", "bottom-left", "top-right", "top-left"] },
    }),
    PageBreak,
    ImageFiles,
    LinkClicks,
  ];
}

// ---------------------------------------------------------------- reading the selection

export type Align = "left" | "center" | "right" | "justify";

/** What the format bar shows for the selection. */
export type FormatState = {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  superscript: boolean;
  subscript: boolean;
  level: 0 | 1 | 2 | 3;
  font: string | null;
  /** Points; null when the selection mixes sizes. */
  size: number | null;
  color: string | null;
  highlight: string | null;
  align: Align;
  bullet: boolean;
  ordered: boolean;
  task: boolean;
  quote: boolean;
  link: string | null;
  table: boolean;
  undo: boolean;
  redo: boolean;
};

/** The size at the cursor or across the selection, in points (12 when nothing is set). */
export function sizeAt(editor: Editor): number | null {
  const { state } = editor;
  const { from, to, empty } = state.selection;
  const type = state.schema.marks.textStyle;
  const of = (marks: readonly { type: unknown; attrs: Record<string, unknown> }[]) => {
    const m = marks.find((x) => x.type === type);
    return Number(m?.attrs.fontSize) || BASE_PT;
  };
  if (empty) return of(state.storedMarks ?? state.selection.$from.marks());
  let size: number | null | undefined;
  state.doc.nodesBetween(from, to, (n) => {
    if (!n.isText) return true;
    const s = of(n.marks);
    if (size === undefined) size = s;
    else if (size !== s) size = null;
    return false;
  });
  return size === undefined ? BASE_PT : size;
}

export function formatState(e: Editor): FormatState {
  const ts = e.getAttributes("textStyle");
  const align = (["center", "right", "justify"] as Align[]).find((a) => e.isActive({ textAlign: a })) ?? "left";
  return {
    bold: e.isActive("bold"),
    italic: e.isActive("italic"),
    underline: e.isActive("underline"),
    strike: e.isActive("strike"),
    superscript: e.isActive("superscript"),
    subscript: e.isActive("subscript"),
    level: (([1, 2, 3] as const).find((l) => e.isActive("heading", { level: l })) ?? 0) as FormatState["level"],
    font: (ts.fontFamily as string) || null,
    size: sizeAt(e),
    color: (ts.color as string) || null,
    highlight: e.isActive("highlight") ? ((e.getAttributes("highlight").color as string) || HIGHLIGHTS[0].value) : null,
    align,
    bullet: e.isActive("bulletList"),
    ordered: e.isActive("orderedList"),
    task: e.isActive("taskList"),
    quote: e.isActive("blockquote"),
    link: e.isActive("link") ? ((e.getAttributes("link").href as string) || "") : null,
    table: e.isActive("table"),
    undo: e.can().undo(),
    redo: e.can().redo(),
  };
}

// ---------------------------------------------------------------- doing it

export type FormatCommand =
  | "underline"
  | "strike"
  | "superscript"
  | "subscript"
  | "bullet-list"
  | "ordered-list"
  | "task-list"
  | "quote"
  | "align-left"
  | "align-center"
  | "align-right"
  | "align-justify"
  | "indent"
  | "outdent"
  | "hr"
  | "page-break"
  | "clear-format"
  | "size-up"
  | "size-down"
  | "unlink"
  | "table-insert"
  | "table-row-above"
  | "table-row-below"
  | "table-col-left"
  | "table-col-right"
  | "table-row-delete"
  | "table-col-delete"
  | "table-header"
  | "table-delete";

const LIST_ITEMS = ["listItem", "taskItem"];

/**
 * A command chain with the cursor back in the draft now. (TipTap's own focus()
 * waits a frame, and keys typed in that frame would go nowhere.)
 */
export function chainNow(editor: Editor) {
  if (!editor.view.hasFocus()) editor.view.focus();
  return editor.chain();
}

/** Runs one formatting command on the selection. Returns false if it didn't apply. */
export function runFormat(editor: Editor, id: FormatCommand, opts: { indentAll?: boolean; /** Leave the keyboard where it is. */ quiet?: boolean } = {}): boolean {
  const c = opts.quiet ? editor.chain() : chainNow(editor);
  switch (id) {
    case "underline":
      return c.toggleUnderline().run();
    case "strike":
      return c.toggleStrike().run();
    case "superscript":
      return c.unsetSubscript().toggleSuperscript().run();
    case "subscript":
      return c.unsetSuperscript().toggleSubscript().run();
    case "bullet-list":
      return c.toggleBulletList().run();
    case "ordered-list":
      return c.toggleOrderedList().run();
    case "task-list":
      return c.toggleTaskList().run();
    case "quote":
      return c.toggleBlockquote().run();
    case "align-left":
      return c.unsetTextAlign().run();
    case "align-center":
    case "align-right":
    case "align-justify":
      return c.setTextAlign(id.slice(6)).run();
    case "indent":
    case "outdent": {
      const item = LIST_ITEMS.find((t) => editor.isActive(t));
      if (item) return id === "indent" ? c.sinkListItem(item).run() : c.liftListItem(item).run();
      // Paragraph indents: the same as Tab and Shift+Tab.
      const tr = indentParagraphs(editor.state, id === "indent" ? 1 : -1, !!opts.indentAll);
      if (tr) editor.view.dispatch(tr);
      return !!tr;
    }
    case "hr":
      return c.setHorizontalRule().run();
    case "page-break":
      return c.setPageBreak().run();
    case "clear-format":
      return c.unsetAllMarks().unsetTextAlign().run();
    case "size-up":
    case "size-down": {
      const now = sizeAt(editor) ?? BASE_PT;
      const next = stepPt(now, id === "size-up" ? 1 : -1);
      return next === BASE_PT ? c.unsetSize().run() : c.setSize(next).run();
    }
    case "unlink":
      return c.extendMarkRange("link").unsetLink().run();
    case "table-insert":
      return c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
    case "table-row-above":
      return c.addRowBefore().run();
    case "table-row-below":
      return c.addRowAfter().run();
    case "table-col-left":
      return c.addColumnBefore().run();
    case "table-col-right":
      return c.addColumnAfter().run();
    case "table-row-delete":
      return c.deleteRow().run();
    case "table-col-delete":
      return c.deleteColumn().run();
    case "table-header":
      return c.toggleHeaderRow().run();
    case "table-delete":
      return c.deleteTable().run();
  }
}

/** A link address as typed: adds https:// to bare addresses, mailto: to emails. */
export function normalizeHref(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  if (/^(https?:|mailto:|tel:)/i.test(s)) return s;
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return `mailto:${s}`;
  if (/^(javascript|data|vbscript|file):/i.test(s)) return null;
  if (/^[\w-]+(\.[\w-]+)+([/?#:].*)?$/.test(s)) return `https://${s}`;
  return null;
}

/** Sizes as points and page breaks as real ones, for pasting into Word or Google Docs. */
export function formattingForPaste(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  doc.body.querySelectorAll<HTMLElement>("[data-size]").forEach((el) => {
    el.style.fontSize = `${el.getAttribute("data-size")}pt`;
    el.removeAttribute("data-size");
  });
  doc.body.querySelectorAll<HTMLElement>("[data-font]").forEach((el) => {
    const name = el.getAttribute("data-font")!;
    el.style.fontFamily = `'${name.replace(/'/g, "")}'`;
    el.removeAttribute("data-font");
  });
  doc.body.querySelectorAll("div[data-page-break]").forEach((el) => {
    const br = doc.createElement("br");
    br.setAttribute("style", "page-break-before: always; clear: both");
    el.replaceWith(br);
  });
  return doc.body.innerHTML;
}
