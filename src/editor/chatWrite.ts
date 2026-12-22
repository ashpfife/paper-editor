// Writing and formatting in the page for the chat: finding the words it means,
// putting text in as one step, and taking it back out later, even after more
// has been written elsewhere in the paper.

import type { Editor } from "@tiptap/core";
import { DOMParser, Fragment, Slice, type Mark, type Node as PMNode } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { Mapping } from "@tiptap/pm/transform";
import { markdownHtml } from "../lib/openPaper";
import { fontNameFrom, hexOf, runFormat, type FormatCommand } from "./formatting";
import { spotlight } from "./spotlight";
import { citationsIn } from "./citations";

export type PageChange = { where: "replace" | "before" | "after" | "end" | "cursor"; find?: string; text: string };
export type FormatChange = { where: "find" | "headings" | "all"; find?: string; apply?: string[]; font?: string; size?: number; color?: string; highlight?: string };
export type Range = { from: number; to: number };
/** Something that can't be done, in words for the model. */
export class CantWrite extends Error {}

/** Same length out as in, so places in it are places in the text. */
const even = (s: string) => s.replace(/[\u2018\u2019\u201a\u2032]/g, "'").replace(/[\u201c\u201d\u201e\u2033]/g, '"').replace(/[\u00a0\u2009\u202f\t]/g, " ").replace(/[\u2010\u2011]/g, "-");

/** The paper as the chat reads it, with where each character is. */
function flat(doc: PMNode): { text: string; from: number[]; to: number[] } {
  let text = "";
  const from: number[] = [];
  const to: number[] = [];
  const put = (s: string, a: number, step: boolean) => {
    for (let i = 0; i < s.length; i++) {
      from.push(step ? a + i : a);
      to.push(step ? a + i + 1 : a + 1);
    }
    text += s;
  };
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (text) put("\n\n", pos, false);
    node.forEach((child, offset) => {
      const at = pos + 1 + offset;
      if (child.isText) put(child.text!, at, true);
      else put(child.type.name === "hardBreak" ? "\n" : (child.type.spec.leafText?.(child) ?? ""), at, false);
    });
    return false;
  });
  return { text: even(text), from, to };
}

/** Where `find` is. It has to be there exactly once. */
export function findText(doc: PMNode, find: string | undefined): Range {
  const want = even((find ?? "").replace(/\r/g, "").replace(/\n\s*\n+/g, "\n\n")).trim();
  if (!want) throw new CantWrite("`find` is needed: copy the words from the draft.");
  const f = flat(doc);
  // The draft's own headings may have been quoted with their Markdown marks.
  for (const w of new Set([want, want.replace(/^#{1,3}\s+/, "")])) {
    const at = f.text.indexOf(w);
    if (at < 0) continue;
    if (f.text.indexOf(w, at + 1) >= 0) throw new CantWrite(`"${w.slice(0, 60)}" is in the draft more than once. Copy more of the words around it.`);
    return { from: f.from[at], to: f.to[at + w.length - 1] };
  }
  throw new CantWrite(`"${want.slice(0, 60)}" isn't in the draft. Copy the words exactly as they are there.`);
}

/** Markdown from the chat as the page's own content. `[[S1, 12]]` becomes a citation. */
export function contentOf(editor: Editor, text: string, sourceId: (label: string) => string | undefined): Fragment {
  const html = markdownHtml(text.replace(/\r\n?/g, "\n").trim()).replace(/\s*\[\[\s*((?:S\d+[^\]]*?))\s*\]\]/g, (_, inner: string) => {
    const items = inner.split(";").map((part) => {
      const m = /^\s*(S\d+)\s*(?:,\s*(?:pp?\.\s*)?(.*?))?\s*$/i.exec(part);
      const id = m && sourceId(m[1].toUpperCase());
      if (!m || !id) throw new CantWrite(`There is no source ${m?.[1] ?? part}.`);
      return { id, page: (m[2] ?? "").replace(/&\w+;/g, "").slice(0, 40) };
    });
    return ` <span data-cite="${JSON.stringify({ items, authorNamed: false, runs: [] }).replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"></span>`;
  });
  const div = document.createElement("div");
  div.innerHTML = html;
  return DOMParser.fromSchema(editor.schema).parse(div).content;
}

const plainOne = (c: Fragment) => c.childCount === 1 && c.firstChild!.type.name === "paragraph";

/** Font, size and colour of the words being replaced carry over to the new ones. */
function withLook(content: Fragment, look: Mark | undefined): Fragment {
  if (!look) return content;
  const out: PMNode[] = [];
  content.forEach((n) => out.push(n.isText && !n.marks.some((m) => m.type === look.type) ? n.mark(look.addToSet(n.marks)) : n));
  return Fragment.from(out);
}

function put(tr: Transaction, c: PageChange, content: Fragment, cursor: number): void {
  const doc = tr.doc;
  if (c.where === "end" || c.where === "cursor") {
    if (!content.childCount) throw new CantWrite("There is no text to write.");
    // The list of works stays last.
    const last = doc.lastChild;
    const end = last?.type.name === "worksCited" ? doc.content.size - last.nodeSize : doc.content.size;
    const $at = doc.resolve(c.where === "cursor" ? Math.min(cursor, doc.content.size) : Math.max(end - 1, 0));
    if (c.where === "cursor" && $at.parent.isTextblock && $at.parent.content.size && plainOne(content)) {
      tr.insert($at.pos, content.firstChild!.content);
      return;
    }
    const block = $at.depth ? $at.node(1) : null;
    if (block?.isTextblock && !block.content.size && (c.where === "cursor" || $at.after(1) === end)) tr.replaceWith($at.before(1), $at.after(1), content);
    else tr.insert(c.where === "cursor" && $at.depth ? $at.after(1) : end, content);
    return;
  }
  const { from, to } = findText(doc, c.find);
  const $from = doc.resolve(from);
  const $to = doc.resolve(to);
  if (c.where !== "replace") {
    if (!content.childCount) throw new CantWrite("There is no text to write.");
    tr.insert(c.where === "before" ? $from.before(1) : $to.after(1), content);
    return;
  }
  const whole = from === $from.start() && to === $to.end();
  if (!content.childCount) {
    if (!whole) {
      // One space goes with the words, so two aren't left behind.
      const before = $from.parentOffset > 0 && doc.textBetween(from - 1, from) === " ";
      tr.delete(before ? from - 1 : from, to);
    } else if ($from.depth === 1 && $to.depth === 1 && doc.childCount > $to.index(0) - $from.index(0) + 1) tr.delete($from.before(1), $to.after(1));
    else tr.deleteRange(from, to);
    return;
  }
  if ($from.sameParent($to) && plainOne(content)) {
    let look: Mark | undefined;
    doc.nodesBetween(from, to, (n) => void (look ??= n.isText ? n.marks.find((m) => m.type.name === "textStyle") : undefined));
    tr.replaceWith(from, to, withLook(content.firstChild!.content, look));
  } else if (whole && $from.depth === 1 && $to.depth === 1) tr.replaceWith($from.before(1), $to.after(1), content);
  else tr.replaceRange(from, to, Slice.maxOpen(content));
}

/** The paper without its list of works, which keeps itself up to date. */
const own = (doc: PMNode) => (doc.lastChild?.type.name === "worksCited" ? doc.cut(0, doc.content.size - doc.lastChild.nodeSize) : doc);

/** What changed between two states of the paper: one stretch of it, the list of works aside. */
export function stretch(a: PMNode, b: PMNode): { from: number; oldTo: number; newTo: number } | null {
  const before = own(a);
  const after = own(b);
  const from = before.content.findDiffStart(after.content);
  if (from == null) return null;
  const end = before.content.findDiffEnd(after.content)!;
  const overlap = Math.max(0, from - Math.min(end.a, end.b));
  return { from, oldTo: end.a + overlap, newTo: end.b + overlap };
}

/**
 * Remembers how to take the last change back. Later edits elsewhere are fine;
 * if the changed part itself has been edited since, it's left alone: false.
 */
function undoer(editor: Editor, before: PMNode): () => boolean {
  const after = editor.state.doc;
  const s = stretch(before, after);
  if (!s) return () => true;
  const old = before.slice(s.from, s.oldTo);
  const mine = after.slice(s.from, s.newTo);
  const since = new Mapping();
  const watch = ({ transaction }: { transaction: Transaction }) => transaction.docChanged && since.appendMapping(transaction.mapping);
  editor.on("transaction", watch);
  return () => {
    if (editor.isDestroyed) return false;
    const from = since.map(s.from, 1);
    const to = Math.max(from, since.map(s.newTo, -1));
    const { doc, tr } = editor.state;
    if (!doc.slice(from, to).eq(mine)) return false;
    editor.off("transaction", watch);
    tr.replace(from, to, old);
    // A list of works that came with the change goes with it, if nothing else is cited.
    const { cites, list } = citationsIn(tr.doc);
    if (list && !cites.length && !citationsIn(before).list) tr.delete(list.pos, list.pos + list.node.nodeSize);
    editor.view.dispatch(tr);
    return true;
  };
}

/** Shows where it wrote, for a few seconds. */
function point(editor: Editor, ranges: Range[]) {
  if (!ranges.length) return;
  spotlight(editor.view, ranges);
  try {
    const { node } = editor.view.domAtPos(ranges[0].from);
    (node instanceof Element ? node : node.parentElement)?.scrollIntoView({ block: "center", behavior: "smooth" });
  } catch {
    /* not drawn yet: it's marked anyway */
  }
  setTimeout(() => !editor.isDestroyed && spotlight(editor.view, []), 6000);
}

/** Makes every change, or none: throws CantWrite before the page is touched. */
export function writeInPage(editor: Editor, changes: PageChange[], sourceId: (label: string) => string | undefined): { undo: () => boolean } {
  const before = editor.state.doc;
  const tr = editor.state.tr;
  const ranges: Range[] = [];
  for (const c of changes) {
    const n = tr.steps.length;
    put(tr, c, contentOf(editor, c.text, sourceId), tr.mapping.map(editor.state.selection.head));
    // Where earlier changes are now, and where this one went.
    const step = tr.mapping.slice(n);
    ranges.forEach((r) => ((r.from = step.map(r.from)), (r.to = step.map(r.to))));
    const s = stretch(tr.docs[n] ?? before, tr.doc);
    if (s && s.newTo > s.from) ranges.push({ from: s.from, to: s.newTo });
  }
  const { cites, list } = citationsIn(tr.doc);
  if (cites.length && !list && !citationsIn(before).cites.length) tr.insert(tr.doc.content.size, editor.schema.nodes.worksCited.create());
  if (!tr.docChanged || tr.doc.eq(before)) throw new CantWrite("That's already how the page reads, so nothing changed.");
  editor.view.dispatch(tr);
  const undo = undoer(editor, before);
  point(editor, ranges);
  return { undo };
}

const SAME: Record<string, FormatCommand> = {
  superscript: "superscript", subscript: "subscript", "bullet-list": "bullet-list", "numbered-list": "ordered-list", checklist: "task-list", quote: "quote",
  "align-left": "align-left", "align-center": "align-center", "align-right": "align-right", "align-justify": "align-justify", indent: "indent", outdent: "outdent", "clear-formatting": "clear-format",
};

/** These switch off when they're already on. */
const ON: Record<string, string> = { superscript: "superscript", subscript: "subscript", "bullet-list": "bulletList", "numbered-list": "orderedList", checklist: "taskList", quote: "blockquote" };

export function formatPage(editor: Editor, f: FormatChange): { undo: () => boolean } {
  const before = editor.state.doc;
  const ranges: Range[] = [];
  if (f.where === "find") ranges.push(findText(before, f.find));
  else
    before.descendants((n, pos) => {
      if (!n.isTextblock) return true;
      if (n.content.size && (f.where === "all" || n.type.name === "heading")) ranges.push({ from: pos + 1, to: pos + 1 + n.content.size });
      return false;
    });
  if (!ranges.length) throw new CantWrite(f.where === "headings" ? "The draft has no headings yet." : "The draft is empty.");
  const list = f.where === "all" ? [{ from: ranges[0].from, to: ranges[ranges.length - 1].to }] : ranges;
  const { anchor, head } = editor.state.selection;
  const hex = (c: string) => (c === "none" ? null : hexOf(c));
  if (f.color && f.color !== "none" && !hex(f.color)) throw new CantWrite("The colour has to be a hex code.");
  if (f.highlight && f.highlight !== "none" && !hex(f.highlight)) throw new CantWrite("The highlight has to be a hex code.");
  for (const r of list) {
    // Nothing here changes where the later ranges are: only marks and block types.
    const c = editor.chain().setTextSelection(r);
    if (f.font) c.setFont(fontNameFrom(f.font) ?? f.font);
    if (f.size) c.setSize(f.size);
    if (f.color) hex(f.color) ? c.setTextColor(`#${hex(f.color)}`) : c.unsetTextColor();
    if (f.highlight) hex(f.highlight) ? c.setHighlight({ color: `#${hex(f.highlight)}` }) : c.unsetHighlight();
    for (const a of f.apply ?? []) {
      const h = /^heading-([123])$/.exec(a);
      if (h) c.setNode("heading", { level: Number(h[1]) });
      else if (a === "normal-text") c.setNode("paragraph");
      else if (/^(not-)?(bold|italic|underline|strike)$/.test(a)) a.startsWith("not-") ? c.unsetMark(a.slice(4)) : c.setMark(a);
    }
    c.run();
    for (const a of f.apply ?? []) if (SAME[a] && !(ON[a] && editor.isActive(ON[a]))) runFormat(editor, SAME[a], { quiet: true });
  }
  const max = editor.state.doc.content.size;
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.between(editor.state.doc.resolve(Math.min(anchor, max)), editor.state.doc.resolve(Math.min(head, max)))));
  if (editor.state.doc.eq(before)) throw new CantWrite("It already looks like that, so nothing changed.");
  const undo = undoer(editor, before);
  if (f.where !== "all") point(editor, ranges.slice(0, 40));
  return { undo };
}

