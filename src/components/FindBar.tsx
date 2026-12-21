// Find (Ctrl+F) and replace (Ctrl+H), floating at the top right of the page.
// Enter: next match · Shift+Enter: previous · Esc: close, back to the draft.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { clearFind, getFind, replaceAll, replaceCurrent, setQuery, step } from "../editor/find";
import { Icon } from "./Icon";
import { toast } from "../lib/toast";

export function FindBar({
  editor,
  replace: startReplace,
  focusToken,
  onClose,
}: {
  editor: Editor;
  /** Open with the replace row showing. */
  replace: boolean;
  /** Changes each time Ctrl+F is pressed again, to put the cursor back in the box. */
  focusToken: number;
  onClose: () => void;
}) {
  const [query, setQ] = useState(() => {
    const { from, to, empty } = editor.state.selection;
    const picked = empty ? "" : editor.state.doc.textBetween(from, to, " ");
    return picked.length <= 80 && !picked.includes("\n") ? picked : "";
  });
  const [caseSensitive, setCase] = useState(false);
  const [showReplace, setShowReplace] = useState(startReplace);
  const [replacement, setReplacement] = useState("");
  const [, rerender] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => setShowReplace((s) => s || startReplace), [startReplace]);
  useLayoutEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, [focusToken]);

  // Search as you type; redraw the count when the draft changes.
  useEffect(() => {
    if (!editor.isDestroyed) setQuery(editor.view, query, caseSensitive);
  }, [editor, query, caseSensitive]);
  useEffect(() => {
    const on = () => rerender((n) => n + 1);
    editor.on("transaction", on);
    return () => {
      editor.off("transaction", on);
    };
  }, [editor]);
  useEffect(
    () => () => {
      if (!editor.isDestroyed) clearFind(editor.view);
    },
    [editor],
  );

  const f = editor.isDestroyed ? null : getFind(editor.state);
  const count = f?.matches.length ?? 0;
  const close = () => {
    onClose();
    requestAnimationFrame(() => editor.commands.focus(null, { scrollIntoView: false }));
  };
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
    }
  };

  return (
    <div className="findbar" role="search" aria-label="Find in the paper" data-testid="findbar" onKeyDown={keys}>
      <div className="find-row">
        <button
          type="button"
          className="icon-btn"
          title={showReplace ? "Hide replace" : "Replace (Ctrl+H)"}
          aria-label="Toggle replace"
          aria-expanded={showReplace}
          onClick={() => setShowReplace((s) => !s)}
        >
          <Icon name={showReplace ? "chevron" : "replace"} size={16} />
        </button>
        <div className="find-field">
          <Icon name="search" size={15} className="find-glass" />
          <input
            ref={inputRef}
            value={query}
            placeholder="Find in paper"
            aria-label="Find"
            data-testid="find-input"
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                step(editor.view, e.shiftKey ? -1 : 1);
              }
            }}
          />
          <span className="find-count" data-testid="find-count">
            {query ? (count ? `${(f?.current ?? 0) + 1} of ${count}` : "No results") : ""}
          </span>
        </div>
        <button
          type="button"
          className={`icon-btn${caseSensitive ? " on" : ""}`}
          title="Match case"
          aria-label="Match case"
          aria-pressed={caseSensitive}
          onClick={() => setCase((c) => !c)}
        >
          <Icon name="caseSensitive" size={16} />
        </button>
        <button type="button" className="icon-btn" title="Previous (Shift+Enter)" aria-label="Previous match" disabled={!count} onClick={() => step(editor.view, -1)}>
          <Icon name="arrowUp" size={16} />
        </button>
        <button type="button" className="icon-btn" title="Next (Enter)" aria-label="Next match" disabled={!count} onClick={() => step(editor.view, 1)}>
          <Icon name="arrowDown" size={16} />
        </button>
        <button type="button" className="icon-btn" title="Close (Esc)" aria-label="Close find" onClick={close} data-testid="find-close">
          <Icon name="x" size={16} />
        </button>
      </div>
      {showReplace && (
        <div className="find-row find-replace">
          <span className="find-spacer" />
          <div className="find-field">
            <Icon name="replace" size={15} className="find-glass" />
            <input
              value={replacement}
              placeholder="Replace with"
              aria-label="Replace with"
              data-testid="replace-input"
              onChange={(e) => setReplacement(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  replaceCurrent(editor.view, replacement);
                }
              }}
            />
          </div>
          <button type="button" className="btn btn-sm" disabled={!count} onClick={() => replaceCurrent(editor.view, replacement)} data-testid="replace-one">
            Replace
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={!count}
            data-testid="replace-all"
            onClick={() => {
              const n = replaceAll(editor.view, replacement);
              toast(`Replaced ${n} ${n === 1 ? "match" : "matches"}. Ctrl+Z undoes it.`, { kind: "success" });
            }}
          >
            All
          </button>
        </div>
      )}
    </div>
  );
}
