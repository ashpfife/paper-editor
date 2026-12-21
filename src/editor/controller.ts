// Runs the command system inside the editor. It feeds keys to the pure parser,
// carries out the effects, talks to the server, and publishes a small UI state
// (hint, spinner, picker) that the React overlay draws at the cursor.
//
// The trigger is never inserted into the document: pending state lives here,
// so command characters can't be left behind and one Ctrl+Z undoes a replacement.

import type { Node as PMNode } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import type { EditorState } from "@tiptap/pm/state";
import { TextSelection } from "@tiptap/pm/state";
import { closeHistory } from "@tiptap/pm/history";
import { step, type CmdState, type Effect } from "../commands/parser";
import { COMMAND_BY_ID } from "../commands/registry";
import { matchCase, resolveTarget, sentenceAround } from "../commands/target";
import type { CommandId, Doc, LogEvent, Modifier, Settings } from "../types";
import * as api from "../lib/api";
import { MAX_REPHRASE_WORDS, trimDraft, wordCount } from "../../shared/rules";
import { briefsFor } from "../../shared/sources";
import type { CurrentPlan, DirectionKind, SourceDigest } from "../../shared/api";

export type PickerItem = { text: string; tag?: DirectionKind };

export type UiState = {
  mode: "idle" | "armed" | "pending" | "picker" | "select";
  command?: CommandId;
  modifier?: Modifier;
  items?: PickerItem[];
  index?: number;
  /** Synonyms for a highlighted phrase: rewordings rather than single words. */
  phrase?: boolean;
  /** A one-second message in the hint, such as "no word". */
  flash?: string | null;
};

import type { WritingMode } from "../../shared/modes";

export type ControllerHooks = {
  getSettings(): Settings;
  getDocContext(): {
    docId: string;
    mode?: WritingMode;
    setup: Doc["setup"];
    coverage: Doc["coverage"];
    activeDirection: string | null;
    nextPointText: string | null;
    /** Digests of the writer's sources that have been read. */
    sources: SourceDigest[];
    /** The outline point being written, else the next; ranks source points. */
    focusPoint: number | null;
    /** The writer's plan for the paragraph the cursor is in, if any. */
    paragraphPlan: CurrentPlan | null;
  };
  onUtility(cmd: CommandId): void;
  onDirection(text: string | null): void;
  onParagraphBreak(): void;
  log(e: Omit<LogEvent, "ts" | "docId">): void;
};

type Request = {
  id: number;
  command: CommandId;
  modifier?: Modifier;
  ctrl: AbortController;
  started: number;
  doc: EditorState["doc"];
  cursor: number;
  target?: { from: number; to: number };
  /** A phrase being reworded (two words or more), not a word lookup. */
  phrase?: boolean;
};

type Picker = Request & { items: PickerItem[]; latencyMs: number };

/** What a citation says; anything else without text of its own is a line break. */
const leafText = (n: PMNode) => (n.type.name === "citation" ? (n.type.spec.leafText?.(n) ?? "") : n.type.name === "worksCited" ? "" : "\n");

export class CommandController {
  private view: EditorView | null = null;
  private state: CmdState = { mode: "idle" };
  /** Nothing asked for, showing or half typed. */
  get idle() {
    return this.state.mode === "idle";
  }
  private request: Request | null = null;
  private picker: Picker | null = null;
  private seq = 0;
  private flash: string | null = null;
  private flashTimer: ReturnType<typeof setTimeout> | undefined;
  private ui: UiState = { mode: "idle" };
  private listeners = new Set<() => void>();
  private ownChange = false;

  constructor(private hooks: ControllerHooks) {}

  // ---- UI store (read by the overlay with useSyncExternalStore) ----
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getUi = () => this.ui;
  getView = () => this.view;
  private emit() {
    const s = this.state;
    this.ui = {
      mode: s.mode,
      command: s.mode === "pending" || s.mode === "picker" || s.mode === "select" ? s.command : undefined,
      modifier: s.mode === "pending" || s.mode === "picker" || s.mode === "select" ? s.modifier : undefined,
      items: s.mode === "picker" ? this.picker?.items : undefined,
      index: s.mode === "picker" ? s.index : undefined,
      phrase: s.mode === "pending" ? !!this.request?.phrase : s.mode === "picker" ? !!this.picker?.phrase : undefined,
      flash: this.flash,
    };
    this.listeners.forEach((fn) => fn());
  }

  // ---- ProseMirror plugin hooks ----
  attach(view: EditorView) {
    this.view = view;
  }
  detach(view: EditorView) {
    if (this.view !== view) return; // a newer editor already attached
    this.reset();
    this.view = null;
  }

  /** Cancels anything in progress without logging (doc switch, overlay open). */
  reset() {
    if (this.request) this.finishRequest("dismissed");
    if (this.picker) this.finishPicker("dismissed");
    this.state = { mode: "idle" };
    this.emit();
  }

  handleKeyDown(view: EditorView, e: KeyboardEvent): boolean {
    if (e.isComposing || e.keyCode === 229) return false;
    const settings = this.hooks.getSettings();
    const before = this.state.mode;
    const r = step(this.state, { key: e.key, shift: e.shiftKey, ctrl: e.ctrlKey, alt: e.altKey, meta: e.metaKey }, settings);
    this.state = r.state;
    const rerun = r.effects.some((x) => x.type === "run");
    for (const effect of r.effects) this.apply(view, effect, rerun);
    if (this.flash && r.state.mode === "armed") this.clearFlash();
    this.emit();

    if (!r.handled && e.key === "Enter" && !e.shiftKey && before !== "picker") {
      // Paragraph break: let the editor split the block first.
      setTimeout(() => this.hooks.onParagraphBreak(), 0);
    }
    return r.handled;
  }

  /**
   * Fallback for characters that reach the editor with no keydown we saw.
   * A key the keydown path already handled never gets here (it was prevented),
   * and a key it passed left the parser idle, so nothing is processed twice.
   */
  handleTextInput(view: EditorView, text: string): boolean {
    if ([...text].length !== 1) {
      if (this.state.mode !== "idle") this.reset();
      return false;
    }
    if (this.state.mode === "idle" && text !== this.hooks.getSettings().trigger) return false;
    const r = step(this.state, { key: text }, this.hooks.getSettings());
    this.state = r.state;
    const rerun = r.effects.some((x) => x.type === "run");
    for (const effect of r.effects) this.apply(view, effect, rerun);
    this.emit();
    return r.handled;
  }

  /** Called after every editor update. Outside changes cancel a pending command. */
  onViewUpdate(view: EditorView, prev: EditorState) {
    if (this.ownChange) return;
    const docChanged = !prev.doc.eq(view.state.doc);
    const changed = docChanged || !prev.selection.eq(view.state.selection);
    if (!changed) return;
    // Highlighting is what select mode waits for; only an edit ends it.
    if (this.state.mode === "select") {
      if (docChanged) {
        this.state = { mode: "idle" };
        this.emit();
      } else this.emit(); // the hint follows the highlight
      return;
    }
    if (this.state.mode === "pending" || this.state.mode === "picker" || this.state.mode === "armed") {
      if (this.request) this.finishRequest("dismissed");
      if (this.picker) this.finishPicker("dismissed");
      this.state = { mode: "idle" };
      this.emit();
    }
  }

  /**
   * In select mode, letting go of the mouse after highlighting runs the
   * command at once (keyboard highlighting needs Enter).
   */
  onMouseUp(view: EditorView) {
    if (this.state.mode !== "select") return;
    // ProseMirror reads the new selection just after mouseup.
    setTimeout(() => {
      const s = this.state;
      if (s.mode !== "select" || this.view !== view || view.state.selection.empty) return;
      this.state = { mode: "idle" };
      this.run(view, s.command, s.modifier, true);
      this.emit();
    }, 0);
  }

  onBlur() {
    if (this.state.mode !== "idle") this.reset();
  }

  /**
   * Runs a command from a toolbar button or the command palette, as if its
   * key had been pressed after the trigger. Synonyms with nothing highlighted
   * wait for a highlight, as from the keyboard.
   */
  runCommand(command: CommandId, modifier?: Modifier) {
    const view = this.view;
    if (!view) return;
    if (this.state.mode !== "idle") this.reset();
    view.focus();
    const def = COMMAND_BY_ID[command];
    this.run(view, command, modifier, def.needsTarget ? !view.state.selection.empty : false);
    this.emit();
  }

  // ---- effects ----
  private apply(view: EditorView, effect: Effect, rerun: boolean) {
    switch (effect.type) {
      case "insert":
        this.dispatchOwn(view, view.state.tr.insertText(effect.text).scrollIntoView());
        break;
      case "abort":
        if (this.request) this.finishRequest(rerun ? null : "dismissed");
        break;
      case "close":
        if (this.picker) this.finishPicker(rerun ? null : "dismissed");
        break;
      case "accept":
        this.accept(view, effect.index);
        break;
      case "run":
        this.run(view, effect.command, effect.modifier, effect.direct);
        break;
    }
  }

  private dispatchOwn(view: EditorView, tr: EditorState["tr"]) {
    this.ownChange = true;
    try {
      view.dispatch(tr);
    } finally {
      this.ownChange = false;
    }
  }

  private setFlash(text: string) {
    this.flash = text;
    clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => this.clearFlash(), 1000);
  }
  private clearFlash() {
    clearTimeout(this.flashTimer);
    this.flash = null;
    this.emit();
  }

  private run(view: EditorView, command: CommandId, modifier?: Modifier, direct = false) {
    const def = COMMAND_BY_ID[command];
    if (!def.async) {
      this.state = { mode: "idle" };
      this.hooks.log({ command, latencyMs: 0, outcome: "accepted" });
      this.hooks.onUtility(command);
      return;
    }

    const { state } = view;
    const sel = state.selection;
    const $head = sel.$head;
    // Nothing highlighted yet: wait for the writer to highlight the words.
    if (def.needsTarget && sel.empty && !direct) {
      this.state = { mode: "select", command, modifier };
      return;
    }
    const base: Omit<Request, "target"> = {
      id: ++this.seq,
      command,
      modifier,
      ctrl: new AbortController(),
      started: performance.now(),
      doc: state.doc,
      cursor: sel.head,
    };

    let promise: Promise<api.ApiResult<PickerItem[]>>;
    let target: Request["target"];
    let phrase = false;

    if (def.needsTarget) {
      const block = $head.parent;
      const blockStart = $head.start();
      // One character per position: a citation counts as a space, a line break as itself.
      const text = block.textBetween(0, block.content.size, undefined, (n) => (n.type.name === "citation" ? " " : "\n"));
      const inBlock = !sel.empty && sel.$from.sameParent(sel.$to) && sel.$from.parent === block;
      if (!sel.empty && !inBlock) {
        this.state = { mode: "idle" };
        this.setFlash("select within one paragraph");
        return;
      }
      const t = resolveTarget(
        text,
        $head.parentOffset,
        inBlock ? [sel.from - blockStart, sel.to - blockStart] : null,
      );
      if (!t) {
        this.state = { mode: "idle" };
        this.setFlash("no word");
        return;
      }
      target = { from: blockStart + t.from, to: blockStart + t.to };
      const { sentence, previous } = sentenceAround(text, t.from);
      // Two words or more, for synonyms: reworded in the context of the essay.
      phrase = command === "synonym" && wordCount(t.text) >= 2;
      if (phrase && wordCount(t.text) > MAX_REPHRASE_WORDS) {
        this.state = { mode: "idle" };
        this.setFlash(`highlight ${MAX_REPHRASE_WORDS} words or fewer`);
        return;
      }
      const ctx = phrase ? this.hooks.getDocContext() : null;
      promise = ctx
        ? api
            .rephrase(
              {
                mode: ctx.mode,
                target: t.text,
                sentence,
                previousSentence: previous,
                paragraph: text,
                intensity: modifier === ">" ? "stronger" : modifier === "<" ? "weaker" : null,
                assignment: ctx.setup.assignment,
                thesis: ctx.setup.thesis,
                paragraphPlan: ctx.paragraphPlan ? { ...ctx.paragraphPlan, info: "" } : null,
              },
              base.ctrl.signal,
            )
            .then((r) => (r.ok ? { ok: true, data: r.data.options.map((text) => ({ text })) } : r))
        : api
        .synonyms(
          {
            target: t.text,
            sentence,
            previousSentence: previous,
            paragraph: text,
            relation: command === "antonym" ? "antonym" : "synonym",
            intensity: modifier === ">" ? "stronger" : modifier === "<" ? "weaker" : null,
          },
          base.ctrl.signal,
        )
        .then((r) => (r.ok ? { ok: true, data: r.data.options.map((text) => ({ text })) } : r));
    } else {
      const ctx = this.hooks.getDocContext();
      const draft = trimDraft(state.doc.textBetween(0, state.doc.content.size, "\n\n", leafText));
      const setup = {
        assignment: ctx.setup.assignment,
        thesis: ctx.setup.thesis,
        points: ctx.setup.points,
        requirements: ctx.setup.requirements,
      };
      // Only the most relevant source points, to keep these calls fast.
      const sources = (max: number) => briefsFor(ctx.sources, ctx.focusPoint, max).filter((b) => b.points.length);
      if (command === "next") {
        // Running next again clears the active direction.
        this.hooks.onDirection(null);
        const cov = ctx.coverage;
        const uncoveredRequirements = ctx.setup.requirements
          .filter((r) => (cov.requirements[r.id] ?? "not_started") !== "covered")
          .map((r) => r.text);
        const untouchedPoints =
          cov.checkedAt && cov.nextPoint != null
            ? ctx.setup.points.filter((_, i) => i >= cov.nextPoint! && i !== cov.currentPoint)
            : ctx.setup.points;
        promise = api
          .next(
            {
              mode: ctx.mode,
              setup,
              sources: sources(12),
              coverage: { uncoveredRequirements, untouchedPoints },
              draft,
              currentParagraph: $head.parent.textContent,
              paragraphPlan: ctx.paragraphPlan,
            },
            base.ctrl.signal,
          )
          .then((r) => (r.ok ? { ok: true, data: r.data.directions.map((d) => ({ text: d.text, tag: d.kind })) } : r));
      } else {
        const beforeCursor = $head.parent.textBetween(0, $head.parentOffset, undefined, leafText);
        promise = api
          .opener(
            {
              mode: ctx.mode,
              setup,
              sources: sources(6),
              draft,
              beforeCursor,
              activeDirection: ctx.activeDirection,
              nextPoint: ctx.nextPointText,
              paragraphPlan: ctx.paragraphPlan,
            },
            base.ctrl.signal,
          )
          .then((r) => (r.ok ? { ok: true, data: r.data.openers.map((text) => ({ text })) } : r));
      }
    }

    const req: Request = { ...base, target, phrase };
    this.request = req;
    this.state = { mode: "pending", command, modifier };

    promise.then((r) => {
      if (this.request?.id !== req.id) return; // cancelled or superseded
      const latencyMs = Math.round(performance.now() - req.started);
      this.request = null;
      if (r.ok && r.data.length > 0) {
        this.picker = { ...req, items: r.data.slice(0, 5), latencyMs };
        this.state = { mode: "picker", command, modifier, count: this.picker.items.length, index: 0 };
      } else {
        // Fast or absent: drop the result silently.
        this.state = { mode: "idle" };
        this.hooks.log({ command, modifier, latencyMs, outcome: !r.ok && r.reason === "timeout" ? "timeout" : "error" });
      }
      this.emit();
    });
  }

  /** Ends the in-flight request. `outcome` null means superseded: not logged. */
  private finishRequest(outcome: LogEvent["outcome"] | null) {
    const req = this.request;
    if (!req) return;
    this.request = null;
    req.ctrl.abort();
    if (outcome) {
      this.hooks.log({
        command: req.command,
        modifier: req.modifier,
        latencyMs: Math.round(performance.now() - req.started),
        outcome,
      });
    }
  }

  private finishPicker(outcome: LogEvent["outcome"] | null, pickedIndex?: number) {
    const p = this.picker;
    if (!p) return;
    this.picker = null;
    if (outcome) {
      this.hooks.log({ command: p.command, modifier: p.modifier, latencyMs: p.latencyMs, outcome, pickedIndex });
    }
  }

  private accept(view: EditorView, index: number) {
    const p = this.picker;
    if (!p) return;
    const item = p.items[index];
    if (!item) return;
    this.finishPicker("accepted", index);
    this.state = { mode: "idle" };

    if (p.command === "next") {
      this.hooks.onDirection(item.text);
      return;
    }

    const { state } = view;
    if (!state.doc.eq(p.doc)) return; // the text moved on; nothing to replace safely
    let tr = state.tr;

    if ((p.command === "synonym" || p.command === "antonym") && p.target) {
      const { from, to } = p.target;
      const original = state.doc.textBetween(from, to).replace(/^\[|\]$/g, "");
      // A rewording comes with its own case; only a capital at the start is kept.
      const word = p.phrase
        ? /^\p{Lu}/u.test(original)
          ? item.text.charAt(0).toUpperCase() + item.text.slice(1)
          : item.text
        : matchCase(original, item.text);
      tr = tr.insertText(word, from, to);
      // Cursor after the new word, past the space/quote that was skipped.
      const gap = Math.max(0, p.cursor - to);
      const pos = from + word.length + (p.cursor >= to ? gap : 0);
      tr.setSelection(TextSelection.create(tr.doc, Math.min(pos, tr.doc.content.size)));
    } else if (p.command === "opener") {
      const at = state.selection.head;
      const $at = state.doc.resolve(at);
      const prevChar = $at.parentOffset > 0 ? state.doc.textBetween(at - 1, at) : "";
      const lead = prevChar && !/\s/.test(prevChar) ? " " : "";
      tr = tr.insertText(`${lead}${item.text} `, at, at);
    } else {
      return;
    }

    // One undo step for the whole replacement, separate from typing around it.
    this.dispatchOwn(view, closeHistory(tr).scrollIntoView());
    this.dispatchOwn(view, closeHistory(view.state.tr));
  }
}
