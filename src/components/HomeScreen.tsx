// The desktop app opens here: pick a paper, start a new one, or bring papers
// in from a backup. Keyboard: ↑ ↓ to move, Enter to open.

import { useEffect, useRef, useState } from "react";
import type { Doc } from "../types";
import { wordCount } from "../../shared/rules";

const fmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

/** The words in a saved paper (its content is the editor's JSON). */
function docWords(d: Doc): number {
  const parts: string[] = [];
  const walk = (n: unknown) => {
    if (!n || typeof n !== "object") return;
    const node = n as { text?: string; content?: unknown[] };
    if (typeof node.text === "string") parts.push(node.text);
    if (Array.isArray(node.content)) {
      node.content.forEach(walk);
      parts.push("\n");
    }
  };
  walk(d.content);
  return wordCount(parts.join(" "));
}

export function HomeScreen({
  docs,
  onOpen,
  onNew,
  onRestore,
  onBack,
}: {
  docs: Doc[];
  onOpen: (id: string) => void;
  onNew: () => void;
  /** Adds the papers in a backup file; resolves to a message. */
  onRestore: (file: File) => Promise<string>;
  /** Set when a paper is open behind the home screen: Esc goes back to it. */
  onBack?: () => void;
}) {
  // Row 0 is "New paper"; start on the most recent paper.
  const [index, setIndex] = useState(docs.length ? 1 : 0);
  const [notice, setNotice] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const count = docs.length + 1;

  useEffect(() => listRef.current?.focus(), []);
  useEffect(() => {
    listRef.current?.querySelector(`#home-row-${index}`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const choose = (i: number) => (i === 0 ? onNew() : onOpen(docs[i - 1].id));

  return (
    <div className="home" data-testid="home">
      <div className="home-card">
        <h1>Paper Editor</h1>
        <p className="muted">Pick a paper to keep writing, or start a new one.</p>
        <div
          ref={listRef}
          className="home-list"
          role="listbox"
          aria-label="Papers"
          aria-activedescendant={`home-row-${index}`}
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setIndex((i) => (i + 1) % count);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => (i - 1 + count) % count);
            } else if (e.key === "Home") {
              setIndex(0);
            } else if (e.key === "End") {
              setIndex(count - 1);
            } else if (e.key === "Escape" && onBack) {
              e.preventDefault();
              onBack();
            } else if (e.key === "Enter") {
              e.preventDefault();
              choose(index);
            }
          }}
        >
          <div
            id="home-row-0"
            role="option"
            aria-selected={index === 0}
            className={`home-row new ${index === 0 ? "active" : ""}`}
            onClick={() => choose(0)}
            onMouseEnter={() => setIndex(0)}
            data-testid="home-new"
          >
            <span className="home-title">+ New paper</span>
          </div>
          {docs.map((d, i) => (
            <div
              key={d.id}
              id={`home-row-${i + 1}`}
              role="option"
              aria-selected={index === i + 1}
              className={`home-row ${index === i + 1 ? "active" : ""}`}
              onClick={() => choose(i + 1)}
              onMouseEnter={() => setIndex(i + 1)}
              data-testid="home-doc"
            >
              <span className="home-title">{d.title || "Untitled"}</span>
              <span className="home-meta">
                {docWords(d).toLocaleString()} words · {fmt.format(d.updatedAt)}
              </span>
            </div>
          ))}
        </div>
        <div className="home-foot">
          <span className="muted">
            <kbd>↑</kbd> <kbd>↓</kbd> move · <kbd>Enter</kbd> open
            {onBack && (
              <>
                {" "}
                · <kbd>Esc</kbd> back
              </>
            )}
          </span>
          <button type="button" className="link-btn" onClick={() => fileRef.current?.click()} data-testid="home-restore">
            Restore from a backup…
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            hidden
            data-testid="home-restore-file"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) setNotice(await onRestore(f));
            }}
          />
        </div>
        {notice && (
          <p className="home-notice" role="status">
            {notice}
          </p>
        )}
      </div>
    </div>
  );
}
