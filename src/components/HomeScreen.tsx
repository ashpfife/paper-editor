// Home: every paper, newest first. Open one, start one, find one, or tidy up
// (duplicate, delete with undo). The desktop app opens here.
// Keyboard: ↑ ↓ move, Enter open, Delete removes (asks first), / or any letter searches.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Doc } from "../types";
import { wordCount } from "../../shared/rules";
import { Icon, Mark } from "./Icon";
import { APP_VERSION } from "../lib/desktop";

const dateFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" });
const timeFmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

/** "Just now", "12 minutes ago", "Today 14:05", "Yesterday", "Mar 3, 2026". */
export function whenLabel(ms: number, now = Date.now()): string {
  const mins = Math.round((now - ms) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const d = new Date(ms);
  const today = new Date(now);
  const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  if (ms >= startOfDay) return `Today ${timeFmt.format(d)}`;
  if (ms >= startOfDay - 86_400_000) return `Yesterday ${timeFmt.format(d)}`;
  return dateFmt.format(d);
}

/** The words in a saved paper (its content is the editor's JSON). */
function docText(d: Doc): string {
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
  return parts.join(" ");
}

export function HomeScreen({
  docs,
  currentId,
  onOpen,
  onNew,
  onDelete,
  onDuplicate,
  onRestore,
  onBackup,
  onBack,
  onHelp,
  updateNote,
  trigger,
}: {
  docs: Doc[];
  /** The paper open behind the home screen, if any. */
  currentId?: string;
  onOpen: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  /** Adds the papers in a backup file; resolves to a message. */
  onRestore: (file: File) => Promise<string>;
  onBackup: () => void;
  /** Set when a paper is open behind the home screen: Esc goes back to it. */
  onBack?: () => void;
  onHelp: () => void;
  /** e.g. a button to update, shown in the footer. */
  updateNote?: ReactNode;
  /** The command key, for the welcome text. */
  trigger: string;
}) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const info = docs.map((d) => ({ d, text: docText(d) }));
    return q
      ? info.filter(({ d, text }) => `${d.title} ${d.setup.thesis} ${d.setup.assignment} ${text}`.toLowerCase().includes(q))
      : info;
  }, [docs, query]);
  // Row 0 is "New paper"; start on the most recent paper.
  const [index, setIndex] = useState(docs.length ? 1 : 0);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const count = shown.length + 1;

  useEffect(() => listRef.current?.focus(), []);
  useEffect(() => setIndex((i) => Math.min(i, count - 1)), [count]);
  useEffect(() => {
    listRef.current?.querySelector(`#home-row-${index}`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  const choose = (i: number) => (i === 0 ? onNew() : onOpen(shown[i - 1].d.id));
  const del = (id: string) => {
    setConfirming(null);
    onDelete(id);
    listRef.current?.focus();
  };

  const totalWords = useMemo(() => shown.reduce((n, s) => n + wordCount(s.text), 0), [shown]);

  return (
    <div className="home" data-testid="home">
      <div className="home-card">
        <header className="home-head">
          <div className="home-brand">
            <Mark size={44} />
            <div>
              <h1>Inkling</h1>
              <p className="muted">A hint when you're stuck. The writing stays yours.</p>
            </div>
          </div>
          <div className="home-head-actions">
            {onBack && (
              <button type="button" className="btn btn-ghost" onClick={onBack} title="Back to the paper (Esc)">
                <Icon name="back" size={16} /> Back to paper
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={onNew} data-testid="home-new-btn">
              <Icon name="plus" size={16} /> New paper
            </button>
          </div>
        </header>

        {docs.length > 0 && (
          <div className="home-search">
            <Icon name="search" size={16} />
            <input
              ref={searchRef}
              value={query}
              placeholder={`Search ${docs.length} paper${docs.length === 1 ? "" : "s"}`}
              aria-label="Search papers"
              data-testid="home-search"
              onChange={(e) => {
                setQuery(e.target.value);
                setIndex(1);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "Enter") {
                  e.preventDefault();
                  listRef.current?.focus();
                  if (e.key === "Enter" && shown.length) onOpen(shown[0].d.id);
                } else if (e.key === "Escape") {
                  e.preventDefault();
                  if (query) setQuery("");
                  else listRef.current?.focus();
                }
              }}
            />
            {query && <span className="muted home-search-count">{shown.length} found</span>}
          </div>
        )}

        <div
          ref={listRef}
          className="home-list"
          role="listbox"
          aria-label="Papers"
          aria-activedescendant={`home-row-${index}`}
          tabIndex={0}
          onKeyDown={(e) => {
            const row = index > 0 ? shown[index - 1]?.d : null;
            if (confirming) {
              if (e.key === "Enter" || e.key === "Delete") del(confirming);
              else if (e.key === "Escape") setConfirming(null);
              else return;
              e.preventDefault();
              return;
            }
            if (e.key === "ArrowDown") setIndex((i) => (i + 1) % count);
            else if (e.key === "ArrowUp") setIndex((i) => (i - 1 + count) % count);
            else if (e.key === "Home") setIndex(0);
            else if (e.key === "End") setIndex(count - 1);
            else if (e.key === "Escape" && onBack) onBack();
            else if (e.key === "Enter") choose(index);
            else if ((e.key === "Delete" || e.key === "Backspace") && row) setConfirming(row.id);
            else if (e.key === "/" || (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey)) {
              // Typing searches.
              if (!searchRef.current) return;
              searchRef.current.focus();
              if (e.key !== "/") setQuery((q) => q + e.key);
            } else return;
            e.preventDefault();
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
            <span className="home-new-icon">
              <Icon name="plus" size={18} />
            </span>
            <span className="home-title">New paper</span>
          </div>
          {shown.map(({ d, text }, i) => {
            const words = wordCount(text);
            const target = d.setup.wordTarget;
            const asking = confirming === d.id;
            return (
              <div
                key={d.id}
                id={`home-row-${i + 1}`}
                role="option"
                aria-selected={index === i + 1}
                className={`home-row ${index === i + 1 ? "active" : ""}${asking ? " confirming" : ""}`}
                onClick={() => !asking && choose(i + 1)}
                onMouseEnter={() => setIndex(i + 1)}
                data-testid="home-doc"
              >
                <div className="home-row-main">
                  <span className="home-title">
                    {d.title || "Untitled"}
                    {d.id === currentId && <span className="pill">open</span>}
                  </span>
                  <span className="home-meta">
                    {words.toLocaleString()} words{target ? ` of ${target.toLocaleString()}` : ""} · {whenLabel(d.updatedAt)}
                  </span>
                  {d.setup.thesis.trim() && <span className="home-thesis">{d.setup.thesis.trim()}</span>}
                  {target ? (
                    <span className="home-progress" aria-hidden="true">
                      <span style={{ width: `${Math.min(100, (words / target) * 100)}%` }} />
                    </span>
                  ) : null}
                </div>
                {asking ? (
                  <div className="home-confirm" onClick={(e) => e.stopPropagation()} role="alert">
                    <span>Delete this paper, its sources and chat?</span>
                    <button type="button" className="btn btn-sm btn-danger" onClick={() => del(d.id)} data-testid="home-delete-yes">
                      Delete
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => setConfirming(null)}>
                      Keep
                    </button>
                  </div>
                ) : (
                  <div className="home-row-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="icon-btn"
                      title="Duplicate"
                      aria-label={`Duplicate ${d.title || "Untitled"}`}
                      tabIndex={-1}
                      onClick={() => onDuplicate(d.id)}
                      data-testid="home-duplicate"
                    >
                      <Icon name="copy" size={16} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger"
                      title="Delete (Delete key)"
                      aria-label={`Delete ${d.title || "Untitled"}`}
                      tabIndex={-1}
                      onClick={() => setConfirming(d.id)}
                      data-testid="home-delete"
                    >
                      <Icon name="trash" size={16} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {docs.length > 0 && shown.length === 0 && <div className="home-empty">No paper matches “{query}”.</div>}
        </div>

        {docs.length === 0 && (
          <div className="home-welcome">
            <h2>Welcome to Inkling</h2>
            <p>
              Start a paper and paste in the assignment. As you write, press <kbd>{trigger}</kbd> then a letter (or use the buttons
              along the top) for a synonym, a way to start the next sentence, or ideas for what to say next. Inkling never
              writes the paper for you.
            </p>
            <button type="button" className="link-btn" onClick={onHelp}>
              See how it works
            </button>
          </div>
        )}

        <footer className="home-foot">
          <span className="muted">
            <kbd>↑</kbd> <kbd>↓</kbd> move · <kbd>Enter</kbd> open · <kbd>Del</kbd> delete
            {onBack && (
              <>
                {" "}
                · <kbd>Esc</kbd> back
              </>
            )}
            {docs.length > 0 && <> · {totalWords.toLocaleString()} words in all</>}
          </span>
          <span className="home-foot-actions">
            {docs.length > 0 && (
              <button type="button" className="link-btn" onClick={onBackup} data-testid="home-backup">
                Back up all papers
              </button>
            )}
            <button type="button" className="link-btn" onClick={() => fileRef.current?.click()} data-testid="home-restore">
              Restore from a backup…
            </button>
          </span>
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
        </footer>
        {notice && (
          <p className="home-notice" role="status">
            {notice}
          </p>
        )}
        <p className="home-version muted">
          Inkling {APP_VERSION}
          {updateNote}
        </p>
      </div>
    </div>
  );
}
