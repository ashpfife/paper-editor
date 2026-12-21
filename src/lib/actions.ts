// Everything you can do in Inkling, in one list. The toolbar, the command
// palette (Ctrl+K), the guide (F1) and the desktop menu all name actions from
// here, so a label or shortcut is written once. App.tsx carries them out.

import type { CommandId, Settings } from "../types";
import type { IconName } from "../components/Icon";

export type ActionId =
  | CommandId
  | "synonym-stronger"
  | "synonym-weaker"
  | "home"
  | "new"
  | "find"
  | "replace"
  | "palette"
  | "shortcuts"
  | "focus"
  | "toolbar"
  | "export-docx"
  | "export-pdf"
  | "print"
  | "export-md"
  | "export-txt"
  | "copy-rich"
  | "backup"
  | "bold"
  | "italic"
  | "h1"
  | "h2"
  | "h3"
  | "paragraph"
  | "undo"
  | "redo"
  | "theme-light"
  | "theme-dark"
  | "theme-system"
  | "zoom-in"
  | "zoom-out"
  | "zoom-reset"
  | "updates"
  /** The toolbar's Update button: download, save, restart. */
  | "update-now"
  | "ai-key";

export type ActionGroup = "Writing help" | "Your paper" | "Format" | "Get it out" | "View" | "App";

export type ActionDef = {
  id: ActionId;
  label: string;
  group: ActionGroup;
  icon?: IconName;
  /** Other words the palette matches. */
  keywords?: string;
  /** Only in the desktop app. */
  desktopOnly?: boolean;
};

export const IS_MAC = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const MOD = IS_MAC ? "⌘" : "Ctrl";

export const ACTIONS: ActionDef[] = [
  { id: "synonym", label: "Synonyms or rewordings", group: "Writing help", icon: "synonym", keywords: "word thesaurus rephrase reword" },
  { id: "synonym-stronger", label: "Stronger synonyms", group: "Writing help", icon: "synonym", keywords: "more forceful" },
  { id: "synonym-weaker", label: "Weaker synonyms", group: "Writing help", icon: "synonym", keywords: "more measured softer" },
  { id: "antonym", label: "Antonyms", group: "Writing help", icon: "synonym", keywords: "opposite" },
  { id: "next", label: "What next: three directions", group: "Writing help", icon: "next", keywords: "stuck idea direction" },
  { id: "opener", label: "Sentence openers", group: "Writing help", icon: "opener", keywords: "start sentence begin" },
  { id: "chat", label: "Chat about your paper", group: "Writing help", icon: "chat", keywords: "ask feedback ai claude" },

  { id: "setup", label: "Paper setup: assignment, thesis, points", group: "Your paper", icon: "setup", keywords: "edit thesis outline rubric" },
  { id: "plan", label: "Paragraph plan", group: "Your paper", icon: "plan", keywords: "outline structure" },
  { id: "sources", label: "Sources", group: "Your paper", icon: "sources", keywords: "reading pdf articles citations" },
  { id: "panel", label: "Show or hide the side panel", group: "Your paper", icon: "panel", keywords: "requirements progress" },
  { id: "documents", label: "Switch paper", group: "Your paper", icon: "papers", keywords: "documents open" },
  { id: "home", label: "All papers (Home)", group: "Your paper", icon: "papers", keywords: "list delete manage" },
  { id: "new", label: "New paper", group: "Your paper", icon: "plus", keywords: "create start" },
  { id: "find", label: "Find", group: "Your paper", icon: "find", keywords: "search" },
  { id: "replace", label: "Find and replace", group: "Your paper", icon: "replace", keywords: "search" },

  { id: "bold", label: "Bold", group: "Format", icon: "bold" },
  { id: "italic", label: "Italic", group: "Format", icon: "italic", keywords: "emphasis title" },
  { id: "h1", label: "Title (Heading 1)", group: "Format", icon: "heading" },
  { id: "h2", label: "Heading 2", group: "Format", icon: "heading" },
  { id: "h3", label: "Heading 3", group: "Format", icon: "heading" },
  { id: "paragraph", label: "Normal text", group: "Format", icon: "file" },
  { id: "undo", label: "Undo", group: "Format", icon: "undo" },
  { id: "redo", label: "Redo", group: "Format", icon: "redo" },

  { id: "export-docx", label: "Download as Word (.docx)", group: "Get it out", icon: "file", keywords: "export microsoft word docx submit" },
  { id: "export-pdf", label: "Save as PDF", group: "Get it out", icon: "download", keywords: "export pdf submit" },
  { id: "print", label: "Print", group: "Get it out", icon: "printer" },
  { id: "copy-rich", label: "Copy as rich text", group: "Get it out", icon: "copy", keywords: "google docs paste clipboard" },
  { id: "export-md", label: "Download as Markdown (.md)", group: "Get it out", icon: "file", keywords: "export" },
  { id: "export-txt", label: "Download as plain text (.txt)", group: "Get it out", icon: "file", keywords: "export" },
  { id: "backup", label: "Back up all papers", group: "Get it out", icon: "download", keywords: "save export move" },

  { id: "focus", label: "Focus mode", group: "View", icon: "focus", keywords: "distraction free zen" },
  { id: "toolbar", label: "Show or hide the toolbar", group: "View", icon: "panel" },
  { id: "theme-light", label: "Light theme", group: "View", icon: "sun", keywords: "appearance colour color" },
  { id: "theme-dark", label: "Dark theme", group: "View", icon: "moon", keywords: "appearance night colour color" },
  { id: "theme-system", label: "Theme: match my computer", group: "View", icon: "settings", keywords: "appearance auto" },
  { id: "zoom-in", label: "Zoom in", group: "View", icon: "plus" },
  { id: "zoom-out", label: "Zoom out", group: "View" },
  { id: "zoom-reset", label: "Zoom to 100%", group: "View" },

  { id: "palette", label: "Command palette", group: "App", icon: "command", keywords: "search actions" },
  { id: "settings", label: "Settings", group: "App", icon: "settings", keywords: "preferences options keys" },
  { id: "ai-key", label: "Add or change your API key", group: "App", icon: "settings", keywords: "anthropic claude key demo" },
  { id: "shortcuts", label: "Guide and keyboard shortcuts", group: "App", icon: "keyboard", keywords: "help how keys" },
  { id: "updates", label: "Check for updates", group: "App", icon: "update", keywords: "version upgrade new" },
];

export const ACTION_BY_ID = Object.fromEntries(ACTIONS.map((a) => [a.id, a])) as Record<ActionId, ActionDef>;

/** The keys for an action, for tooltips, the palette and the guide; "" if it has none. */
export function keysFor(id: ActionId, s: Settings): string {
  const t = s.trigger;
  switch (id) {
    case "synonym":
    case "antonym":
    case "next":
    case "opener":
    case "chat":
    case "setup":
    case "plan":
    case "sources":
    case "panel":
    case "documents":
    case "settings":
      return `${t} ${s.keys[id]}`;
    case "synonym-stronger":
      return `${t} ${s.keys.synonym} >`;
    case "synonym-weaker":
      return `${t} ${s.keys.synonym} <`;
    case "home":
      return `${MOD}+Shift+H`;
    case "find":
      return `${MOD}+F`;
    case "replace":
      return IS_MAC ? "⌘+⌥+F" : "Ctrl+H";
    case "palette":
      return `${MOD}+K`;
    case "shortcuts":
      return "F1";
    case "focus":
      return `${MOD}+Shift+F`;
    case "bold":
      return `${MOD}+B`;
    case "italic":
      return `${MOD}+I`;
    case "h1":
      return `${MOD}+Alt+1`;
    case "h2":
      return `${MOD}+Alt+2`;
    case "h3":
      return `${MOD}+Alt+3`;
    case "paragraph":
      return `${MOD}+Alt+0`;
    case "undo":
      return `${MOD}+Z`;
    case "redo":
      return IS_MAC ? "⌘+Shift+Z" : "Ctrl+Y";
    case "print":
      return `${MOD}+P`;
    case "zoom-in":
      return `${MOD}+=`;
    case "zoom-out":
      return `${MOD}+-`;
    case "zoom-reset":
      return `${MOD}+0`;
    default:
      return "";
  }
}

/** Does the palette's query match this action? Every word must appear somewhere. */
export function matches(a: ActionDef, query: string): boolean {
  const hay = `${a.label} ${a.group} ${a.keywords ?? ""}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}
