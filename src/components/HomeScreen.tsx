// Home: every paper, newest first, each with a glimpse of its page. A click
// picks one, a double-click opens it; start one, open a Word file, find one, or
// tidy up (duplicate, delete with undo). The desktop app opens here. Keyboard:
// arrows move, Enter opens, Delete removes (asks first), / or any letter searches.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Doc } from "../types";
import { wordCount } from "../../shared/rules";
import { contentText, textBlocks } from "../lib/docText";
import { PAPER_ACCEPT } from "../lib/openPaper";
import { Icon, Mark } from "./Icon";
import { MenuButton } from "./Menu";
import { Inky } from "./Inky";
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

/** A glimpse of the top of the paper, drawn small. Its height is the card's, never the text's. */
function MiniPage({ content }: { content: unknown }) {
  const blocks = useMemo(() => textBlocks(content, 6), [content]);
  return (
    <span className="mini" aria-hidden="true">
      {blocks.length ? (
        blocks.map((b, i) => (
          <span key={i} className={b.kind === "heading" ? "mini-h" : "mini-p"}>
            {b.text.slice(0, 260)}
          </span>
        ))
      ) : (
        <span className="mini-caret" />
      )}
    </span>
  );
}

export function HomeScreen({
  docs,
  currentId,
  onOpen,
  onNew,
  onOpenFile,
  onDelete,
  onDuplicate,
  onRestore,
  onBackup,
  onBack,
  onHelp,
  onSettings,
  updateNote,
  accountNote,
  online,
  trigger,
}: {
  docs: Doc[];
  /** The paper open behind the home screen, if any. */
  currentId?: string;
  onOpen: (id: string) => void;
  onNew: () => void;
  /** Opens a Word, Markdown or text file as a new paper. */
  onOpenFile: (file: File) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  /** Adds the papers in a backup file; resolves to a message. */
  onRestore: (file: File) => Promise<string>;
  onBackup: () => void;
  /** Set when a paper is open behind the home screen: Esc goes back to it. */
  onBack?: () => void;
  onHelp: () => void;
  onSettings: () => void;
  /** e.g. a button to update, shown in the footer. */
  updateNote?: ReactNode;
  /** The papers that are online, when that's a choice. */
  online?: Record<string, unknown>;
  /** Who's signed in, if anyone. */
  accountNote?: ReactNode;
  /** The command key, for the welcome text. */
  trigger: string;
}) {
  const [query, setQuery] = useState("");
  const info = useMemo(
    () =>
      docs.map((d) => {
        const text = contentText(d.content);
        return { d, words: wordCount(text), hay: `${d.title} ${d.setup.thesis} ${d.setup.assignment} ${text}`.toLowerCase() };
      }),
    [docs],
  );
  const q = query.trim().toLowerCase();
  const shown = useMemo(() => (q ? info.filter((x) => x.hay.includes(q)) : info), [info, q]);
  const [index, setIndex] = useState(0);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const newRef = useRef<HTMLButtonElement>(null);
  const backupRef = useRef<HTMLInputElement>(null);
  const paperRef = useRef<HTMLInputElement>(null);

  useEffect(() => (docs.length ? listRef.current : newRef.current)?.focus(), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => setIndex((i) => Math.max(0, Math.min(i, shown.length - 1))), [shown.length]);
  useEffect(() => {
    listRef.current?.querySelector(`#home-card-${index}`)?.scrollIntoView({ block: "nearest" });
  }, [index]);

  /** The card above or below, by where the cards are now. */
  const vertical = (dir: 1 | -1) => {
    const cards = [...(listRef.current?.querySelectorAll<HTMLElement>("[data-testid=home-doc]") ?? [])];
    const cur = cards[index];
    if (!cur) return index;
    const mid = (e: HTMLElement) => e.offsetLeft + e.offsetWidth / 2;
    const beyond = cards.filter((c) => (dir > 0 ? c.offsetTop > cur.offsetTop + 10 : c.offsetTop < cur.offsetTop - 10));
    if (!beyond.length) return index;
    const row = dir > 0 ? Math.min(...beyond.map((c) => c.offsetTop)) : Math.max(...beyond.map((c) => c.offsetTop));
    const best = beyond.filter((c) => Math.abs(c.offsetTop - row) < 10).sort((a, b) => Math.abs(mid(a) - mid(cur)) - Math.abs(mid(b) - mid(cur)))[0];
    return cards.indexOf(best);
  };
  const del = (id: string) => {
    setConfirming(null);
    onDelete(id);
    listRef.current?.focus();
  };

  return (
    <div
      className={`home${dropping ? " dropping" : ""}`}
      data-testid="home"
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDropping(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDropping(false)}
      onDrop={(e) => {
        setDropping(false);
        const f = e.dataTransfer.files[0];
        if (!f) return;
        e.preventDefault();
        if (/\.json$/i.test(f.name)) void onRestore(f).then(setNotice);
        else onOpenFile(f);
      }}
    >
      <div className="home-card">
        <header className="home-head">
          <div className="home-brand">
            <Mark size={42} />
            <div>
              <h1>Inkling</h1>
              {docs.length === 0 && <p className="muted">A hint when you're stuck. The writing stays yours.</p>}
            </div>
          </div>
          <div className="home-head-actions">
            {onBack && (
              <button type="button" className="btn btn-ghost" onClick={onBack} title="Back to the paper (Esc)">
                <Icon name="back" size={16} /> Back to paper
              </button>
            )}
            <button type="button" className="icon-btn home-settings" onClick={onSettings} title="Settings (Ctrl+,)" aria-label="Settings" data-testid="home-settings">
              <Icon name="settings" size={18} />
            </button>
            <MenuButton
              label="More"
              icon="more"
              chevron={false}
              testId="home-more"
              items={[
                ...(docs.length ? [{ label: "Back up all papers", icon: "download" as const, onSelect: onBackup, testId: "home-backup" }] : []),
                { label: "Restore from a backup…", icon: "history", onSelect: () => backupRef.current?.click(), testId: "home-restore" },
                { label: "How Inkling works", icon: "help", onSelect: onHelp, testId: "home-help" },
              ]}
            />
            <button type="button" className="btn" onClick={() => paperRef.current?.click()} title="Word, Markdown or text (Ctrl+O)" data-testid="home-open-file">
              <Icon name="open" size={16} /> Open a file
            </button>
            <button ref={newRef} type="button" className="btn btn-primary" onClick={onNew} data-testid="home-new">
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
              placeholder={`Search ${docs.length} paper${docs.length === 1 ? "" : "s"}, titles and text`}
              aria-label="Search papers"
              data-testid="home-search"
              onChange={(e) => {
                setQuery(e.target.value);
                setIndex(0);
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

        {docs.length > 0 && (
          <div
            ref={listRef}
            className={`home-grid${q ? " searching" : ""}`}
            role="listbox"
            aria-label="Papers"
            aria-activedescendant={`home-card-${index}`}
            tabIndex={0}
            onKeyDown={(e) => {
              if (confirming) {
                if (e.key === "Enter" || e.key === "Delete") del(confirming);
                else if (e.key === "Escape") setConfirming(null);
                else return;
                e.preventDefault();
                return;
              }
              const last = shown.length - 1;
              const row = shown[index]?.d;
              if (e.key === "ArrowRight") setIndex(Math.min(last, index + 1));
              else if (e.key === "ArrowLeft") setIndex(Math.max(0, index - 1));
              else if (e.key === "ArrowDown") setIndex(vertical(1));
              else if (e.key === "ArrowUp") setIndex(vertical(-1));
              else if (e.key === "Home") setIndex(0);
              else if (e.key === "End") setIndex(Math.max(0, last));
              else if (e.key === "Escape" && onBack) onBack();
              else if (e.key === "Enter" && row) onOpen(row.id);
              else if ((e.key === "Delete" || e.key === "Backspace") && row) setConfirming(row.id);
              else if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
                // Typing searches.
                searchRef.current?.focus();
                if (e.key !== "/") setQuery((v) => v + e.key);
              } else return;
              e.preventDefault();
            }}
          >
            {shown.map(({ d, words }, i) => {
              const target = d.setup.wordTarget;
              const asking = confirming === d.id;
              const lead = i === 0 && !q;
              return (
                <div
                  key={d.id}
                  id={`home-card-${i}`}
                  role="option"
                  aria-selected={index === i}
                  className={`paper-card${lead ? " lead" : ""}${index === i ? " active" : ""}${asking ? " confirming" : ""}`}
                  onClick={() => !confirming && setIndex(i)}
                  onDoubleClick={() => !asking && onOpen(d.id)}
                  data-testid="home-doc"
                >
                  <MiniPage content={d.content} />
                  <div className="paper-info">
                    {lead && <span className="paper-lead">Pick up where you left off</span>}
                    <span className="home-title">{d.title || "Untitled"}</span>
                    {lead && d.setup.thesis.trim() && <span className="home-thesis">{d.setup.thesis.trim()}</span>}
                    {target ? (
                      <span className="home-progress" aria-hidden="true">
                        <span style={{ width: `${Math.min(100, (words / target) * 100)}%` }} />
                      </span>
                    ) : null}
                    <span className="home-meta">
                      {words.toLocaleString()} words{target ? ` of ${target.toLocaleString()}` : ""} · {whenLabel(d.updatedAt)}
                      {d.id === currentId && <span className="pill">open</span>}
                      {online?.[d.id] ? (
                        <span className="pill" title="Also on the website. Change that in Settings, under Account." data-testid="home-online">
                          online
                        </span>
                      ) : null}
                    </span>
                  </div>
                  {asking ? (
                    <div className="home-confirm" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} role="alert">
                      <span>Delete this paper, its sources and chat{online?.[d.id] ? ", here and online" : ""}?</span>
                      <span>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => del(d.id)} data-testid="home-delete-yes">
                          Delete
                        </button>
                        <button type="button" className="btn btn-sm" onClick={() => setConfirming(null)}>
                          Keep
                        </button>
                      </span>
                    </div>
                  ) : (
                    <div className="home-row-actions" onClick={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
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
            {shown.length === 0 && <div className="home-empty">No paper matches “{query}”.</div>}
          </div>
        )}

        {docs.length === 0 && (
          <div className="home-welcome">
            <Inky mood="wave" size={132} />
            <div>
            <h2>Welcome to Inkling</h2>
            <p>
              Start a paper and paste in the assignment, or open one you've begun in Word. As you write, press <kbd>{trigger}</kbd>{" "}
              then a letter (or use the buttons along the top) for a synonym, a way to start the next sentence, or ideas for what to
              say next. It writes in the page only when you ask it to.
            </p>
            <button type="button" className="link-btn" onClick={onHelp}>
              See how it works
            </button>
            </div>
          </div>
        )}

        <footer className="home-foot">
          <span className="muted">
            {docs.length > 0 && (
              <>
                Double-click a paper to open it, or press <kbd>Enter</kbd>
              </>
            )}
          </span>
          <span className="muted home-version">
            Inkling {APP_VERSION}
            {updateNote}
            {accountNote && <> · {accountNote}</>}
          </span>
          <input
            ref={backupRef}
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
          <input
            ref={paperRef}
            type="file"
            accept={PAPER_ACCEPT}
            hidden
            data-testid="home-paper-file"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) onOpenFile(f);
            }}
          />
        </footer>
        {notice && (
          <p className="home-notice" role="status">
            {notice}
          </p>
        )}
      </div>
      {dropping && (
        <div className="home-drop" aria-hidden="true">
          <Icon name="open" size={28} />
          <span>Drop a Word, Markdown or text file to open it as a paper</span>
        </div>
      )}
    </div>
  );
}
