// Spelling and grammar underlines in the draft. Each paragraph is checked on
// its own (results are kept, so only what changes is checked again); the
// underlines follow the text as you type, and the word you're in the middle
// of typing isn't marked until you move on. Click or right-click an underline
// for the suggestions.

import { Extension } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { checker } from "../lib/checker";
import type { Dialect, Fix, RawIssue } from "../lib/checkTypes";

export type IssueType = "spelling" | "grammar";

export type Issue = {
  from: number;
  to: number;
  type: IssueType;
  /** "Spelling", "Agreement", "Repetition"… */
  title: string;
  message: string;
  /** The text that's marked. */
  problem: string;
  fixes: Fix[];
  /** Same problem, same message: what Ignore remembers. */
  key: string;
};

const SPELLING = new Set(["Spelling", "Typo"]);
/** Matters of taste rather than mistakes: left out, as most word processors do. */
const SKIP = new Set(["Readability", "Style", "Enhancement"]);
const IGNORED_KEY = "inkling.ignored";

function loadIgnored(): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(IGNORED_KEY) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}
const ignored = loadIgnored();

/** A paragraph's text with one character per position (a line break is "\n", a picture " "). */
export function blockText(node: PMNode): string {
  return node.textBetween(0, node.content.size, undefined, (leaf) => (leaf.type.name === "hardBreak" ? "\n" : " "));
}

/**
 * The problems in `doc`, from each paragraph's checked results. `hold`: the
 * cursor; a misspelling that ends there is the word being typed, so it waits.
 */
export function issuesFor(
  doc: PMNode,
  resultsFor: (text: string) => RawIssue[] | null,
  opts: { ignored?: Set<string>; hold?: number } = {},
): { issues: Issue[]; held: boolean } {
  const issues: Issue[] = [];
  let held = false;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = blockText(node);
    const raw = resultsFor(text);
    if (!raw) return false;
    for (const r of raw) {
      if (SKIP.has(r.kind) || r.end <= r.start || r.end > text.length) continue;
      const problem = text.slice(r.start, r.end);
      const key = `${problem}\u0000${r.message}`;
      if (opts.ignored?.has(key)) continue;
      const from = pos + 1 + r.start;
      const to = pos + 1 + r.end;
      const type: IssueType = SPELLING.has(r.kind) ? "spelling" : "grammar";
      if (type === "spelling" && opts.hold === to) {
        held = true;
        continue;
      }
      issues.push({ from, to, type, title: type === "spelling" ? "Spelling" : r.title || "Grammar", message: r.message, problem, fixes: r.fixes, key });
    }
    return false;
  });
  return { issues, held };
}

type CheckState = { decos: DecorationSet; enabled: boolean; version: number };
type CheckMeta = { decos?: DecorationSet; enabled?: boolean; recheck?: true };

export const checkKey = new PluginKey<CheckState>("check");

/** The problems the page shows now, in order. */
export function issuesOf(state: EditorState): Issue[] {
  const st = checkKey.getState(state);
  if (!st) return [];
  return st.decos
    .find()
    .map((d) => ({ ...(d.spec.issue as Issue), from: d.from, to: d.to }))
    .sort((a, b) => a.from - b.from);
}

export function issueAt(state: EditorState, pos: number): Issue | null {
  return issuesOf(state).find((i) => pos >= i.from && pos <= i.to) ?? null;
}

/** The next problem after `pos` (round to the first). */
export function nextIssue(state: EditorState, pos: number): Issue | null {
  const all = issuesOf(state);
  return all.find((i) => i.from > pos) ?? all[0] ?? null;
}

export function setCheckEnabled(view: EditorView, enabled: boolean) {
  view.dispatch(view.state.tr.setMeta(checkKey, { enabled } satisfies CheckMeta).setMeta("addToHistory", false));
}

/** Check everything again (after the dictionary, the dialect or the ignore list changed). */
export function recheck(view: EditorView) {
  view.dispatch(view.state.tr.setMeta(checkKey, { recheck: true } satisfies CheckMeta).setMeta("addToHistory", false));
}

export function applyFix(view: EditorView, issue: Issue, fix: Fix) {
  const { tr } = view.state;
  if (fix.kind === "remove") tr.delete(issue.from, issue.to);
  else if (fix.kind === "insert") tr.insertText(fix.text, issue.to);
  else tr.insertText(fix.text, issue.from, issue.to);
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

export function ignoreIssue(view: EditorView, issue: Issue) {
  ignored.add(issue.key);
  localStorage.setItem(IGNORED_KEY, JSON.stringify([...ignored].slice(-1000)));
  recheck(view);
}

export function checkExtension(opts: {
  enabled: () => boolean;
  dialect: () => Dialect;
  onOpen: (issue: Issue, how: "click" | "menu") => void;
  onIssues: (issues: Issue[]) => void;
}) {
  return Extension.create({
    name: "check",
    addProseMirrorPlugins() {
      return [
        new Plugin<CheckState>({
          key: checkKey,
          state: {
            init: () => ({ decos: DecorationSet.empty, enabled: opts.enabled(), version: 0 }),
            apply(tr, prev) {
              const meta = tr.getMeta(checkKey) as CheckMeta | undefined;
              if (meta?.enabled !== undefined)
                return { decos: meta.enabled ? prev.decos : DecorationSet.empty, enabled: meta.enabled, version: prev.version + 1 };
              if (meta?.recheck) return { ...prev, version: prev.version + 1 };
              if (meta?.decos) return { ...prev, decos: meta.decos };
              if (!tr.docChanged) return prev;
              // Follow the text, and drop underlines on anything that was just edited.
              let decos = prev.decos.map(tr.mapping, tr.doc);
              const touched: Decoration[] = [];
              tr.mapping.maps.forEach((map, i) => {
                const rest = tr.mapping.slice(i + 1);
                map.forEach((_os, _oe, ns, ne) => {
                  touched.push(...decos.find(Math.max(0, rest.map(ns, -1) - 1), rest.map(ne, 1) + 1));
                });
              });
              if (touched.length) decos = decos.remove(touched);
              return { ...prev, decos };
            },
          },
          props: {
            decorations: (state) => checkKey.getState(state)?.decos,
            handleClick: (view, pos, event) => {
              if (!(event.target as HTMLElement | null)?.closest?.(".lint")) return false;
              const i = issueAt(view.state, pos);
              if (i) opts.onOpen(i, "click");
              return false;
            },
            handleDOMEvents: {
              contextmenu: (view, event) => {
                if (!(event.target as HTMLElement | null)?.closest?.(".lint")) return false;
                const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
                const i = at && issueAt(view.state, at.pos);
                if (!i) return false;
                event.preventDefault();
                view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at.pos)));
                opts.onOpen(i, "menu");
                return true;
              },
            },
          },
          view(view) {
            let timer: ReturnType<typeof setTimeout> | undefined;
            let running = false;
            let again = false;
            let held = false;
            let alive = true;

            const schedule = (ms: number) => {
              clearTimeout(timer);
              timer = setTimeout(() => void run(), ms);
            };
            const show = () => {
              const { state } = view;
              const sel = state.selection;
              const r = issuesFor(state.doc, (t) => checker.peek(t), { ignored, hold: sel.empty ? sel.head : undefined });
              held = r.held;
              const decos = DecorationSet.create(
                state.doc,
                r.issues.map((i) => Decoration.inline(i.from, i.to, { class: `lint lint-${i.type}` }, { issue: i })),
              );
              view.dispatch(state.tr.setMeta(checkKey, { decos } satisfies CheckMeta).setMeta("addToHistory", false));
            };
            const run = async () => {
              if (!alive || !checkKey.getState(view.state)?.enabled) return;
              if (running) {
                again = true;
                return;
              }
              running = true;
              try {
                if (!(await checker.start(opts.dialect()))) return;
                const doc = view.state.doc;
                const texts: string[] = [];
                doc.descendants((n) => {
                  if (!n.isTextblock) return true;
                  texts.push(blockText(n));
                  return false;
                });
                for (const t of texts) {
                  if (checker.peek(t) !== null) continue;
                  await checker.lint(t);
                  if (!alive || view.state.doc !== doc) break;
                }
                if (alive && checkKey.getState(view.state)?.enabled) show();
              } finally {
                running = false;
              }
              if (again) {
                again = false;
                schedule(0);
              }
            };

            if (checkKey.getState(view.state)?.enabled) schedule(200);
            return {
              update(v, prev) {
                const st = checkKey.getState(v.state)!;
                const was = checkKey.getState(prev)!;
                if (st.enabled && (!was.enabled || st.version !== was.version)) schedule(0);
                else if (st.enabled && v.state.doc !== prev.doc) schedule(450);
                else if (st.enabled && held && !v.state.selection.eq(prev.selection)) schedule(120);
                if (st.decos !== was.decos) opts.onIssues(issuesOf(v.state));
              },
              destroy() {
                alive = false;
                clearTimeout(timer);
              },
            };
          },
        }),
      ];
    },
  });
}
