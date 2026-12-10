import { useState } from "react";
import type { Doc } from "../types";
import { useFocusTrap } from "./useFocusTrap";

const fmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export function DocList({
  docs,
  currentId,
  onOpen,
  onNew,
  onClose,
}: {
  docs: Doc[];
  currentId: string;
  onOpen: (id: string) => void;
  onNew: () => void;
  onClose: () => void;
}) {
  // Row 0 is "New document"; start on the current doc.
  const [index, setIndex] = useState(() => Math.max(0, docs.findIndex((d) => d.id === currentId) + 1));
  const ref = useFocusTrap<HTMLDivElement>(onClose);
  const count = docs.length + 1;

  return (
    <div className="overlay-backdrop">
      <div
        ref={ref}
        className="overlay doclist"
        role="dialog"
        aria-modal="true"
        aria-label="Documents"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey)) {
            e.preventDefault();
            setIndex((i) => (i + 1) % count);
          } else if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) {
            e.preventDefault();
            setIndex((i) => (i - 1 + count) % count);
          } else if (e.key === "Home") {
            setIndex(0);
          } else if (e.key === "End") {
            setIndex(count - 1);
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (index === 0) onNew();
            else onOpen(docs[index - 1].id);
          }
        }}
      >
        <h1>Documents</h1>
        <ul role="listbox" aria-activedescendant={`doc-row-${index}`}>
          <li id="doc-row-0" role="option" aria-selected={index === 0} className={`row new ${index === 0 ? "active" : ""}`}>
            <span className="row-title">+ New document</span>
          </li>
          {docs.map((d, i) => (
            <li
              key={d.id}
              id={`doc-row-${i + 1}`}
              role="option"
              aria-selected={index === i + 1}
              className={`row ${index === i + 1 ? "active" : ""}`}
              data-testid="doc-row"
            >
              <span className="row-title">
                {d.title}
                {d.id === currentId && <span className="current-tag">open</span>}
              </span>
              <span className="row-date">{fmt.format(d.updatedAt)}</span>
            </li>
          ))}
        </ul>
        <div className="overlay-foot">
          <span>
            <kbd>↑</kbd> <kbd>↓</kbd> move
          </span>
          <span>
            <kbd>Enter</kbd> open
          </span>
          <span>
            <kbd>Esc</kbd> close
          </span>
        </div>
      </div>
    </div>
  );
}
