import type { CommandId, Settings } from "../types";

/**
 * Every command lives here. The parser, the hint and the settings screen all
 * read from this list, so a left-out command can be added later as one entry.
 *
 * `run` is looked up by id in the controller (see editor/controller.ts), which
 * keeps this file free of editor and network code and easy to unit test.
 */
export type CommandDef = {
  id: CommandId;
  /** Default key, pressed after the trigger. */
  key: string;
  label: string;
  /** Short label for the hint at the cursor. */
  hint: string;
  /** Needs a word or phrase to act on (synonym, antonym). */
  needsTarget: boolean;
  /** Accepts > and < to change intensity. */
  takesModifiers: boolean;
  /** Shows a picker of results from the server. */
  async: boolean;
};

export const COMMANDS: CommandDef[] = [
  { id: "synonym", key: "s", label: "Synonyms", hint: "synonym", needsTarget: true, takesModifiers: true, async: true },
  { id: "antonym", key: "a", label: "Antonyms", hint: "antonym", needsTarget: true, takesModifiers: true, async: true },
  { id: "next", key: "n", label: "What next: three directions", hint: "next", needsTarget: false, takesModifiers: false, async: true },
  { id: "opener", key: "o", label: "Sentence openers", hint: "opener", needsTarget: false, takesModifiers: false, async: true },
  { id: "panel", key: "p", label: "Show or hide the side panel", hint: "panel", needsTarget: false, takesModifiers: false, async: false },
  { id: "documents", key: "d", label: "Document list", hint: "docs", needsTarget: false, takesModifiers: false, async: false },
  { id: "sources", key: "r", label: "Sources: add and read your reading", hint: "sources", needsTarget: false, takesModifiers: false, async: false },
  { id: "cite", key: "t", label: "Cite a source or a quote from it", hint: "cite", needsTarget: false, takesModifiers: false, async: false },
  { id: "plan", key: "l", label: "Paragraph plan: a plan and points for each paragraph", hint: "plan", needsTarget: false, takesModifiers: false, async: false },
  { id: "chat", key: "c", label: "Chat about your paper (left side)", hint: "chat", needsTarget: false, takesModifiers: false, async: false },
  { id: "inky", key: "i", label: "Ask Inky: help with everything outside the paper", hint: "inky", needsTarget: false, takesModifiers: false, async: false },
  { id: "setup", key: "e", label: "Edit setup", hint: "setup", needsTarget: false, takesModifiers: false, async: false },
  { id: "settings", key: ",", label: "Settings", hint: "settings", needsTarget: false, takesModifiers: false, async: false },
];

export const COMMAND_BY_ID: Record<CommandId, CommandDef> = Object.fromEntries(
  COMMANDS.map((c) => [c.id, c]),
) as Record<CommandId, CommandDef>;

export function defaultKeys(): Record<CommandId, string> {
  return Object.fromEntries(COMMANDS.map((c) => [c.id, c.key])) as Record<CommandId, string>;
}

export function defaultSettings(): Settings {
  return { trigger: "|", keys: defaultKeys(), panelOpen: true };
}

export function commandForKey(key: string, settings: Settings): CommandDef | undefined {
  return COMMANDS.find((c) => settings.keys[c.id] === key);
}

/** Returns an error message, or null when the settings are valid. */
export function validateSettings(s: Settings): string | null {
  if ([...s.trigger].length !== 1) return "The trigger must be exactly one character.";
  if (/[\p{L}\p{N}\s]/u.test(s.trigger)) return "The trigger can't be a letter, digit or space.";
  if (s.trigger === ">" || s.trigger === "<") return "> and < are reserved for intensity.";
  const seen = new Map<string, CommandId>();
  for (const c of COMMANDS) {
    const k = s.keys[c.id];
    if (!k || [...k].length !== 1) return `${c.label}: the key must be one character.`;
    if (/\s/.test(k)) return `${c.label}: the key can't be a space.`;
    if (k === s.trigger) return `${c.label}: the key can't be the trigger itself.`;
    if (k === ">" || k === "<") return `${c.label}: > and < are reserved for intensity.`;
    const other = seen.get(k);
    if (other) return `"${k}" is used by both ${COMMAND_BY_ID[other].label} and ${c.label}.`;
    seen.set(k, c.id);
  }
  return null;
}
