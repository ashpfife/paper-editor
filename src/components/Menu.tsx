// A small dropdown menu for the toolbar: opens below its button, arrow keys
// move, Enter picks, Esc or a click elsewhere closes. Clicking an item keeps
// the cursor in the draft.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Icon, type IconName } from "./Icon";

export type MenuItem =
  | { kind?: "item"; label: string; icon?: IconName; shortcut?: string; onSelect: () => void; disabled?: boolean; testId?: string }
  | { kind: "separator" }
  | { kind: "label"; label: string };

export function MenuButton({
  label,
  icon,
  text,
  items,
  testId,
  align = "right",
}: {
  /** Tooltip and accessible name. */
  label: string;
  icon: IconName;
  /** Shown beside the icon when there's room. */
  text?: string;
  items: MenuItem[];
  testId?: string;
  align?: "left" | "right";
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
    window.addEventListener("mousedown", onDown, true);
    return () => window.removeEventListener("mousedown", onDown, true);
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
        className={`tb-btn${open ? " on" : ""}`}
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
        <Icon name={icon} />
        {text && <span className="tb-text">{text}</span>}
        <Icon name="chevron" size={14} className="tb-chev" />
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
                role="menuitem"
                className={`menu-item${index === i ? " active" : ""}`}
                disabled={it.disabled}
                data-testid={it.testId}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setIndex(i)}
                onClick={() => pick(i)}
              >
                <span className="menu-icon">{it.icon && <Icon name={it.icon} size={16} />}</span>
                <span className="menu-text">{it.label}</span>
                {it.shortcut && <span className="menu-key">{it.shortcut}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
