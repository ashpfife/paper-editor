// Find and replace in the draft. Matches are highlighted with decorations (the
// document itself is never changed by searching); the find bar drives it.

import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

export type Match = { from: number; to: number };
export type FindState = { query: string; caseSensitive: boolean; matches: Match[]; current: number };

export const findKey = new PluginKey<FindState>("find");
const EMPTY: FindState = { query: "", caseSensitive: false, matches: [], current: -1 };
const MAX_MATCHES = 5000;

/** Every place `query` occurs in the document, in order. Matches don't cross paragraphs. */
export function findMatches(doc: PMNode, query: string, caseSensitive: boolean): Match[] {
  if (!query) return [];
  const needle = caseSensitive ? query : query.toLowerCase();
  const out: Match[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // One character per position: leaf nodes (line breaks) become one character.
    const raw = node.textBetween(0, node.content.size, undefined, "\ufffc");
    const text = caseSensitive ? raw : raw.toLowerCase();
    let i = text.indexOf(needle);
    while (i !== -1 && out.length < MAX_MATCHES) {
      out.push({ from: pos + 1 + i, to: pos + 1 + i + needle.length });
      i = text.indexOf(needle, i + Math.max(1, needle.length));
    }
    return false;
  });
  return out;
}

/** The match at or after `pos` (wrapping to the first). */
function nearest(matches: Match[], pos: number): number {
  if (!matches.length) return -1;
  const i = matches.findIndex((m) => m.from >= pos);
  return i === -1 ? 0 : i;
}

type Meta = { query?: string; caseSensitive?: boolean; current?: number };

/** The find plugin: holds the query and its matches, and highlights them. */
export function findPlugin() {
  return new Plugin<FindState>({
    key: findKey,
    state: {
      init: () => EMPTY,
      apply(tr, prev, _old, state) {
        const meta = tr.getMeta(findKey) as Meta | undefined;
        if (!meta && !tr.docChanged) return prev;
        const query = meta?.query ?? prev.query;
        const caseSensitive = meta?.caseSensitive ?? prev.caseSensitive;
        if (!query) return EMPTY;
        const matches = findMatches(state.doc, query, caseSensitive);
        let current: number;
        if (meta?.current !== undefined) current = matches.length ? (meta.current + matches.length) % matches.length : -1;
        else if (meta?.query !== undefined || meta?.caseSensitive !== undefined) current = nearest(matches, state.selection.from);
        else current = matches.length ? Math.min(Math.max(prev.current, 0), matches.length - 1) : -1;
        return { query, caseSensitive, matches, current };
      },
    },
    props: {
      decorations(state) {
        const f = findKey.getState(state);
        if (!f || !f.matches.length) return null;
        return DecorationSet.create(
          state.doc,
          f.matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === f.current ? "find-match find-current" : "find-match" })),
        );
      },
    },
  });
}

export function findExtension() {
  return Extension.create({
    name: "find",
    addProseMirrorPlugins: () => [findPlugin()],
  });
}

/** What these functions need from the editor view (a test can pass a stand-in). */
type ViewLike = Pick<EditorView, "state" | "dispatch">;

export function getFind(state: EditorState): FindState {
  return findKey.getState(state) ?? EMPTY;
}

/** Selects the current match and scrolls to it, without taking focus from the find bar. */
function reveal(view: ViewLike, tr: Transaction) {
  const f = findKey.getState(view.state.apply(tr));
  const m = f && f.current >= 0 ? f.matches[f.current] : null;
  if (m) tr.setSelection(TextSelection.create(tr.doc, m.from, m.to)).scrollIntoView();
  view.dispatch(tr);
}

export function setQuery(view: ViewLike, query: string, caseSensitive: boolean) {
  reveal(view, view.state.tr.setMeta(findKey, { query, caseSensitive }).setMeta("addToHistory", false));
}

export function step(view: ViewLike, dir: 1 | -1) {
  const f = getFind(view.state);
  if (!f.matches.length) return;
  reveal(view, view.state.tr.setMeta(findKey, { current: f.current + dir }).setMeta("addToHistory", false));
}

export function replaceCurrent(view: ViewLike, replacement: string) {
  const f = getFind(view.state);
  const m = f.matches[f.current];
  if (!m) return;
  const tr = view.state.tr.insertText(replacement, m.from, m.to);
  // Stay on the same index: the next match has moved into it.
  tr.setMeta(findKey, { current: f.current });
  reveal(view, tr);
}

/** Replaces every match in one undo step; returns how many. */
export function replaceAll(view: ViewLike, replacement: string): number {
  const f = getFind(view.state);
  if (!f.matches.length) return 0;
  const tr = view.state.tr;
  for (const m of [...f.matches].reverse()) tr.insertText(replacement, m.from, m.to);
  view.dispatch(tr);
  return f.matches.length;
}

export function clearFind(view: ViewLike) {
  if (getFind(view.state).query) view.dispatch(view.state.tr.setMeta(findKey, { query: "" }).setMeta("addToHistory", false));
}
