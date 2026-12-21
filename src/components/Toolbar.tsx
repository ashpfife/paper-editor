// The bar along the top: your papers on the left, formatting in the middle,
// the writing helpers and tools on the right. Every button names its keys in
// its tooltip, so the keyboard is easy to learn from here. Clicking a button
// keeps the cursor where it was in the draft.

import type { MouseEvent, ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import type { Settings } from "../types";
import { ACTION_BY_ID, keysFor, MOD, type ActionId } from "../lib/actions";
import { Icon, Mark, type IconName } from "./Icon";
import { MenuButton, type MenuItem } from "./Menu";

const keepFocus = (e: MouseEvent) => e.preventDefault();

export function Toolbar({
  editor,
  title,
  saved,
  settings,
  panelOpen,
  chatOpen,
  updateReady,
  desktop,
  onAction,
}: {
  editor: Editor | null;
  title: string;
  saved: boolean;
  settings: Settings;
  panelOpen: boolean;
  chatOpen: boolean;
  /** A new version is out: show the update button. */
  updateReady: string | null;
  desktop: boolean;
  onAction: (id: ActionId) => void;
}) {
  const fmt = useEditorState({
    editor,
    selector: ({ editor: e }) =>
      e
        ? {
            bold: e.isActive("bold"),
            italic: e.isActive("italic"),
            level: ([1, 2, 3] as const).find((l) => e.isActive("heading", { level: l })) ?? 0,
            undo: e.can().undo(),
            redo: e.can().redo(),
          }
        : null,
  });

  const tip = (id: ActionId, label = ACTION_BY_ID[id].label) => {
    const k = keysFor(id, settings);
    return k ? `${label}  (${k})` : label;
  };
  const btn = (id: ActionId, icon: IconName, opts: { text?: string; on?: boolean; disabled?: boolean; label?: string; testId?: string; extra?: ReactNode } = {}) => (
    <button
      type="button"
      className={`tb-btn${opts.on ? " on" : ""}${opts.text ? " has-text" : ""}`}
      title={tip(id, opts.label)}
      aria-label={opts.label ?? ACTION_BY_ID[id].label}
      aria-pressed={opts.on === undefined ? undefined : opts.on}
      disabled={opts.disabled}
      onMouseDown={keepFocus}
      onClick={() => onAction(id)}
      data-testid={opts.testId ?? `tb-${id}`}
    >
      <Icon name={icon} />
      {opts.text && <span className="tb-text">{opts.text}</span>}
      {opts.extra}
    </button>
  );

  const headingLabel = ["Normal text", "Title", "Heading", "Subheading"][fmt?.level ?? 0];
  const headingItems: MenuItem[] = [
    { label: "Normal text", icon: "file", shortcut: keysFor("paragraph", settings), onSelect: () => onAction("paragraph") },
    { label: "Title (Heading 1)", icon: "heading", shortcut: keysFor("h1", settings), onSelect: () => onAction("h1") },
    { label: "Heading 2", icon: "heading", shortcut: keysFor("h2", settings), onSelect: () => onAction("h2") },
    { label: "Heading 3", icon: "heading", shortcut: keysFor("h3", settings), onSelect: () => onAction("h3") },
  ];
  const exportItems: MenuItem[] = [
    { label: "Word document (.docx)", icon: "file", onSelect: () => onAction("export-docx"), testId: "export-docx" },
    { label: desktop ? "PDF…" : "PDF (print to PDF)…", icon: "download", onSelect: () => onAction("export-pdf"), testId: "export-pdf" },
    { label: "Print…", icon: "printer", shortcut: keysFor("print", settings), onSelect: () => onAction("print") },
    { kind: "separator" },
    { label: "Copy as rich text", icon: "copy", onSelect: () => onAction("copy-rich"), testId: "export-copy" },
    { label: "Markdown (.md)", icon: "file", onSelect: () => onAction("export-md"), testId: "export-md" },
    { label: "Plain text (.txt)", icon: "file", onSelect: () => onAction("export-txt"), testId: "export-txt" },
  ];
  const moreItems: MenuItem[] = [
    { label: "Find and replace", icon: "find", shortcut: keysFor("replace", settings), onSelect: () => onAction("replace") },
    { label: "Command palette", icon: "command", shortcut: keysFor("palette", settings), onSelect: () => onAction("palette") },
    { label: "Focus mode", icon: "focus", shortcut: keysFor("focus", settings), onSelect: () => onAction("focus") },
    { kind: "separator" },
    { label: "Paper setup", icon: "setup", shortcut: keysFor("setup", settings), onSelect: () => onAction("setup") },
    { label: "New paper", icon: "plus", onSelect: () => onAction("new") },
    { label: "Back up all papers", icon: "download", onSelect: () => onAction("backup") },
    { kind: "separator" },
    { label: "Settings", icon: "settings", shortcut: keysFor("settings", settings), onSelect: () => onAction("settings"), testId: "more-settings" },
    { label: "Guide and shortcuts", icon: "keyboard", shortcut: "F1", onSelect: () => onAction("shortcuts") },
    ...(desktop ? [{ label: "Check for updates", icon: "update" as const, onSelect: () => onAction("updates") }] : []),
  ];

  return (
    <header className="toolbar" data-testid="toolbar">
      <div className="tb-group tb-start">
        <button
          type="button"
          className="tb-btn tb-home"
          title={`All your papers  (${MOD}+Shift+H)`}
          aria-label="All papers"
          onMouseDown={keepFocus}
          onClick={() => onAction("home")}
          data-testid="go-home"
        >
          <Mark size={22} />
        </button>
        <div className="tb-title" title={title}>
          <span className="tb-title-text" data-testid="tb-title">{title || "Untitled"}</span>
          <span className={`tb-saved${saved ? "" : " dirty"}`} aria-live="polite">
            {saved ? "Saved" : "Saving…"}
          </span>
        </div>
      </div>

      <div className="tb-group tb-format" aria-label="Formatting">
        {btn("undo", "undo", { disabled: !fmt?.undo })}
        {btn("redo", "redo", { disabled: !fmt?.redo })}
        <span className="tb-sep" />
        <MenuButton label={`Text style: ${headingLabel}`} icon="heading" text={headingLabel} items={headingItems} align="left" testId="tb-style" />
        {btn("bold", "bold", { on: !!fmt?.bold })}
        {btn("italic", "italic", { on: !!fmt?.italic })}
      </div>

      <div className="tb-group tb-help" aria-label="Writing help">
        {btn("synonym", "synonym", { text: "Synonyms" })}
        {btn("next", "next", { text: "What next" })}
        {btn("opener", "opener", { text: "Openers" })}
        <span className="tb-sep" />
        {btn("plan", "plan", { text: "Plan" })}
        {btn("sources", "sources", { text: "Sources" })}
        {btn("chat", "chat", { text: "Chat", on: chatOpen })}
      </div>

      <div className="tb-group tb-end">
        {updateReady &&
          btn("updates", "update", {
            text: "Update",
            label: `Inkling ${updateReady} is ready: update now`,
            testId: "tb-update",
          })}
        <MenuButton label="Export, download or print" icon="export" text="Export" items={exportItems} testId="tb-export" />
        {btn("panel", "panel", { on: panelOpen, label: "Side panel" })}
        <MenuButton label="More" icon="more" items={moreItems} testId="tb-more" />
      </div>
    </header>
  );
}
