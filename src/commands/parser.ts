// The command key parser: a pure state machine. The editor plugin feeds it
// every keydown and carries out the effects it returns. No editor or network
// code here, so it is unit-tested directly.

import type { CommandId, Modifier, Settings } from "../types";
import { COMMAND_BY_ID, commandForKey } from "./registry";

export type CmdState =
  | { mode: "idle" }
  | { mode: "armed" }
  | { mode: "pending"; command: CommandId; modifier?: Modifier }
  /** Synonym/antonym waiting for the writer to highlight the words, then Enter. */
  | { mode: "select"; command: CommandId; modifier?: Modifier }
  | { mode: "picker"; command: CommandId; modifier?: Modifier; count: number; index: number };

export type KeyInput = {
  key: string;
  shift?: boolean;
  ctrl?: boolean;
  alt?: boolean;
  meta?: boolean;
};

export type Effect =
  | { type: "insert"; text: string } // insert literal text at the cursor
  /** `direct`: act now on the selection or the word before the cursor, without waiting for a highlight. */
  | { type: "run"; command: CommandId; modifier?: Modifier; direct?: boolean }
  | { type: "accept"; index: number }
  | { type: "abort" } // cancel the in-flight request
  | { type: "close" }; // dismiss the picker without accepting

export type Step = {
  state: CmdState;
  effects: Effect[];
  /** true: the key is consumed. false: the editor handles the key as usual. */
  handled: boolean;
};

const IDLE: CmdState = { mode: "idle" };
const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph", "Dead", "Unidentified", "Process"]);

/** Keys that move the cursor or grow the highlight; they keep select mode going. */
const NAV_KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

const isChar = (k: KeyInput) => [...k.key].length === 1;
const hasCommandModifier = (k: KeyInput) => !!(k.ctrl || k.meta || (k.alt && !isChar(k)));

export function step(state: CmdState, k: KeyInput, settings: Settings): Step {
  const pass = (s: CmdState, effects: Effect[] = []): Step => ({ state: s, effects, handled: false });
  const take = (s: CmdState, effects: Effect[] = []): Step => ({ state: s, effects, handled: true });

  // A lone Shift/Ctrl/etc. press never changes anything.
  if (MODIFIER_KEYS.has(k.key)) return pass(state);

  switch (state.mode) {
    case "idle": {
      if (k.key === settings.trigger && !hasCommandModifier(k)) return take({ mode: "armed" });
      return pass(state);
    }

    case "armed": {
      if (k.key === "Escape" || k.key === "Backspace") return take(IDLE);
      if (hasCommandModifier(k)) return pass(IDLE, [{ type: "insert", text: settings.trigger }]);
      if (k.key === settings.trigger) return take(IDLE, [{ type: "insert", text: settings.trigger }]);
      if (isChar(k)) {
        const cmd = commandForKey(k.key, settings);
        if (cmd) return take(IDLE, [{ type: "run", command: cmd.id }]);
        // Unbound character: both characters stay, as typed.
        return take(IDLE, [{ type: "insert", text: settings.trigger + k.key }]);
      }
      // Enter, arrows, Tab...: keep the trigger as typed, then let the key act.
      return pass(IDLE, [{ type: "insert", text: settings.trigger }]);
    }

    case "pending": {
      if (k.key === "Escape") return take(IDLE, [{ type: "abort" }]);
      if ((k.key === ">" || k.key === "<") && COMMAND_BY_ID[state.command].takesModifiers && !hasCommandModifier(k)) {
        return take(state, [{ type: "abort" }, { type: "run", command: state.command, modifier: k.key, direct: true }]);
      }
      if (k.key === settings.trigger && !hasCommandModifier(k)) return take({ mode: "armed" }, [{ type: "abort" }]);
      // Typing cancels the request; the key is typed as normal.
      return pass(IDLE, [{ type: "abort" }]);
    }

    case "select": {
      if (NAV_KEYS.has(k.key)) return pass(state);
      if (k.key === "Escape") return take(IDLE);
      if (k.key === "Enter" && !hasCommandModifier(k)) {
        return take(IDLE, [{ type: "run", command: state.command, modifier: state.modifier, direct: true }]);
      }
      if ((k.key === ">" || k.key === "<") && !hasCommandModifier(k)) {
        return take({ ...state, modifier: state.modifier === k.key ? undefined : k.key });
      }
      if (k.key === settings.trigger && !hasCommandModifier(k)) return take({ mode: "armed" });
      // Anything else gives up and is typed (or acts) as normal.
      return pass(IDLE);
    }

    case "picker": {
      if (hasCommandModifier(k)) return pass(IDLE, [{ type: "close" }]);
      if (/^[1-9]$/.test(k.key)) {
        const n = Number(k.key);
        if (n >= 1 && n <= Math.min(5, state.count)) return take(IDLE, [{ type: "accept", index: n - 1 }]);
        return take(state); // a number past the list does nothing
      }
      switch (k.key) {
        case "Escape":
          return take(IDLE, [{ type: "close" }]);
        case "ArrowDown":
          return take({ ...state, index: (state.index + 1) % state.count });
        case "ArrowUp":
          return take({ ...state, index: (state.index - 1 + state.count) % state.count });
        case "Tab":
          return take({ ...state, index: (state.index + (k.shift ? -1 : 1) + state.count) % state.count });
        case "Enter":
          return take(IDLE, [{ type: "accept", index: state.index }]);
      }
      if ((k.key === ">" || k.key === "<") && COMMAND_BY_ID[state.command].takesModifiers) {
        return take({ mode: "pending", command: state.command, modifier: k.key }, [
          { type: "close" },
          { type: "run", command: state.command, modifier: k.key, direct: true },
        ]);
      }
      if (k.key === settings.trigger) return take({ mode: "armed" }, [{ type: "close" }]);
      // Anything else dismisses the picker and is typed into the document.
      return pass(IDLE, [{ type: "close" }]);
    }
  }
}
