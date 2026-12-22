// Everything you can do in Inkling, in one list. The toolbar, the command
// palette (Ctrl+/), the guide (F1) and the desktop menu all name actions from
// here, so a label or shortcut is written once. App.tsx carries them out.

import type { CommandId, Settings } from "../types";
import { named } from "./me";
import type { IconName } from "../components/Icon";
import type { FormatCommand } from "../editor/formatting";

export type ActionId =
  | CommandId
  | FormatCommand
  | "link"
  | "image"
  | "check-next"
  | "check-toggle"
  | "check-settings"
  | "proof-off"
  | "proof-suggest"
  | "proof-fix"
  | "proof-fix-all"
  | "synonym-stronger"
  | "synonym-weaker"
  | "home"
  | "open-file"
  | "plan-import"
  | "plan-titles"
  | "panel-arrange"
  | "kinds"
  | "mode"
  | "paper-format"
  | "works-cited"
  | "versions"
  | "save-version"
  | "outline"
  | "revise"
  | "read-aloud"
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
  | "account"
  | "online"
  | "usage"
  | "tour"
  | "updates"
  /** The toolbar's Update button: download, save, restart. */
  | "update-now"
  | "ai-key"
  | "inky-look"
  | "requests";

export type ActionGroup = "Writing help" | "Your paper" | "Format" | "Insert" | "Get it out" | "View" | "App";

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

const ALL: ActionDef[] = [
  { id: "synonym", label: "Synonyms or rewordings", group: "Writing help", icon: "synonym", keywords: "word thesaurus rephrase reword" },
  { id: "synonym-stronger", label: "Stronger synonyms", group: "Writing help", icon: "synonym", keywords: "more forceful" },
  { id: "synonym-weaker", label: "Weaker synonyms", group: "Writing help", icon: "synonym", keywords: "more measured softer" },
  { id: "antonym", label: "Antonyms", group: "Writing help", icon: "synonym", keywords: "opposite" },
  { id: "next", label: "What next: three directions", group: "Writing help", icon: "next", keywords: "stuck idea direction" },
  { id: "opener", label: "Sentence openers", group: "Writing help", icon: "opener", keywords: "start sentence begin" },
  { id: "cite", label: "Cite a source or quote", group: "Writing help", icon: "cite", keywords: "citation reference mla apa chicago parenthetical" },
  { id: "revise", label: "Revise: check style and flow", group: "Writing help", icon: "revise", keywords: "edit wordy passive repeated long sentences readability clarity" },
  { id: "read-aloud", label: "Read aloud from the cursor", group: "Writing help", icon: "speak", keywords: "listen speak voice hear proofread" },
  { id: "chat", label: "Chat about this paper", group: "Writing help", icon: "chat", keywords: "ask feedback ai claude" },

  { id: "setup", label: "Paper setup: assignment, thesis, points", group: "Your paper", icon: "setup", keywords: "edit thesis outline rubric premise events" },
  { id: "mode", label: "Kind of writing: essay, report, story, freeform", group: "Your paper", icon: "setup", keywords: "mode features turn on off fiction creative scientific narrative journal parts" },
  { id: "plan-import", label: "Bring in a plan from another AI", group: "Your paper", icon: "open", keywords: "import upload chatgpt claude gemini prompt outline thesis" },
  { id: "plan", label: "Paragraph plan", group: "Your paper", icon: "plan", keywords: "outline structure sections titles scenes" },
  { id: "plan-titles", label: "Add the plan's section titles to the page", group: "Your paper", icon: "heading", keywords: "headings insert structure" },
  { id: "sources", label: "Sources", group: "Your paper", icon: "sources", keywords: "reading pdf articles citations" },
  { id: "paper-format", label: "Paper format: MLA, APA or Chicago", group: "Your paper", icon: "format", keywords: "title page heading page numbers header name class style" },
  { id: "outline", label: "Outline: jump around the paper", group: "Your paper", icon: "outline", keywords: "headings structure navigate" },
  { id: "versions", label: "Earlier versions", group: "Your paper", icon: "history", keywords: "history restore go back compare changes undo" },
  { id: "save-version", label: "Save this version", group: "Your paper", icon: "history", keywords: "snapshot history draft name" },
  { id: "panel", label: "Show or hide the side panel", group: "Your paper", icon: "panel", keywords: "requirements progress" },
  { id: "panel-arrange", label: "Arrange the side panel", group: "Your paper", icon: "panel", keywords: "reorder order move hide sections" },
  { id: "kinds", label: "Defaults for each kind of writing", group: "Your paper", icon: "settings", keywords: "essay report story freeform settings look font" },
  { id: "documents", label: "Switch paper", group: "Your paper", icon: "papers", keywords: "documents open" },
  { id: "home", label: "All papers (Home)", group: "Your paper", icon: "papers", keywords: "list delete manage" },
  { id: "open-file", label: "Open a Word, Markdown or text file", group: "Your paper", icon: "open", keywords: "import docx upload" },
  { id: "new", label: "New paper", group: "Your paper", icon: "plus", keywords: "create start" },
  { id: "find", label: "Find", group: "Your paper", icon: "find", keywords: "search" },
  { id: "replace", label: "Find and replace", group: "Your paper", icon: "replace", keywords: "search" },

  { id: "bold", label: "Bold", group: "Format", icon: "bold" },
  { id: "italic", label: "Italic", group: "Format", icon: "italic", keywords: "emphasis title" },
  { id: "underline", label: "Underline", group: "Format", icon: "underline" },
  { id: "strike", label: "Strikethrough", group: "Format", icon: "strike", keywords: "cross out" },
  { id: "superscript", label: "Superscript", group: "Format", icon: "superscript", keywords: "exponent footnote" },
  { id: "subscript", label: "Subscript", group: "Format", icon: "subscript", keywords: "chemistry" },
  { id: "size-up", label: "Bigger text", group: "Format", icon: "plus", keywords: "font size increase larger" },
  { id: "size-down", label: "Smaller text", group: "Format", icon: "minus", keywords: "font size decrease" },
  { id: "clear-format", label: "Clear formatting", group: "Format", icon: "clearFormat", keywords: "remove plain reset" },
  { id: "bullet-list", label: "Bulleted list", group: "Format", icon: "listBullet", keywords: "bullet points unordered" },
  { id: "ordered-list", label: "Numbered list", group: "Format", icon: "listNumber", keywords: "numbers ordered steps" },
  { id: "task-list", label: "Checklist", group: "Format", icon: "listCheck", keywords: "todo tasks checkbox" },
  { id: "indent", label: "Indent more", group: "Format", icon: "indent", keywords: "tab nest" },
  { id: "outdent", label: "Indent less", group: "Format", icon: "outdent", keywords: "unindent" },
  { id: "align-left", label: "Align left", group: "Format", icon: "alignLeft" },
  { id: "align-center", label: "Centre", group: "Format", icon: "alignCenter", keywords: "center align middle" },
  { id: "align-right", label: "Align right", group: "Format", icon: "alignRight" },
  { id: "align-justify", label: "Justify", group: "Format", icon: "alignJustify", keywords: "align both" },
  { id: "quote", label: "Quote", group: "Format", icon: "quote", keywords: "blockquote block indent" },
  { id: "h1", label: "Title (Heading 1)", group: "Format", icon: "heading" },
  { id: "h2", label: "Heading 2", group: "Format", icon: "heading" },
  { id: "h3", label: "Heading 3", group: "Format", icon: "heading" },
  { id: "paragraph", label: "Normal text", group: "Format", icon: "file" },
  { id: "undo", label: "Undo", group: "Format", icon: "undo" },
  { id: "redo", label: "Redo", group: "Format", icon: "redo" },

  { id: "works-cited", label: "Works Cited or References list", group: "Insert", icon: "works", keywords: "bibliography sources citations" },
  { id: "link", label: "Link", group: "Insert", icon: "link", keywords: "hyperlink url web address" },
  { id: "unlink", label: "Remove link", group: "Insert", icon: "unlink" },
  { id: "image", label: "Picture", group: "Insert", icon: "image", keywords: "image photo figure" },
  { id: "table-insert", label: "Table", group: "Insert", icon: "table", keywords: "grid rows columns" },
  { id: "hr", label: "Horizontal line", group: "Insert", icon: "hr", keywords: "divider rule separator" },
  { id: "page-break", label: "Page break", group: "Insert", icon: "pageBreak", keywords: "new page" },
  { id: "table-row-above", label: "Table: row above", group: "Insert", icon: "table" },
  { id: "table-row-below", label: "Table: row below", group: "Insert", icon: "table" },
  { id: "table-col-left", label: "Table: column left", group: "Insert", icon: "table" },
  { id: "table-col-right", label: "Table: column right", group: "Insert", icon: "table" },
  { id: "table-row-delete", label: "Table: delete row", group: "Insert", icon: "table" },
  { id: "table-col-delete", label: "Table: delete column", group: "Insert", icon: "table" },
  { id: "table-header", label: "Table: header row on or off", group: "Insert", icon: "table" },
  { id: "table-delete", label: "Table: delete table", group: "Insert", icon: "table" },

  { id: "check-next", label: "Next spelling or grammar issue", group: "Your paper", icon: "spell", keywords: "spell check proofread typo" },
  { id: "check-toggle", label: "Check spelling and grammar on or off", group: "Your paper", icon: "spell", keywords: "spell check proofread" },
  { id: "proof-suggest", label: "AI proofreading: suggest fixes", group: "Writing help", icon: "spell", keywords: "grammar check claude automatic proactive" },
  { id: "proof-fix", label: "AI proofreading: fix clear mistakes as I write", group: "Writing help", icon: "spell", keywords: "grammar autocorrect automatic proactive claude" },
  { id: "proof-off", label: "AI proofreading: off", group: "Writing help", icon: "spell", keywords: "grammar stop disable" },
  { id: "proof-fix-all", label: "Fix every clear mistake the AI found", group: "Writing help", icon: "check", keywords: "grammar proofreading accept all" },
  { id: "check-settings", label: "Spelling language and dictionary", group: "Your paper", icon: "spell", keywords: "british american words" },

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

  { id: "inky", label: "Ask Inky, your assistant", group: "App", icon: "spark", keywords: "help assistant ai how settings find paper" },
  { id: "inky-look", label: "Inky's name and looks", group: "App", icon: "spark", keywords: "rename restyle color ink glasses hat animations hide character buddy" },
  { id: "requests", label: "Request a feature or report a problem", group: "App", icon: "edit", keywords: "idea wish suggest feedback bug issue missing" },
  { id: "palette", label: "Command palette", group: "App", icon: "command", keywords: "search actions" },
  { id: "settings", label: "Settings", group: "App", icon: "settings", keywords: "preferences options keys" },
  { id: "ai-key", label: "AI provider and API key", group: "App", icon: "settings", keywords: "anthropic claude openai gpt chatgpt google gemini grok xai mistral deepseek openrouter ollama key demo model" },
  { id: "shortcuts", label: "Guide and keyboard shortcuts", group: "App", icon: "keyboard", keywords: "help how keys" },
  { id: "tour", label: "Show me around", group: "App", icon: "spark", keywords: "inky tour walkthrough tutorial introduction guide start learn features" },
  { id: "account", label: "Your account", group: "App", icon: "account", keywords: "sign in out log login sync password devices website" },
  { id: "online", label: "Put papers online, or take them off", group: "App", icon: "account", keywords: "upload share sync website cloud sources private only this computer" },
  { id: "usage", label: "Token usage", group: "App", icon: "stats", keywords: "ai tokens cost spend how much count feature share" },
  { id: "updates", label: "Check for updates", group: "App", icon: "update", keywords: "version upgrade new" },
];

/** The website is always the newest version, and everything on it is online. */
export const ACTIONS = import.meta.env.MODE === "site" ? ALL.filter((a) => a.id !== "updates" && a.id !== "online") : ALL;

/** What also works on Home, with no paper open. */
export const NEEDS_NO_PAPER = new Set<ActionId>(["new", "home", "open-file", "backup", "theme-light", "theme-dark", "theme-system", "update-now", "settings", "ai-key", "account", "online", "usage", "updates", "check-settings", "shortcuts", "tour", "kinds", "panel-arrange", "inky", "inky-look", "requests"]);

export const ACTION_BY_ID = Object.fromEntries(ALL.map((a) => [a.id, a])) as Record<ActionId, ActionDef>;

/** The keys for an action, for tooltips, the palette and the guide; "" if it has none. */
export function keysFor(id: ActionId, s: Settings): string {
  const t = s.trigger;
  switch (id) {
    case "inky":
      return `${MOD}+J`;
    case "synonym":
    case "antonym":
    case "next":
    case "opener":
    case "chat":
    case "setup":
    case "plan":
    case "sources":
    case "cite":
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
    case "open-file":
      return `${MOD}+O`;
    case "find":
      return `${MOD}+F`;
    case "replace":
      return IS_MAC ? "⌘+⌥+F" : "Ctrl+H";
    case "palette":
      return `${MOD}+/`;
    case "link":
      return `${MOD}+K`;
    case "underline":
      return `${MOD}+U`;
    case "strike":
      return `${MOD}+Shift+S`;
    case "superscript":
      return `${MOD}+.`;
    case "size-up":
      return `${MOD}+Shift+>`;
    case "size-down":
      return `${MOD}+Shift+<`;
    case "clear-format":
      return `${MOD}+\\`;
    case "bullet-list":
      return `${MOD}+Shift+8`;
    case "ordered-list":
      return `${MOD}+Shift+7`;
    case "task-list":
      return `${MOD}+Shift+9`;
    case "quote":
      return `${MOD}+Shift+B`;
    case "indent":
      return "Tab";
    case "outdent":
      return "Shift+Tab";
    case "align-left":
      return `${MOD}+Shift+L`;
    case "align-center":
      return `${MOD}+Shift+E`;
    case "align-right":
      return `${MOD}+Shift+R`;
    case "align-justify":
      return `${MOD}+Shift+J`;
    case "page-break":
      return `${MOD}+Enter`;
    case "check-next":
      return "F7";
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

/** Every command and its keys, a line each, for the AI. The ones it can run show their id. */
export const commandLines = (s: Settings, canRun?: (id: string) => boolean) =>
  ACTIONS.filter((a) => a.id !== "synonym-stronger" && a.id !== "synonym-weaker").map((a) => {
    const keys = keysFor(a.id, s);
    return `- ${canRun?.(a.id) ? `[${a.id}] ` : ""}${named(a.label)}${keys ? `: ${keys}` : ""}`;
  });

/** Does the palette's query match this action? Every word must appear somewhere. */
export function matches(a: ActionDef, query: string): boolean {
  const hay = `${named(a.label)} ${a.label} ${a.group} ${a.keywords ?? ""}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}
