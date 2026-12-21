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
import type { ProofreadIssue } from "../../shared/api";
import { proofreader, type AiCheck, type ProofScope } from "../lib/proofreader";
import { bare, knownIn } from "./known";

/** `ai`: found by the AI proofreader. `fixed`: fixed by it already; the "fix" puts the old words back. */
export type IssueType = "spelling" | "grammar" | "ai" | "fixed";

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
  /** AI: plainly a mistake, with one fix. */
  sure?: boolean;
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

const inText = (ctx: PMNode | null) => !ctx || (ctx.type.name !== "blockquote" && ctx.type.name !== "table");
/** A fix never spans a citation, a picture or a line break: it would take them out. */
const UNSAFE = /[†\n]/;
/** What the AI proofreader reads of a paragraph (a citation or picture is †), or null if it isn't the writer's prose. */
export function proofText(node: PMNode): string | null {
  if (node.type.name !== "paragraph") return null;
  const text = node.textBetween(0, node.content.size, undefined, (leaf) => (leaf.type.name === "hardBreak" ? "\n" : "†"));
  return (text.match(/\p{L}+/gu)?.length ?? 0) >= 3 ? text : null;
}
/** Each paragraph of the writer's own, with where its text starts. Quotations and tables are left out. */
function eachProse(doc: PMNode, fn: (text: string, start: number, node: PMNode) => void) {
  doc.descendants((node, pos) => {
    if (!inText(node)) return false;
    if (!node.isTextblock) return true;
    const text = proofText(node);
    if (text) fn(text, pos + 1, node);
    return false;
  });
}

const aiKey = (problem: string, fix: string) => `${problem}\u0000ai:${fix}`;
function aiIssue(text: string, start: number, i: ProofreadIssue): Issue {
  const problem = text.slice(i.start, i.end);
  return {
    from: start + i.start,
    to: start + i.end,
    type: "ai",
    title: "Proofreading",
    message: i.why,
    problem,
    fixes: [i.fix.trim() ? { kind: "replace", text: i.fix } : { kind: "remove", text: "" }],
    key: aiKey(problem, i.fix),
    sure: i.sure,
  };
}

/**
 * The problems in `doc`, from each paragraph's checked results. `hold`: the
 * cursor; a misspelling that ends there is the word being typed, so it waits.
 */
export function issuesFor(
  doc: PMNode,
  resultsFor: (text: string) => RawIssue[] | null,
  opts: {
    ignored?: Set<string>;
    hold?: number;
    /** Words that are right though no dictionary has them. */
    known?: (word: string, from: number, to: number) => boolean;
    /** What the AI proofreader found in a paragraph. */
    ai?: (text: string) => ProofreadIssue[] | null;
  } = {},
): { issues: Issue[]; held: boolean } {
  const issues: Issue[] = [];
  let held = false;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = blockText(node);
    const raw = resultsFor(text) ?? [];
    // A citation is one blank here, so the spacing around it isn't a mistake.
    const cites: number[] = [];
    node.forEach((child, offset) => {
      if (child.type.name === "citation") cites.push(offset);
    });
    for (const r of raw) {
      if (SKIP.has(r.kind) || r.end <= r.start || r.end > text.length) continue;
      const problem = text.slice(r.start, r.end);
      const key = `${problem}\u0000${r.message}`;
      if (opts.ignored?.has(key)) continue;
      const from = pos + 1 + r.start;
      const to = pos + 1 + r.end;
      const type: IssueType = SPELLING.has(r.kind) ? "spelling" : "grammar";
      if (type === "grammar" && cites.some((c) => r.start <= c + 1 && r.end >= c)) continue;
      if (type === "spelling" && opts.known?.(problem, from, to)) continue;
      if (type === "spelling" && opts.hold === to) {
        held = true;
        continue;
      }
      issues.push({ from, to, type, title: type === "spelling" ? "Spelling" : r.title || "Grammar", message: r.message, problem, fixes: r.fixes, key });
    }
    return false;
  });
  if (opts.ai) {
    const local = [...issues];
    eachProse(doc, (text, start) => {
      for (const i of opts.ai!(text) ?? []) {
        const issue = aiIssue(text, start, i);
        if (opts.ignored?.has(issue.key) || UNSAFE.test(issue.problem)) continue;
        // The computer's own check has it too: its card stays, unless the AI has the one clear answer to a grammar slip.
        const both = local.filter((l) => l.from < issue.to && l.to > issue.from);
        if (both.some((l) => l.type === "spelling" || !issue.sure)) continue;
        both.forEach((l) => issues.splice(issues.indexOf(l), 1));
        local.splice(0, local.length, ...local.filter((l) => !both.includes(l)));
        issues.push(issue);
      }
    });
    issues.sort((a, b) => a.from - b.from);
  }
  return { issues, held };
}

type CheckState = { decos: DecorationSet; fixed: DecorationSet; enabled: boolean; version: number };
type CheckMeta = { decos?: DecorationSet; enabled?: boolean; recheck?: true; fixed?: Issue[]; settle?: string[] };
const fixedDeco = (i: Issue) => Decoration.inline(i.from, i.to, { class: "lint lint-fixed" }, { issue: i });
const issueOf = (d: Decoration): Issue => ({ ...(d.spec.issue as Issue), from: d.from, to: d.to });

/** Misspellings the AI could look up: each word once, with a little of what's around it. `skip`: leave this one. */
export function unknownWords(doc: PMNode, issues: Issue[], skip: (word: string, i: Issue) => boolean): { word: string; near: string }[] {
  const out = new Map<string, string>();
  for (const i of issues) {
    if (i.type !== "spelling") continue;
    const word = bare(i.problem.trim());
    if (word.length < 2 || word.length > 60 || !/^\p{L}[\p{L}\p{M}'’-]*$/u.test(word) || out.has(word) || skip(word, i)) continue;
    const $at = doc.resolve(i.from);
    const text = blockText($at.parent);
    out.set(word, text.slice(Math.max(0, $at.parentOffset - 60), $at.parentOffset + i.problem.length + 60).replace(/\s+/g, " ").trim());
  }
  return [...out].map(([word, near]) => ({ word, near }));
}

/** How long the writer rests before the paragraph they're in is read. */
const PAUSE_MS = 4000;

export const checkKey = new PluginKey<CheckState>("check");

/** The problems the page shows now, in order. */
export function issuesOf(state: EditorState): Issue[] {
  const st = checkKey.getState(state);
  if (!st) return [];
  return st.decos
    .find()
    .map(issueOf)
    .sort((a, b) => a.from - b.from);
}

export function issueAt(state: EditorState, pos: number): Issue | null {
  const fixed = checkKey.getState(state)?.fixed.find(pos, pos).map(issueOf) ?? [];
  return [...issuesOf(state), ...fixed].find((i) => pos >= i.from && pos <= i.to) ?? null;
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

/** Every fix the AI proofreader is sure of, at once. Returns how many. */
export function fixClear(view: EditorView, issues = issuesOf(view.state).filter((i) => i.type === "ai" && i.sure)): number {
  const { tr } = view.state;
  const fixed: Issue[] = [];
  for (const i of issues) {
    const text = i.fixes[0].text;
    const from = tr.mapping.map(i.from, 1);
    if (text) tr.insertText(text, from, tr.mapping.map(i.to, -1));
    else tr.delete(from, tr.mapping.map(i.to, -1));
    // What was there is one click away. The key is the original's, so putting it back is remembered.
    if (text) fixed.push({ ...i, type: "fixed", title: "Fixed for you", problem: text, fixes: [{ kind: "replace", text: i.problem }], from, to: from + text.length });
  }
  if (!issues.length) return 0;
  // Later edits moved the earlier ones' places only if they came before them, and they're in order.
  view.dispatch(tr.setMeta(checkKey, { fixed } satisfies CheckMeta));
  return issues.length;
}

/** The words as they were, for fixes the writer didn't want; they aren't raised again. */
export function putBack(view: EditorView, keys: string[]) {
  const st = checkKey.getState(view.state);
  const { tr } = view.state;
  const all = (st?.fixed.find() ?? []).map(issueOf).filter((i) => keys.includes(i.key)).sort((a, b) => b.from - a.from);
  for (const i of all) tr.insertText(i.fixes[0].text, i.from, i.to);
  keys.forEach((k) => ignored.add(k));
  localStorage.setItem(IGNORED_KEY, JSON.stringify([...ignored].slice(-1000)));
  view.dispatch(tr.setMeta(checkKey, { settle: keys } satisfies CheckMeta));
}

/** Takes the mark off a fix the writer is happy with. */
export function keepFix(view: EditorView, issue: Issue) {
  view.dispatch(view.state.tr.setMeta(checkKey, { settle: [issue.key] } satisfies CheckMeta).setMeta("addToHistory", false));
}

export function ignoreIssue(view: EditorView, issue: Issue) {
  ignored.add(issue.key);
  localStorage.setItem(IGNORED_KEY, JSON.stringify([...ignored].slice(-1000)));
  recheck(view);
}

export function checkExtension(opts: {
  /** Either check is on. */
  enabled: () => boolean;
  /** The computer's own check is on. */
  local: () => boolean;
  dialect: () => Dialect;
  /** Names the writer's sources and setup vouch for. */
  names: () => Set<string>;
  ai: {
    level: () => AiCheck;
    scope: () => ProofScope;
    /** The page is in the middle of something a change would upset. */
    busy: () => boolean;
    onFixed: (issues: Issue[]) => void;
    /** Real words the spelling check didn't know, now in the dictionary. */
    onWords: (words: string[]) => void;
  };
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
            init: () => ({ decos: DecorationSet.empty, fixed: DecorationSet.empty, enabled: opts.enabled(), version: 0 }),
            apply(tr, prev) {
              const meta = tr.getMeta(checkKey) as CheckMeta | undefined;
              if (meta?.enabled !== undefined)
                return meta.enabled
                  ? { ...prev, enabled: true, version: prev.version + 1 }
                  : { decos: DecorationSet.empty, fixed: DecorationSet.empty, enabled: false, version: prev.version + 1 };
              if (meta?.recheck) return { ...prev, version: prev.version + 1 };
              if (meta?.decos) return { ...prev, decos: meta.decos };
              const settle = (set: DecorationSet) => (meta?.settle ? set.remove(set.find(undefined, undefined, (s) => meta.settle!.includes((s.issue as Issue).key))) : set);
              if (!tr.docChanged) return meta?.settle ? { ...prev, fixed: settle(prev.fixed) } : prev;
              // Follow the text, and drop underlines on anything that was just edited.
              let decos = prev.decos.map(tr.mapping, tr.doc);
              let fixed = settle(prev.fixed).map(tr.mapping, tr.doc);
              const touched: Decoration[] = [];
              const changed: Decoration[] = [];
              tr.mapping.maps.forEach((map, i) => {
                const rest = tr.mapping.slice(i + 1);
                map.forEach((_os, _oe, ns, ne) => {
                  const [a, b] = [rest.map(ns, -1), rest.map(ne, 1)];
                  touched.push(...decos.find(Math.max(0, a - 1), b + 1));
                  // Typing after a fixed word leaves its mark; typing in it takes the mark off.
                  changed.push(...fixed.find(a, b).filter((d) => d.from < b && d.to > a));
                });
              });
              if (touched.length) decos = decos.remove(touched);
              if (changed.length) fixed = fixed.remove(changed);
              if (meta?.fixed) fixed = fixed.add(tr.doc, meta.fixed.map(fixedDeco));
              return { ...prev, decos, fixed };
            },
          },
          props: {
            decorations: (state) => {
              const st = checkKey.getState(state);
              return st && (st.fixed === DecorationSet.empty ? st.decos : st.decos.add(state.doc, st.fixed.find()));
            },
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
              const scope = opts.ai.scope();
              const named = knownIn(state.doc, opts.names());
              const r = issuesFor(state.doc, (t) => (opts.local() ? checker.peek(t) : null), {
                ignored,
                hold: sel.empty ? sel.head : undefined,
                known: (word, from, to) => checker.has(bare(word.trim())) || named(word, from, to),
                ai: opts.ai.level() === "off" ? undefined : (t) => proofreader.peek(t, scope),
              });
              held = r.held;
              const decos = DecorationSet.create(
                state.doc,
                r.issues.map((i) => Decoration.inline(i.from, i.to, { class: `lint lint-${i.type}` }, { issue: i })),
              );
              view.dispatch(state.tr.setMeta(checkKey, { decos } satisfies CheckMeta).setMeta("addToHistory", false));
            };
            // ---- the AI proofreader: each paragraph once the writer has finished with it
            let aiTimer: ReturnType<typeof setTimeout> | undefined;
            let reading: AbortController | null = null;
            let editedAt = 0;
            /** Fixed once already: if it's back, the writer undid it, so it's only suggested. */
            const tried = new Set<string>();
            const readSoon = (ms: number) => {
              clearTimeout(aiTimer);
              if (opts.ai.level() !== "off") aiTimer = setTimeout(() => void readAhead(), ms);
            };
            const readAhead = async () => {
              if (!alive || reading || opts.ai.level() === "off") return;
              const scope = opts.ai.scope();
              if (scope.ai === "offline" || proofreader.wait) return readSoon(Math.max(5000, proofreader.wait));
              const { from, to } = view.state.selection;
              const rest = PAUSE_MS - (Date.now() - editedAt);
              const todo: string[] = [];
              let size = 0;
              let later = false;
              eachProse(view.state.doc, (text, start, node) => {
                if (todo.length >= 6 || size > 9000 || text.length > 6000 || todo.includes(text) || proofreader.peek(text, scope)) return;
                // The one being written waits for a pause at the end of a sentence.
                if (from <= start + node.content.size && to >= start && editedAt && (rest > 0 || !/[.!?…]["”’)†\s]*$/.test(text))) {
                  later ||= rest > 0;
                  return;
                }
                todo.push(text);
                size += text.length;
              });
              if (todo.length) {
                reading = new AbortController();
                const ok = await proofreader.read(todo, scope, reading.signal);
                reading = null;
                if (!alive) return;
                if (ok && checkKey.getState(view.state)?.enabled) show();
                return readSoon(0); // the next few, or a retry later
              }
              // Words the spelling check doesn't know: the real ones go in the dictionary.
              const words = opts.local()
                ? unknownWords(view.state.doc, issuesOf(view.state), (word, i) => {
                    if (proofreader.asked(word, scope) || checker.wasRemoved(word)) return true;
                    if (!editedAt || rest <= 0 || !view.state.doc.resolve(i.from).sameParent(view.state.selection.$head)) return false;
                    later = true; // still being written
                    return true;
                  }).slice(0, 40)
                : [];
              if (words.length) {
                reading = new AbortController();
                const real = await proofreader.judge(words, scope, reading.signal);
                reading = null;
                if (!alive) return;
                const added = real && opts.ai.level() !== "off" ? checker.addFound(real) : [];
                if (added.length) opts.ai.onWords(added);
                return readSoon(0);
              }
              fixSure(scope);
              if (later) readSoon(Math.max(rest, 0) + 50);
            };
            const fixSure = (scope: ProofScope) => {
              if (opts.ai.level() !== "fix") return;
              const { from, to } = view.state.selection;
              const list: Issue[] = [];
              eachProse(view.state.doc, (text, start, node) => {
                if (from <= start + node.content.size && to >= start) return;
                for (const i of proofreader.peek(text, scope) ?? []) {
                  const issue = aiIssue(text, start, i);
                  const once = `${text}\u0000${i.start}`;
                  if (!i.sure || !i.fix.trim() || UNSAFE.test(issue.problem) || ignored.has(issue.key) || tried.has(once)) continue;
                  list.push(issue);
                }
              });
              if (!list.length) return;
              if (view.composing || opts.ai.busy()) return readSoon(1500);
              eachProse(view.state.doc, (text, start) =>
                list.forEach((l) => l.from >= start && l.to <= start + text.length && tried.add(`${text}\u0000${l.from - start}`)),
              );
              fixClear(view, list);
              opts.ai.onFixed(list);
            };
            const run = async () => {
              if (!alive || !checkKey.getState(view.state)?.enabled) return;
              readSoon(300);
              if (!opts.local()) return show();
              if (running) {
                again = true;
                return;
              }
              running = true;
              try {
                if (!(await checker.start(opts.dialect()))) {
                  if (alive && opts.ai.level() !== "off") show();
                  return;
                }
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
                if (v.state.doc !== prev.doc) editedAt = Date.now();
                if (st.enabled && (v.state.doc !== prev.doc || !v.state.selection.eq(prev.selection))) readSoon(700);
                if (st.enabled && (!was.enabled || st.version !== was.version)) schedule(0);
                else if (st.enabled && v.state.doc !== prev.doc) schedule(450);
                else if (st.enabled && held && !v.state.selection.eq(prev.selection)) schedule(120);
                if (st.decos !== was.decos) {
                  opts.onIssues(issuesOf(v.state));
                  if (st.enabled && v.state.doc === prev.doc) readSoon(700); // there may be new words to look up
                }
              },
              destroy() {
                alive = false;
                clearTimeout(timer);
                clearTimeout(aiTimer);
                reading?.abort();
              },
            };
          },
        }),
      ];
    },
  });
}
