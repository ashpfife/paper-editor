// Citations in the draft: a citation is one unit in the text ("(Chen 12)"),
// tied to its sources, and the list of works at the end is built from the
// citations. Both keep the words they show in the document itself, so counting,
// copying and exporting need nothing else; the plugin here redraws them when
// the style, a source's details or the set of cited works changes.

import { Node, mergeAttributes, type Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { NodeSelection, Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { inText, plain, styleOf, worksList, type CiteItem, type CiteRun, type CiteStyle, type Work, type WorkEntry } from "../../shared/cite";

export type CiteContext = { style: CiteStyle; works: Work[] };
export type CitationAttrs = { items: CiteItem[]; authorNamed: boolean; runs: CiteRun[] };

export const citeKey = new PluginKey("citations");

// ---------------------------------------------------------------- reading attributes safely (paste, old files)

const asItems = (v: unknown): CiteItem[] =>
  (Array.isArray(v) ? v : []).flatMap((x) => {
    const o = x as Partial<CiteItem> | null;
    return o && typeof o.id === "string" ? [{ id: o.id, page: typeof o.page === "string" ? o.page : "" }] : [];
  });
const asRuns = (v: unknown): CiteRun[] =>
  (Array.isArray(v) ? v : []).flatMap((x) => {
    const o = x as Partial<CiteRun> | null;
    return o && typeof o.text === "string" ? [o.italic ? { text: o.text, italic: true } : { text: o.text }] : [];
  });
const asEntries = (v: unknown): WorkEntry[] =>
  (Array.isArray(v) ? v : []).flatMap((x) => {
    const o = x as Partial<WorkEntry> | null;
    return o && typeof o.id === "string" ? [{ id: o.id, runs: asRuns(o.runs) }] : [];
  });
const readJson = (s: string | null): Record<string, unknown> => {
  try {
    const v: unknown = JSON.parse(s ?? "");
    return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
};

const runsHtml = (runs: CiteRun[]) => runs.map((r) => [r.italic ? "em" : "span", {}, r.text] as const);

// ---------------------------------------------------------------- the nodes

export const Citation = Node.create({
  name: "citation",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return { items: { default: [], rendered: false }, authorNamed: { default: false, rendered: false }, runs: { default: [], rendered: false } };
  },
  extendNodeSchema(extension) {
    return extension.name === "citation" ? { leafText: (n: PMNode) => plain(asRuns(n.attrs.runs)) } : {};
  },
  parseHTML: () => [
    {
      tag: "span[data-cite]",
      getAttrs: (el) => {
        const o = readJson((el as HTMLElement).getAttribute("data-cite"));
        const items = asItems(o.items);
        return items.length ? { items, authorNamed: o.authorNamed === true, runs: asRuns(o.runs) } : false;
      },
    },
  ],
  renderHTML({ node, HTMLAttributes }) {
    const a = node.attrs as CitationAttrs;
    return ["span", mergeAttributes(HTMLAttributes, { class: "cite", "data-cite": JSON.stringify({ items: a.items, authorNamed: a.authorNamed, runs: a.runs }) }), ...runsHtml(asRuns(a.runs))];
  },
  renderText: ({ node }) => plain(asRuns(node.attrs.runs)),
});

export const WorksCited = Node.create({
  name: "worksCited",
  group: "block",
  atom: true,
  selectable: true,
  addAttributes() {
    return { title: { default: "Works Cited", rendered: false }, entries: { default: [], rendered: false } };
  },
  parseHTML: () => [
    {
      tag: "div[data-works-cited]",
      getAttrs: (el) => {
        const o = readJson((el as HTMLElement).getAttribute("data-works-cited"));
        return { title: typeof o.title === "string" ? o.title : "Works Cited", entries: asEntries(o.entries) };
      },
    },
  ],
  renderHTML({ node, HTMLAttributes }) {
    const entries = asEntries(node.attrs.entries);
    return [
      "div",
      mergeAttributes(HTMLAttributes, { class: "works", "data-works-cited": JSON.stringify({ title: node.attrs.title, entries }) }),
      ["p", { class: "works-title" }, String(node.attrs.title)],
      ...(entries.length
        ? entries.map((e) => ["p", { class: "works-entry", "data-work": e.id }, ...runsHtml(e.runs)] as const)
        : [["p", { class: "works-empty" }, "The works you cite are listed here."] as const]),
    ];
  },
});

// ---------------------------------------------------------------- reading the draft

export type FoundCitation = { pos: number; node: PMNode };

export function citationsIn(doc: PMNode): { cites: FoundCitation[]; list: FoundCitation | null } {
  const cites: FoundCitation[] = [];
  let list: FoundCitation | null = null;
  doc.descendants((node, pos) => {
    if (node.type.name === "citation") cites.push({ node, pos });
    else if (node.type.name === "worksCited") list ??= { node, pos };
    return !node.isLeaf;
  });
  return { cites, list };
}

/** Every work the draft cites, once each, in the order they appear. */
export function citedIds(doc: PMNode): string[] {
  return [...new Set(citationsIn(doc).cites.flatMap((c) => asItems(c.node.attrs.items).map((i) => i.id)))];
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * Brings every citation and the list up to date, or null when they already
 * are. A citation whose source was removed keeps the words it had.
 */
export function syncCitations(state: EditorState, ctx: CiteContext): Transaction | null {
  const { cites, list } = citationsIn(state.doc);
  if (!cites.length && !list) return null;
  const ids = new Set(cites.flatMap((c) => asItems(c.node.attrs.items).map((i) => i.id)));
  const cited = ctx.works.filter((w) => ids.has(w.id));
  const known = new Set(cited.map((w) => w.id));
  const tr = state.tr;
  for (const { node, pos } of cites) {
    const items = asItems(node.attrs.items);
    if (!items.every((i) => known.has(i.id))) continue;
    const runs = inText(items, cited, ctx.style, node.attrs.authorNamed === true);
    if (!same(runs, node.attrs.runs)) tr.setNodeAttribute(pos, "runs", runs);
  }
  if (list) {
    const entries = worksList(cited, ctx.style);
    for (const e of asEntries(list.node.attrs.entries)) {
      if (!ids.has(e.id) || known.has(e.id)) continue;
      const at = entries.findIndex((x) => plain(x.runs).localeCompare(plain(e.runs)) > 0);
      entries.splice(at < 0 ? entries.length : at, 0, e);
    }
    const title = styleOf(ctx.style).list;
    if (!same(entries, list.node.attrs.entries)) tr.setNodeAttribute(list.pos, "entries", entries);
    if (title !== list.node.attrs.title) tr.setNodeAttribute(list.pos, "title", title);
  }
  return tr.docChanged ? tr : null;
}

/** The style or a source changed: redraw. Not something to undo. */
export function refreshCitations(view: EditorView) {
  view.dispatch(view.state.tr.setMeta(citeKey, true).setMeta("addToHistory", false));
}

export function citationExtensions(getContext: () => CiteContext) {
  return [
    Citation.extend({
      addProseMirrorPlugins() {
        return [
          new Plugin({
            key: citeKey,
            appendTransaction: (trs, _old, state) =>
              trs.some((t) => t.docChanged || t.getMeta(citeKey)) ? syncCitations(state, getContext()) : null,
          }),
        ];
      },
    }),
    WorksCited,
  ];
}

// ---------------------------------------------------------------- putting them in

/** Where a citation goes: at the cursor, but before the period the sentence just ended with. */
export function citeSpot(state: EditorState, afterPeriod = false): number {
  const { $to, to } = state.selection;
  if (afterPeriod || !$to.parent.isTextblock) return to;
  const before = $to.parent.textBetween(0, $to.parentOffset, undefined, "\ufffc");
  const m = /\.(\s*)$/.exec(before);
  // "et al." and initials aren't the end of a sentence.
  if (!m || /(?:\b\p{Lu}|\bal|\bvs|\betc|\bDr|\bMr|\bMs|\bMrs)\.\s*$/u.test(before)) return to;
  return to - m[0].length;
}

/**
 * Puts a citation in the draft, with the quote it's for if there is one. The
 * first citation brings the list of works with it. Returns true if it did.
 */
export function insertCitation(view: EditorView, items: CiteItem[], opts: { authorNamed?: boolean; quote?: string } = {}): boolean {
  const { state } = view;
  const { citation, worksCited } = state.schema.nodes;
  const had = citationsIn(state.doc);
  const at = opts.quote ? state.selection.from : citeSpot(state);
  const tr = state.tr;
  if (opts.quote && !state.selection.empty) tr.deleteSelection();
  let pos = opts.quote ? tr.selection.from : at;
  const $pos = tr.doc.resolve(pos);
  if (!$pos.parent.isTextblock) return false;
  const before = $pos.parent.textBetween(0, $pos.parentOffset, undefined, "\ufffc");
  const space = before && !/[\s(\[“‘—–]$/.test(before) ? " " : "";
  // The sentence's period goes after the citation, not in the quote.
  const quote = opts.quote?.trim().replace(/(?<!\.)\.$/, "");
  const stop = opts.quote && /[.?!]$/.test(opts.quote.trim()) && !/^\s*[.,;:?!)]/.test($pos.parent.textBetween($pos.parentOffset, $pos.parent.content.size, undefined, "\ufffc"));
  const lead = space + (quote ? `“${quote}” ` : "");
  if (lead) {
    tr.insertText(lead, pos);
    pos += lead.length;
  }
  tr.insert(pos, citation.create({ items, authorNamed: !!opts.authorNamed, runs: [] }));
  if (stop) tr.insertText(".", pos + 1);
  // After the citation, and after the period it was tucked in front of.
  const end = Math.max(pos + (stop ? 2 : 1), tr.mapping.map(state.selection.to));
  tr.setSelection(TextSelection.create(tr.doc, Math.min(end, tr.doc.content.size)));
  const addList = !had.cites.length && !had.list;
  if (addList) tr.insert(endOfText(tr.doc), worksCited.create());
  view.dispatch(tr.scrollIntoView());
  view.focus();
  return addList;
}

/** The end of the paper, before any empty lines there. */
function endOfText(doc: PMNode): number {
  let pos = doc.content.size;
  for (let i = doc.childCount - 1; i > 0; i--) {
    const n = doc.child(i);
    if (n.type.name !== "paragraph" || n.content.size) break;
    pos -= n.nodeSize;
  }
  return pos;
}

/** Shows the list of works, adding it at the end if the paper has none. */
export function goToWorksCited(view: EditorView): "added" | "shown" {
  const { list } = citationsIn(view.state.doc);
  const pos = list?.pos ?? endOfText(view.state.doc);
  const tr = view.state.tr;
  if (!list) tr.insert(pos, view.state.schema.nodes.worksCited.create());
  view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)).scrollIntoView());
  view.focus();
  return list ? "shown" : "added";
}

/** The citation that's selected, if one is. */
export function selectedCitation(editor: Editor): { pos: number; attrs: CitationAttrs } | null {
  const s = editor.state.selection;
  if (!(s instanceof NodeSelection) || s.node.type.name !== "citation") return null;
  return { pos: s.from, attrs: s.node.attrs as CitationAttrs };
}

export function updateCitation(view: EditorView, pos: number, patch: Partial<Pick<CitationAttrs, "items" | "authorNamed">>) {
  const node = view.state.doc.nodeAt(pos);
  if (node?.type.name !== "citation") return;
  const tr = view.state.tr;
  for (const [k, v] of Object.entries(patch)) tr.setNodeAttribute(pos, k, v);
  view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
}

export function removeCitation(view: EditorView, pos: number) {
  const node = view.state.doc.nodeAt(pos);
  if (node?.type.name !== "citation") return;
  // The space before it goes too.
  const $pos = view.state.doc.resolve(pos);
  const from = $pos.nodeBefore?.isText && $pos.nodeBefore.text!.endsWith(" ") ? pos - 1 : pos;
  view.dispatch(view.state.tr.delete(from, pos + 1));
  view.focus();
}

/** For pasting into Word or Google Docs: plain text with italics, and the list with hanging indents. */
export function citationsForPaste(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const unwrap = (el: Element) => el.replaceWith(...el.childNodes);
  doc.body.querySelectorAll("[data-cite]").forEach((el) => {
    el.querySelectorAll("span").forEach(unwrap);
    unwrap(el);
  });
  doc.body.querySelectorAll("[data-works-cited]").forEach((el) => {
    el.querySelectorAll("span").forEach(unwrap);
    el.querySelectorAll<HTMLElement>("p").forEach((p) => {
      if (p.className === "works-title") p.style.textAlign = "center";
      else {
        p.style.marginLeft = "0.5in";
        p.style.textIndent = "-0.5in";
      }
      p.removeAttribute("class");
      p.removeAttribute("data-work");
    });
    unwrap(el);
  });
  return doc.body.innerHTML;
}
