// Ctrl+/: type a few letters of anything Inkling does, Enter to do it.

import { useMemo, useRef, useState, useEffect } from "react";
import type { Settings } from "../types";
import { ACTIONS, keysFor, matches, type ActionId } from "../lib/actions";
import { useFocusTrap } from "./useFocusTrap";
import { named } from "../lib/me";
import { Icon } from "./Icon";

export function CommandPalette({
  settings,
  desktop,
  onRun,
  onClose,
}: {
  settings: Settings;
  desktop: boolean;
  onRun: (id: ActionId) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const ref = useFocusTrap<HTMLDivElement>(onClose, () => inputRef.current);
  const list = useMemo(
    () => ACTIONS.filter((a) => (desktop || !a.desktopOnly) && matches(a, query)),
    [desktop, query],
  );
  useEffect(() => setIndex(0), [query]);
  useEffect(() => {
    listRef.current?.querySelector(".active")?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const run = (id: ActionId) => {
    onClose();
    // After the palette is gone, so focus goes where the action wants it.
    requestAnimationFrame(() => onRun(id));
  };

  return (
    <div className="overlay-backdrop palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="palette" role="dialog" aria-modal="true" aria-label="Command palette" data-testid="palette">
        <div className="palette-search">
          <Icon name="search" size={18} />
          <input
            ref={inputRef}
            value={query}
            placeholder="What would you like to do?"
            aria-label="Search actions"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={list[index] ? `pal-${list[index].id}` : undefined}
            data-testid="palette-input"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") setIndex((i) => Math.min(list.length - 1, i + 1));
              else if (e.key === "ArrowUp") setIndex((i) => Math.max(0, i - 1));
              else if (e.key === "Enter" && list[index]) run(list[index].id);
              else return;
              e.preventDefault();
            }}
          />
          <kbd>Esc</kbd>
        </div>
        <ul id="palette-list" ref={listRef} role="listbox" className="palette-list">
          {list.length === 0 && <li className="palette-empty">Nothing matches “{query}”.</li>}
          {list.map((a, i) => (
            <li
              key={a.id}
              id={`pal-${a.id}`}
              role="option"
              aria-selected={i === index}
              className={`palette-item${i === index ? " active" : ""}`}
              onMouseMove={() => setIndex(i)}
              onClick={() => run(a.id)}
              data-testid="palette-item"
            >
              <span className="palette-icon">{a.icon && <Icon name={a.icon} size={16} />}</span>
              <span className="palette-label">{named(a.label)}</span>
              <span className="palette-group">{a.group}</span>
              {keysFor(a.id, settings) && <kbd className="palette-keys">{keysFor(a.id, settings)}</kbd>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
