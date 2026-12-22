// A small dropdown menu for the toolbar: opens below its button, arrow keys
// move, Enter picks, Esc or a click elsewhere closes. Clicking an item keeps
// the cursor in the draft.

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export type MenuItem =
  | {
      kind?: "item";
      label: string;
      icon?: IconName;
      shortcut?: string;
      /** A word at the end of the row, like a shortcut. */
      hint?: string;
      onSelect: () => void;
      disabled?: boolean;
      testId?: string;
      /** Shows a tick: the current choice. */
      checked?: boolean;
      /** For the label (a font menu shows each font in itself). */
      style?: CSSProperties;
    }
  | { kind: "separator" }
  | { kind: "label"; label: string };

export function MenuButton({
  label,
  icon,
  text,
  items,
  testId,
  align = "right",
  className,
  chevron = true,
}: {
  /** Tooltip and accessible name. */
  label: string;
  icon?: IconName;
  /** Shown beside the icon when there's room. */
  text?: string;
  items: MenuItem[];
  testId?: string;
  align?: "left" | "right";
  className?: string;
  chevron?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(-1);
  const wrap = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const pickable = items.map((it, i) => ((it.kind ?? "item") === "item" && !(it as { disabled?: boolean }).disabled ? i : -1)).filter((i) => i >= 0);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    // The window it's in: the chat and side panel can have their own.
    const w = wrap.current?.ownerDocument.defaultView ?? window;
    w.addEventListener("mousedown", onDown, true);
    return () => w.removeEventListener("mousedown", onDown, true);
  }, [open]);
  useLayoutEffect(() => {
    if (open) listRef.current?.focus();
  }, [open]);

  const pick = (i: number) => {
    const it = items[i];
    if (!it || (it.kind ?? "item") !== "item") return;
    setOpen(false);
    (it as { onSelect: () => void }).onSelect();
  };

  return (
    <div className="menu-wrap" ref={wrap}>
      <button
        type="button"
        className={`tb-btn${open ? " on" : ""}${className ? ` ${className}` : ""}`}
        title={label}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid={testId}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          setIndex(-1);
          setOpen((o) => !o);
        }}
      >
        {icon && <Icon name={icon} />}
        {text && <span className="tb-text">{text}</span>}
        {chevron && <Icon name="chevron" size={14} className="tb-chev" />}
      </button>
      {open && (
        <div
          ref={listRef}
          className={`menu menu-${align}`}
          role="menu"
          tabIndex={-1}
          onKeyDown={(e) => {
            const at = pickable.indexOf(index);
            if (e.key === "ArrowDown") setIndex(pickable[(at + 1) % pickable.length]);
            else if (e.key === "ArrowUp") setIndex(pickable[(at - 1 + pickable.length) % pickable.length]);
            else if (e.key === "Enter" && index >= 0) pick(index);
            else if (e.key === "Escape" || e.key === "Tab") setOpen(false);
            else return;
            e.preventDefault();
            e.stopPropagation();
          }}
        >
          {items.map((it, i): ReactNode => {
            if (it.kind === "separator") return <div key={i} className="menu-sep" role="separator" />;
            if (it.kind === "label") return <div key={i} className="menu-label">{it.label}</div>;
            return (
              <button
                key={i}
                type="button"
                role={it.checked === undefined ? "menuitem" : "menuitemradio"}
                aria-checked={it.checked}
                className={`menu-item${index === i ? " active" : ""}${it.checked ? " checked" : ""}`}
                disabled={it.disabled}
                data-testid={it.testId}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setIndex(i)}
                onClick={() => pick(i)}
              >
                <span className="menu-icon">
                  {it.checked ? <Icon name="check" size={16} /> : it.icon && <Icon name={it.icon} size={16} />}
                </span>
                <span className="menu-text" style={it.style}>
                  {it.label}
                </span>
                {(it.shortcut ?? it.hint) && <span className="menu-key">{it.shortcut ?? it.hint}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * A toolbar button with a panel of its own below it (colours, a table size).
 * The panel gets a close function; Esc or a click elsewhere closes it too.
 */
export function PopoverButton({
  label,
  icon,
  text,
  testId,
  className,
  align = "left",
  children,
  extra,
  disabled,
}: {
  label: string;
  icon?: IconName;
  text?: string;
  testId?: string;
  className?: string;
  align?: "left" | "right";
  children: (close: () => void) => ReactNode;
  /** Drawn inside the button after the icon (a colour bar). */
  extra?: ReactNode;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("mousedown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("mousedown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  return (
    <div className="menu-wrap" ref={wrap}>
      <button
        type="button"
        className={`tb-btn${open ? " on" : ""}${className ? ` ${className}` : ""}`}
        title={label}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        data-testid={testId}
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
      >
        {icon && <Icon name={icon} />}
        {text && <span className="tb-text">{text}</span>}
        {extra}
        <Icon name="chevron" size={14} className="tb-chev" />
      </button>
      {open && (
        <div className={`menu popover menu-${align}`} role="dialog" aria-label={label} onMouseDown={(e) => {
          // Keep the cursor in the draft, except in a text box.
          if (!(e.target as HTMLElement).closest("input, textarea, select")) e.preventDefault();
        }}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}
