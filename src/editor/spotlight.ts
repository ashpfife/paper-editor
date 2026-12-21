// A soft mark over part of the draft that isn't a selection: the sentence being
// read aloud, or the places a Revise note is about.

import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { CITE, type ReviseBlock } from "../lib/revise";

type Range = { from: number; to: number };
const key = new PluginKey<DecorationSet>("spotlight");

export function spotlight(view: EditorView, ranges: Range[], kind: "reading" | "note" = "note") {
  if (view.isDestroyed) return;
  const max = view.state.doc.content.size;
  const decos = ranges.filter((r) => r.to <= max && r.from < r.to).map((r) => Decoration.inline(r.from, r.to, { class: `spot spot-${kind}` }));
  view.dispatch(view.state.tr.setMeta(key, DecorationSet.create(view.state.doc, decos)).setMeta("addToHistory", false));
}

export function spotlightExtension() {
  return Extension.create({
    name: "spotlight",
    addProseMirrorPlugins: () => [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, old) => (tr.getMeta(key) as DecorationSet | undefined) ?? (tr.docChanged ? old.map(tr.mapping, tr.doc) : old),
        },
        props: { decorations: (s) => key.getState(s) },
      }),
    ],
  });
}

/** The draft's paragraphs and headings as the Revise checks read them. Block quotes and tables aren't the writer's sentences. */
export function reviseBlocks(doc: PMNode, opts: { quotes?: boolean } = {}): ReviseBlock[] {
  const out: ReviseBlock[] = [];
  doc.descendants((node, pos) => {
    if (!opts.quotes && (node.type.name === "blockquote" || node.type.name === "table")) return false;
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, undefined, (n) => (n.type.name === "citation" ? CITE : n.type.name === "hardBreak" ? "\n" : " "));
    if (text.trim()) out.push({ from: pos + 1, text, ...(node.type.name === "heading" ? { heading: true } : {}) });
    return false;
  });
  return out;
}
