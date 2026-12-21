// The formatting row under the toolbar, as in Word and Google Docs: undo,
// text style, font, size, bold / italic / underline / strikethrough, colours,
// link, picture, table, alignment, lists, indents, line spacing, and the
// spelling and grammar check. Clicking keeps the cursor where it was.

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useEditorState, type Editor } from "@tiptap/react";
import type { Settings } from "../types";
import { ACTION_BY_ID, keysFor, MOD, type ActionId } from "../lib/actions";
import { fontOf, SPACINGS, type View } from "../lib/view";
import { BASE_PT, chainNow, FONTS, fontCss, formatState, HIGHLIGHTS, MAX_PT, MIN_PT, SIZES, TEXT_COLORS, type Align } from "../editor/formatting";
import type { CheckStatus } from "../lib/checker";
import { Icon, type IconName } from "./Icon";
import { MenuButton, PopoverButton, type MenuItem } from "./Menu";

const keepFocus = (e: MouseEvent) => e.preventDefault();

const ALIGN_ICON: Record<Align, IconName> = { left: "alignLeft", center: "alignCenter", right: "alignRight", justify: "alignJustify" };

export function FormatBar({
  editor,
  view,
  settings,
  issues,
  checkStatus,
  clear,
  proofStatus,
  onAction,
  onView,
}: {
  editor: Editor | null;
  view: View;
  settings: Settings;
  /** Spelling and grammar problems in the draft now. */
  issues: number;
  checkStatus: CheckStatus;
  /** How many of the AI's fixes are beyond doubt. */
  clear: number;
  proofStatus: "idle" | "reading" | "failed";
  onAction: (id: ActionId) => void;
  onView: (patch: Partial<View>) => void;
}) {
  const f = useEditorState({ editor, selector: ({ editor: e }) => (e ? formatState(e) : null) });
  const chain = () => (editor ? chainNow(editor) : undefined);

  const tip = (id: ActionId) => {
    const k = keysFor(id, settings);
    return k ? `${ACTION_BY_ID[id].label}  (${k})` : ACTION_BY_ID[id].label;
  };
  const btn = (id: ActionId, icon: IconName, on?: boolean, disabled?: boolean) => (
    <button
      type="button"
      className={`tb-btn${on ? " on" : ""}`}
      title={tip(id)}
      aria-label={ACTION_BY_ID[id].label}
      aria-pressed={on === undefined ? undefined : on}
      disabled={disabled}
      onMouseDown={keepFocus}
      onClick={() => onAction(id)}
      data-testid={`tb-${id}`}
    >
      <Icon name={icon} />
    </button>
  );

  const paperFont = fontOf(view.font);
  const fontLabel = f?.font ?? paperFont.label;
  const fontItems: MenuItem[] = [
    {
      label: `${paperFont.label} (the paper's font)`,
      checked: !f?.font,
      style: { fontFamily: paperFont.css },
      onSelect: () => chain()?.unsetFont().run(),
      testId: "font-default",
    },
    { kind: "separator" },
    ...(f?.font && !FONTS.some((x) => x.name === f.font)
      ? [{ label: f.font, checked: true, style: { fontFamily: fontCss(f.font) }, onSelect: () => undefined } as MenuItem]
      : []),
    ...FONTS.map(
      (x): MenuItem => ({
        label: x.name,
        checked: f?.font === x.name,
        style: { fontFamily: x.css },
        onSelect: () => chain()?.setFont(x.name).run(),
        testId: `font-${x.name.replace(/\s+/g, "-").toLowerCase()}`,
      }),
    ),
  ];

  const headingLabel = ["Normal text", "Title", "Heading", "Subheading"][f?.level ?? 0];
  const styleItems: MenuItem[] = [
    { label: "Normal text", checked: f?.level === 0, shortcut: keysFor("paragraph", settings), onSelect: () => onAction("paragraph") },
    { label: "Title (Heading 1)", checked: f?.level === 1, shortcut: keysFor("h1", settings), onSelect: () => onAction("h1"), style: { fontWeight: 700, fontSize: "1.15em" } },
    { label: "Heading 2", checked: f?.level === 2, shortcut: keysFor("h2", settings), onSelect: () => onAction("h2"), style: { fontWeight: 700, fontSize: "1.05em" } },
    { label: "Heading 3", checked: f?.level === 3, shortcut: keysFor("h3", settings), onSelect: () => onAction("h3"), style: { fontWeight: 700 } },
    { kind: "separator" },
    { label: "Picture…", icon: "image", onSelect: () => onAction("image"), testId: "fmt-image" },
    { label: "Quote", icon: "quote", checked: f?.quote, shortcut: keysFor("quote", settings), onSelect: () => onAction("quote") },
  ];

  const alignItems: MenuItem[] = (["left", "center", "right", "justify"] as Align[]).map((a) => ({
    label: ACTION_BY_ID[`align-${a}`].label,
    icon: ALIGN_ICON[a],
    checked: f?.align === a,
    shortcut: keysFor(`align-${a}`, settings),
    onSelect: () => onAction(`align-${a}`),
    testId: `align-${a}`,
  }));

  const moreItems: MenuItem[] = [
    { label: "Bulleted list", icon: "listBullet", checked: !!f?.bullet, shortcut: keysFor("bullet-list", settings), onSelect: () => onAction("bullet-list") },
    { label: "Numbered list", icon: "listNumber", checked: !!f?.ordered, shortcut: keysFor("ordered-list", settings), onSelect: () => onAction("ordered-list") },
    { label: "Checklist", icon: "listCheck", checked: !!f?.task, shortcut: keysFor("task-list", settings), onSelect: () => onAction("task-list") },
    { label: "Indent less", icon: "outdent", shortcut: keysFor("outdent", settings), onSelect: () => onAction("outdent") },
    { label: "Indent more", icon: "indent", shortcut: keysFor("indent", settings), onSelect: () => onAction("indent") },
    { kind: "separator" },
    { label: "Strikethrough", icon: "strike", checked: !!f?.strike, shortcut: keysFor("strike", settings), onSelect: () => onAction("strike") },
    { label: "Superscript", icon: "superscript", checked: !!f?.superscript, shortcut: keysFor("superscript", settings), onSelect: () => onAction("superscript"), testId: "fmt-superscript" },
    { label: "Subscript", icon: "subscript", checked: !!f?.subscript, onSelect: () => onAction("subscript"), testId: "fmt-subscript" },
    { kind: "separator" },
    { label: "Quote", icon: "quote", checked: !!f?.quote, shortcut: keysFor("quote", settings), onSelect: () => onAction("quote") },
    { label: "Horizontal line", icon: "hr", onSelect: () => onAction("hr"), testId: "fmt-hr" },
    { label: "Page break", icon: "pageBreak", shortcut: keysFor("page-break", settings), onSelect: () => onAction("page-break"), testId: "fmt-page-break" },
    { kind: "separator" },
    { label: "Clear formatting", icon: "clearFormat", shortcut: keysFor("clear-format", settings), onSelect: () => onAction("clear-format"), testId: "fmt-clear" },
  ];

  const spacingItems: MenuItem[] = [
    { kind: "label", label: "Line spacing (whole paper)" },
    ...SPACINGS.map(
      (s): MenuItem => ({
        label: s.label,
        checked: view.spacing === s.id,
        onSelect: () => onView({ spacing: s.id }),
        testId: `spacing-${s.id}`,
      }),
    ),
    { kind: "separator" },
    {
      label: "Indent the first line of every paragraph",
      checked: view.indentAll,
      onSelect: () => onView({ indentAll: !view.indentAll }),
    },
  ];

  const anyCheck = view.check || view.aiCheck !== "off";
  const checkText = !anyCheck ? "Off" : !view.check ? String(issues) : checkStatus === "loading" ? "…" : checkStatus === "failed" ? "!" : String(issues);
  const checkItems: MenuItem[] = [
    { label: "Go to the next issue", icon: "next", shortcut: "F7", disabled: !anyCheck || !issues, onSelect: () => onAction("check-next"), testId: "check-next" },
    { kind: "separator" },
    { label: "Check spelling and grammar", checked: view.check, onSelect: () => onAction("check-toggle"), testId: "check-toggle" },
    { kind: "separator" },
    { kind: "label", label: proofStatus === "failed" ? "AI proofreading (no answer; trying again soon)" : proofStatus === "reading" ? "AI proofreading (reading…)" : "AI proofreading" },
    { label: "Off", checked: view.aiCheck === "off", onSelect: () => onAction("proof-off"), testId: "proof-off" },
    { label: "Suggest fixes", checked: view.aiCheck === "suggest", onSelect: () => onAction("proof-suggest"), testId: "proof-suggest" },
    { label: "Fix clear mistakes as I write", checked: view.aiCheck === "fix", onSelect: () => onAction("proof-fix"), testId: "proof-fix" },
    ...(clear ? [{ label: `Fix the ${clear} clear one${clear === 1 ? "" : "s"} now`, icon: "check" as const, onSelect: () => onAction("proof-fix-all"), testId: "proof-fix-all" }] : []),
    { kind: "separator" },
    { label: "Language and dictionary…", icon: "settings", onSelect: () => onAction("check-settings") },
  ];
  const checkLabel = !anyCheck
    ? "Spelling and grammar: off"
    : view.check && checkStatus === "failed"
      ? "The spelling and grammar check couldn't start here; the browser's own spelling check is on instead"
      : `Spelling and grammar: ${issues} issue${issues === 1 ? "" : "s"}`;

  return (
    <div className="formatbar" role="toolbar" aria-label="Formatting" data-testid="formatbar">
      <Group>
        {btn("undo", "undo", undefined, !f?.undo)}
        {btn("redo", "redo", undefined, !f?.redo)}
      </Group>
      <Group>
        <MenuButton label={`Text style: ${headingLabel}`} text={headingLabel} items={styleItems} align="left" testId="tb-style" className="fb-style" />
        <MenuButton label={`Font: ${fontLabel}`} text={fontLabel} items={fontItems} align="left" testId="fb-font" className="fb-font" />
        <SizeBox
          size={f?.size ?? null}
          onSet={(pt) => (pt === BASE_PT ? chain()?.unsetSize().run() : chain()?.setSize(pt).run())}
          onStep={(dir) => onAction(dir > 0 ? "size-up" : "size-down")}
        />
      </Group>
      <Group>
        {btn("bold", "bold", !!f?.bold)}
        {btn("italic", "italic", !!f?.italic)}
        {btn("underline", "underline", !!f?.underline)}
        <PopoverButton
          label="Text colour"
          icon="textColor"
          testId="fb-color"
          className="fb-swatch-btn"
          extra={<span className="fb-swatch-bar" style={{ background: f?.color ?? "var(--ink)" }} />}
        >
          {(close) => (
            <Swatches
              title="Text colour"
              none="Automatic"
              colors={TEXT_COLORS}
              current={f?.color ?? null}
              text
              onPick={(c) => {
                if (c) chain()?.setTextColor(c).run();
                else chain()?.unsetTextColor().run();
                close();
              }}
            />
          )}
        </PopoverButton>
        <PopoverButton
          label="Highlight"
          icon="highlight"
          testId="fb-highlight"
          className="fb-swatch-btn"
          extra={<span className="fb-swatch-bar" style={{ background: f?.highlight ?? "transparent" }} />}
        >
          {(close) => (
            <Swatches
              title="Highlight"
              none="None"
              colors={HIGHLIGHTS}
              current={f?.highlight ?? null}
              onPick={(c) => {
                if (c) chain()?.setHighlight({ color: c }).run();
                else chain()?.unsetHighlight().run();
                close();
              }}
            />
          )}
        </PopoverButton>
      </Group>
      <Group>
        {btn("link", "link", f?.link != null)}
        {btn("image", "image")}
        <PopoverButton label={f?.table ? "Table" : "Insert a table"} icon="table" testId="fb-table" className={f?.table ? "on" : undefined}>
          {(close) => (f?.table ? <TableMenu onAction={(id) => (onAction(id), close())} /> : <TableGrid onPick={(rows, cols) => {
            chain()?.insertTable({ rows, cols, withHeaderRow: rows > 1 }).run();
            close();
          }} />)}
        </PopoverButton>
      </Group>
      <Group>
        <MenuButton label={`Align: ${f?.align ?? "left"}`} icon={ALIGN_ICON[f?.align ?? "left"]} items={alignItems} align="left" testId="fb-align" />
        <MenuButton label="Line spacing" icon="spacing" items={spacingItems} align="left" testId="fb-spacing" />
        {btn("bullet-list", "listBullet", !!f?.bullet)}
        {btn("ordered-list", "listNumber", !!f?.ordered)}
        {btn("task-list", "listCheck", !!f?.task)}
        {btn("outdent", "outdent")}
        {btn("indent", "indent")}
      </Group>
      <Group>
        {btn("clear-format", "clearFormat")}
        <MenuButton label="More formatting" icon="more" items={moreItems} align="left" testId="fb-more" chevron={false} />
      </Group>
      <span className="fb-grow" />
      <MenuButton
        label={checkLabel}
        icon="spell"
        text={checkText}
        items={checkItems}
        testId="fb-check"
        className={`fb-check${anyCheck && issues ? " has-issues" : ""}${!anyCheck ? " off" : ""}`}
      />
    </div>
  );
}

function Group({ children }: { children: ReactNode }) {
  return <div className="fb-group">{children}</div>;
}

/** The size box: minus, the size in points (type one, or pick from the list), plus. */
function SizeBox({ size, onSet, onStep }: { size: number | null; onSet: (pt: number) => void; onStep: (dir: 1 | -1) => void }) {
  const [text, setText] = useState(size == null ? "" : String(size));
  const [open, setOpen] = useState(false);
  const editing = useRef(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!editing.current) setText(size == null ? "" : String(size));
  }, [size]);
  const apply = (raw: string) => {
    const n = Number(raw.replace(",", "."));
    if (Number.isFinite(n) && n >= MIN_PT && n <= MAX_PT) onSet(Math.round(n * 2) / 2);
    else setText(size == null ? "" : String(size));
    editing.current = false;
    setOpen(false);
  };
  return (
    <div className="fb-size">
      <button type="button" className="tb-btn fb-size-step" title={`Smaller  (${MOD}+Shift+<)`} aria-label="Smaller text" onMouseDown={keepFocus} onClick={() => onStep(-1)} data-testid="fb-size-down">
        <Icon name="minus" size={16} />
      </button>
      <div className="menu-wrap">
        <input
          ref={input}
          className="fb-size-input"
          value={text}
          inputMode="decimal"
          aria-label="Text size in points"
          title="Text size (points)"
          data-testid="fb-size"
          onFocus={(e) => {
            editing.current = true;
            setOpen(true);
            e.target.select();
          }}
          onBlur={() => {
            editing.current = false;
            setOpen(false);
            setText(size == null ? "" : String(size));
          }}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              apply(text);
            } else if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              editing.current = false;
              setOpen(false);
              setText(size == null ? "" : String(size));
              input.current?.blur();
            } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
              e.preventDefault();
              onStep(e.key === "ArrowUp" ? 1 : -1);
            }
          }}
        />
        {open && (
          <div className="menu menu-left fb-size-list" role="listbox" aria-label="Sizes">
            {SIZES.map((s) => (
              <button
                key={s}
                type="button"
                role="option"
                aria-selected={s === size}
                className={`menu-item${s === size ? " checked" : ""}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  editing.current = false;
                  setOpen(false);
                  onSet(s);
                }}
              >
                {s}
              </button>
            ))}
          </div>
        )}
      </div>
      <button type="button" className="tb-btn fb-size-step" title={`Bigger  (${MOD}+Shift+>)`} aria-label="Bigger text" onMouseDown={keepFocus} onClick={() => onStep(1)} data-testid="fb-size-up">
        <Icon name="plus" size={16} />
      </button>
    </div>
  );
}

function Swatches({
  title,
  none,
  colors,
  current,
  text,
  onPick,
}: {
  title: string;
  none: string;
  colors: { name: string; value: string }[];
  current: string | null;
  text?: boolean;
  onPick: (c: string | null) => void;
}) {
  return (
    <div className="swatches">
      <div className="menu-label">{title}</div>
      <button type="button" className={`menu-item${!current ? " checked" : ""}`} onClick={() => onPick(null)} data-testid="swatch-none">
        <span className="menu-icon">{!current ? <Icon name="check" size={16} /> : <span className="swatch swatch-none" />}</span>
        <span className="menu-text">{none}</span>
      </button>
      <div className="swatch-grid">
        {colors.map((c) => (
          <button
            key={c.value}
            type="button"
            className={`swatch${current?.toLowerCase() === c.value ? " on" : ""}${text ? " swatch-text" : ""}`}
            style={{ background: c.value }}
            title={c.name}
            aria-label={c.name}
            onClick={() => onPick(c.value)}
            data-testid="swatch"
          />
        ))}
      </div>
      <label className="swatch-custom">
        <span>Other colour</span>
        <input type="color" defaultValue={current ?? (text ? "#1f5fbf" : "#fff176")} onChange={(e) => onPick(e.target.value)} />
      </label>
    </div>
  );
}

/** Hover to choose a size, click to put the table in. */
function TableGrid({ onPick }: { onPick: (rows: number, cols: number) => void }) {
  const [at, setAt] = useState({ r: 2, c: 3 });
  const ROWS = 8;
  const COLS = 8;
  return (
    <div className="table-grid-wrap">
      <div className="menu-label">Insert a table</div>
      <div className="table-grid" role="grid" aria-label="Table size" onMouseLeave={() => setAt({ r: 2, c: 3 })}>
        {Array.from({ length: ROWS }, (_, r) =>
          Array.from({ length: COLS }, (_, c) => (
            <button
              key={`${r}-${c}`}
              type="button"
              className={`table-cell${r <= at.r && c <= at.c ? " on" : ""}`}
              aria-label={`${r + 1} by ${c + 1}`}
              onMouseEnter={() => setAt({ r, c })}
              onFocus={() => setAt({ r, c })}
              onClick={() => onPick(r + 1, c + 1)}
              data-testid={`table-cell-${r + 1}-${c + 1}`}
            />
          )),
        )}
      </div>
      <div className="table-grid-size">
        {at.r + 1} × {at.c + 1}
      </div>
    </div>
  );
}

function TableMenu({ onAction }: { onAction: (id: ActionId) => void }) {
  const items: [ActionId, string][] = [
    ["table-row-above", "Row above"],
    ["table-row-below", "Row below"],
    ["table-col-left", "Column left"],
    ["table-col-right", "Column right"],
  ];
  const del: [ActionId, string][] = [
    ["table-row-delete", "Delete row"],
    ["table-col-delete", "Delete column"],
    ["table-delete", "Delete table"],
  ];
  const item = ([id, label]: [ActionId, string]) => (
    <button key={id} type="button" className="menu-item" onClick={() => onAction(id)} data-testid={id}>
      <span className="menu-icon" />
      <span className="menu-text">{label}</span>
    </button>
  );
  return (
    <div className="table-menu">
      <div className="menu-label">Insert</div>
      {items.map(item)}
      <div className="menu-sep" />
      {item(["table-header", "Header row on or off"])}
      <div className="menu-sep" />
      {del.map(item)}
    </div>
  );
}
