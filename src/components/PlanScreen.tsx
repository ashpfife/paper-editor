import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { PARAGRAPH_TYPES, type ParagraphType } from "../../shared/api";
import type { PlanEntry } from "../types";
import { blankEntry, isBlank } from "../editor/paragraphs";
import { useFocusTrap } from "./useFocusTrap";

type Field = "idea" | "goal" | "info";

/**
 * The paper planned paragraph by paragraph. Each paragraph has a type (intro,
 * body, conclusion…), its idea, its goal and the info that goes in it.
 * Keyboard: Tab moves through the boxes (Shift+Tab from the idea reaches the
 * type), Alt+Enter adds a paragraph after this one, Alt+↑/↓ moves it, Esc or
 * Ctrl+Enter saves. Opens at the paragraph the cursor is in.
 */
export function PlanScreen({
  plan,
  outline,
  startAt,
  onSave,
}: {
  plan: PlanEntry[];
  /** The setup's outline points, shown as a reminder. */
  outline: string[];
  /** 1-based paragraph to start on (where the cursor is in the draft). */
  startAt: number | null;
  onSave: (plan: PlanEntry[]) => void;
}) {
  const [entries, setEntries] = useState<PlanEntry[]>(() => (plan.length ? plan.map((e) => ({ ...e })) : [blankEntry(0)]));
  const listRef = useRef<HTMLOListElement>(null);
  // Drawn and focused at once (not a frame later), so the next keys typed land in the new place.
  const focusField = (index: number, field: Field = "idea") =>
    listRef.current?.querySelector<HTMLElement>(`[data-index="${index}"][data-field="${field}"]`)?.focus();

  // Blank paragraphs at the end aren't kept.
  const save = () => {
    const kept = [...entries];
    while (kept.length && isBlank(kept[kept.length - 1])) kept.pop();
    onSave(kept);
  };
  const start = Math.min(Math.max((startAt ?? 1) - 1, 0), entries.length - 1);
  const ref = useFocusTrap<HTMLDivElement>(save, () =>
    listRef.current?.querySelector<HTMLElement>(`[data-index="${start}"][data-field="idea"]`) ?? null,
  );

  const update = (i: number, patch: Partial<PlanEntry>) =>
    setEntries((all) => all.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const addAfter = (i: number) => {
    flushSync(() => setEntries((all) => [...all.slice(0, i + 1), blankEntry(i + 1), ...all.slice(i + 1)]));
    focusField(i + 1);
  };
  const remove = (i: number) => {
    flushSync(() => setEntries((all) => (all.length > 1 ? all.filter((_, j) => j !== i) : [blankEntry(0)])));
    focusField(Math.max(0, i - 1));
  };
  const move = (i: number, by: -1 | 1, field: Field) => {
    const to = i + by;
    if (to < 0 || to >= entries.length) return;
    flushSync(() =>
      setEntries((all) => {
        const next = [...all];
        [next[i], next[to]] = [next[to], next[i]];
        return next;
      }),
    );
    focusField(to, field);
  };

  const fieldKeys = (i: number, field: Field) => (e: React.KeyboardEvent) => {
    if (e.altKey && e.key === "Enter") {
      e.preventDefault();
      addAfter(i);
    } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      move(i, e.key === "ArrowUp" ? -1 : 1, field);
    }
  };

  const box = (e: PlanEntry, i: number, field: Field, label: string, hint: string, rows: number, placeholder: string) => (
    <>
      <label htmlFor={`${field}-${e.id}`} className="plan-label">
        {label} <span className="muted">— {hint}</span>
      </label>
      <textarea
        id={`${field}-${e.id}`}
        className={`plan-${field}`}
        data-index={i}
        data-field={field}
        data-testid={`plan-${field}`}
        rows={rows}
        value={e[field]}
        placeholder={placeholder}
        onChange={(ev) => update(i, { [field]: ev.target.value })}
        onKeyDown={fieldKeys(i, field)}
      />
    </>
  );

  return (
    <div className="overlay-backdrop setup-backdrop">
      <div
        ref={ref}
        className="overlay setup plan"
        role="dialog"
        aria-modal="true"
        aria-labelledby="plan-title"
        data-testid="plan"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            save();
          }
        }}
      >
        <h1 id="plan-title">Paragraph plan</h1>
        <p className="muted">
          One card per paragraph of the paper, in order. The side panel shows the plan for the paragraph you're writing,
          and the chat, "next" and openers follow it.
          {outline.length ? ` Your outline: ${outline.map((p, i) => `${i + 1}. ${p}`).join("  ")}` : ""}
        </p>
        <ol className="plan-list" ref={listRef}>
          {entries.map((e, i) => (
            <li key={e.id} className="plan-entry" data-testid="plan-entry">
              <div className="plan-head">
                <span className="plan-num">Paragraph {i + 1}</span>
                <label htmlFor={`type-${e.id}`} className="sr-only">
                  Paragraph {i + 1} type
                </label>
                <select
                  id={`type-${e.id}`}
                  className="plan-type"
                  data-index={i}
                  data-field="type"
                  data-testid="plan-type"
                  value={e.type}
                  onChange={(ev) => update(i, { type: ev.target.value as ParagraphType })}
                >
                  {PARAGRAPH_TYPES.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
              {box(e, i, "idea", "Idea", "the paragraph's main point", 2,
                i === 0 ? "e.g. Remote work didn't remove the cost of the office; it moved it" : "The main point of this paragraph")}
              {box(e, i, "goal", "Goal", "what it has to do for the paper", 2,
                i === 0 ? "e.g. Get the reader to see the hidden cost, and end on the thesis" : "What the reader should come away with")}
              {box(e, i, "info", "Info", "evidence, quotes, figures, notes; as much as you like", 8,
                "Paste quotes, figures, page numbers, source notes…")}
              <div className="plan-foot">
                <button type="button" className="plan-remove" onClick={() => remove(i)} data-testid="plan-remove">
                  Remove paragraph {i + 1}
                </button>
              </div>
            </li>
          ))}
        </ol>
        <button type="button" className="plan-add" onClick={() => addAfter(entries.length - 1)} data-testid="plan-add">
          + Add paragraph
        </button>
        <div className="overlay-foot">
          <span>
            <kbd>Tab</kbd> next box
          </span>
          <span>
            <kbd>Shift</kbd>+<kbd>Tab</kbd> from Idea: type
          </span>
          <span>
            <kbd>Alt</kbd>+<kbd>Enter</kbd> add paragraph
          </span>
          <span>
            <kbd>Alt</kbd>+<kbd>↑</kbd>/<kbd>↓</kbd> move
          </span>
          <span>
            <kbd>Esc</kbd> save and close
          </span>
        </div>
      </div>
    </div>
  );
}
