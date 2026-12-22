import { IS_SITE } from "../lib/account";
import { useEffect, useRef, useState } from "react";
import { blankDetails, missingDetails, worksList, type CiteDetails, type CiteStyle } from "../../shared/cite";
import { detailsOf, sourceLabel } from "../lib/works";
import { Cited } from "./Cited";
import { DetailsForm } from "./DetailsForm";
import { AskBox } from "./AskBox";
import type { Source } from "../types";
import { citeOf } from "../../shared/sources";
import { ACCEPT } from "../lib/extract";
import { useFocusTrap } from "./useFocusTrap";

/** Open straight on typing one in, or on one source's details. */
export type SourcesStart = { kind: "manual" } | { kind: "edit"; id: string };
type View = { kind: "list" } | { kind: "paste" } | { kind: "detail"; id: string } | SourcesStart;

const KIND_LABEL: Record<Source["kind"], string> = {
  pdf: "PDF",
  docx: "Word",
  text: "Text",
  paste: "Pasted",
  image: "Image",
  manual: "Typed in",
};

/** One line saying where a source stands. */
export function statusLine(s: Source): string {
  if (s.kind === "manual") return "details only";
  if (s.status === "queued") return s.pool ? "waiting to match to your thesis" : s.digest ? "waiting to re-read" : "waiting to be read";
  if (s.status === "reading") return s.pool ? "matching to your thesis…" : s.digest ? "re-reading against your thesis…" : "reading…";
  if (s.status === "failed") return s.error ?? "couldn't be read";
  const n = s.digest?.points.length ?? 0;
  return `${n} point${n === 1 ? "" : "s"}${s.digest?.unchecked ? " · read from a picture" : ""}`;
}

/**
 * The writer's sources for this document. Keyboard only: arrows move, Enter
 * adds or opens, Delete twice removes, Esc goes back or closes.
 */
/** The first row: the website can't see folders, so there it's the one after. */
const TOP = IS_SITE ? 1 : 0;

export function SourcesOverlay({
  sources,
  points,
  opening,
  folder,
  folderError,
  onFolder,
  onAddFiles,
  onAddText,
  onRemove,
  onRetry,
  onClose,
  style,
  start,
  onStartDone,
  onDetails,
  onAddManual,
  onAsk,
}: {
  sources: Source[];
  points: string[];
  opening: number;
  /** This paper's sources folder, if it has one. */
  folder?: string;
  folderError: string | null;
  /** Opens the folder (making one first if the paper has none). */
  onFolder: () => Promise<void>;
  onAddFiles: (files: File[]) => Promise<string[]>;
  onAddText: (name: string, text: string) => Promise<string | null>;
  onRemove: (id: string) => void;
  onRetry: (id: string) => void;
  onClose: () => void;
  /** The paper's citation style. */
  style: CiteStyle;
  start?: SourcesStart;
  /** What `start` opened is saved (with the source's id) or cancelled. */
  onStartDone?: (id?: string) => void;
  onDetails: (id: string, d: CiteDetails) => Promise<void>;
  onAddManual: (d: CiteDetails) => Promise<string | null>;
  /** Sends what to change to the chat. */
  onAsk: (text: string) => void;
}) {
  const [view, setView] = useState<View>(start ?? { kind: "list" });
  const [index, setIndexState] = useState(TOP);
  // Keys can come faster than React redraws: the handler reads the row from here.
  const indexRef = useRef(TOP);
  const setIndex = (v: number | ((i: number) => number)) => {
    const n = Math.max(TOP, typeof v === "function" ? v(indexRef.current) : v);
    indexRef.current = n;
    setIndexState(n);
  };
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [messages, setMessages] = useState<string[]>([]);
  const [pasteName, setPasteName] = useState("");
  const [pasteText, setPasteText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const pasteNameRef = useRef<HTMLInputElement>(null);

  const back = (id?: string) => {
    if (start && onStartDone && view.kind === start.kind) return onStartDone(id);
    setView(view.kind === "edit" ? { kind: "detail", id: view.id } : { kind: "list" });
    setConfirmDelete(null);
  };
  // Focus starts on the dialog itself, where the list keys are handled.
  const ref: React.RefObject<HTMLDivElement | null> = useFocusTrap<HTMLDivElement>(
    () => (view.kind === "list" ? onClose() : back()),
    (): HTMLElement | null => ref.current,
  );

  // Rows: 0 the folder, 1 add files, 2 paste text, then the sources.
  const FIRST = 3;
  const count = sources.length + FIRST;

  // Keep focus where keys are handled when the view changes.
  useEffect(() => {
    if (view.kind === "list") ref.current?.focus();
    else if (view.kind === "detail") detailRef.current?.focus();
    else if (view.kind === "paste") pasteNameRef.current?.focus();
    else ref.current?.querySelector<HTMLElement>("#cf-title")?.focus();
  }, [view.kind, ref]);

  useEffect(() => {
    if (index >= count) setIndex(count - 1);
  }, [count, index]);

  const removeWithConfirm = (s: Source) => {
    if (confirmDelete === s.id) {
      onRemove(s.id);
      setConfirmDelete(null);
      if (view.kind === "detail") back();
    } else {
      setConfirmDelete(s.id);
    }
  };

  const onListKey = (e: React.KeyboardEvent) => {
    if (e.target !== ref.current) return; // keys in the paste form or details
    const index = indexRef.current;
    const selected = index >= FIRST ? sources[index - FIRST] : undefined;
    if (e.key !== "Delete" && e.key !== "Backspace") setConfirmDelete(null);
    if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey)) {
      e.preventDefault();
      setIndex((i) => (i + 1) % count);
    } else if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) {
      e.preventDefault();
      setIndex((i) => (i - 1 + count) % count);
    } else if (e.key === "/") {
      const ask = ref.current?.querySelector<HTMLElement>(".ask-box input");
      if (ask) e.preventDefault();
      ask?.focus();
    } else if (e.key === "Home") {
      setIndex(0);
    } else if (e.key === "End") {
      setIndex(count - 1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (index === 0) void onFolder();
      else if (index === 1) fileRef.current?.click();
      else if (index === 2) setView({ kind: "paste" });
      else if (selected) setView({ kind: "detail", id: selected.id });
    } else if ((e.key === "Delete" || e.key === "Backspace") && selected) {
      e.preventDefault();
      removeWithConfirm(selected);
    }
  };

  const detail = view.kind === "detail" || view.kind === "edit" ? sources.find((s) => s.id === view.id) : undefined;

  return (
    <div className="overlay-backdrop">
      <div
        ref={ref}
        className="overlay doclist sources"
        role="dialog"
        aria-modal="true"
        aria-label="Sources"
        tabIndex={0}
        onKeyDown={onListKey}
        data-testid="sources"
      >
        <input
          ref={fileRef}
          type="file"
          multiple
          accept={ACCEPT}
          hidden
          data-testid="source-file"
          onChange={async (e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            if (!files.length) return;
            setMessages([]);
            setMessages(await onAddFiles(files));
            ref.current?.focus();
          }}
        />

        {view.kind === "list" && (
          <>
            <h1>Sources</h1>
            <p className="muted">
              Add what you're reading. Each source is read in full; its best points for your thesis show up in the side
              panel and in "next" and "opener".
            </p>
            {sources.length > 0 && <AskBox placeholder="Say what to change: “find more on cost in the Chen report”" onAsk={onAsk} />}
            <ul role="listbox" aria-activedescendant={`src-row-${index}`}>
              {!IS_SITE && (
                <li
                  id="src-row-0"
                  role="option"
                  aria-selected={index === 0}
                  className={`row new ${index === 0 ? "active" : ""}`}
                  data-testid="folder-row"
                >
                  <span className="row-title">{folder ? "Open the sources folder" : "+ Use a sources folder"}</span>
                  <span className="row-date src-folder" title={folder}>
                    {folder ?? "drop files in it and they're read automatically"}
                  </span>
                </li>
              )}
              <li id="src-row-1" role="option" aria-selected={index === 1} className={`row new ${index === 1 ? "active" : ""}`}>
                <span className="row-title">+ Add files (PDF, Word, text, images)</span>
              </li>
              <li id="src-row-2" role="option" aria-selected={index === 2} className={`row new ${index === 2 ? "active" : ""}`}>
                <span className="row-title">+ Paste text</span>
              </li>
              {sources.map((s, i) => (
                <li
                  key={s.id}
                  id={`src-row-${i + FIRST}`}
                  role="option"
                  aria-selected={index === i + FIRST}
                  className={`row ${index === i + FIRST ? "active" : ""} ${s.status}`}
                  data-testid="source-row"
                  data-status={s.status}
                >
                  <span className="row-title">{s.digest || s.details ? sourceLabel(s) + " — " + detailsOf(s).title : s.name}</span>
                  <span className="row-date">
                    {confirmDelete === s.id ? <strong className="warn">Delete again to remove</strong> : statusLine(s)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="src-manual">
              <button type="button" tabIndex={-1} className="link-btn" onClick={() => setView({ kind: "manual" })} data-testid="source-manual">
                Type in a source's details
              </button>
              <span className="muted"> for a book or article you have on paper</span>
            </p>
            {folderError && (
              <p className="error src-msg" role="alert" data-testid="folder-error">
                Sources folder: {folderError}
              </p>
            )}
            {opening > 0 &&<p className="muted src-msg">Opening {opening === 1 ? "a file" : `${opening} files`}…</p>}
            {messages.map((m) => (
              <p key={m} className="error src-msg" role="alert">
                {m}
              </p>
            ))}
            <div className="overlay-foot">
              <span>
                <kbd>↑</kbd> <kbd>↓</kbd> move
              </span>
              <span>
                <kbd>Enter</kbd> add / open
              </span>
              <span>
                <kbd>Del</kbd> remove
              </span>
              {sources.length > 0 && (
                <span>
                  <kbd>/</kbd> ask
                </span>
              )}
              <span>
                <kbd>Esc</kbd> close
              </span>
            </div>
          </>
        )}

        {view.kind === "paste" && (
          <div
            onKeyDown={async (e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                const err = await onAddText(pasteName, pasteText);
                if (err) return setMessages([err]);
                setPasteName("");
                setPasteText("");
                setMessages([]);
                setIndex(sources.length + FIRST);
                back();
              }
            }}
          >
            <h1>Paste a source</h1>
            <label htmlFor="paste-name">Name</label>
            <input
              id="paste-name"
              ref={pasteNameRef}
              value={pasteName}
              onChange={(e) => setPasteName(e.target.value)}
              placeholder="e.g. Chen 2023, Remote work and office costs"
              data-testid="paste-name"
            />
            <label htmlFor="paste-text">Text</label>
            <textarea
              id="paste-text"
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              rows={10}
              placeholder="Paste the article or chapter"
              data-testid="paste-text"
            />
            {messages.map((m) => (
              <p key={m} className="error" role="alert">
                {m}
              </p>
            ))}
            <div className="overlay-foot">
              <span>
                <kbd>Ctrl</kbd>+<kbd>Enter</kbd> add
              </span>
              <span>
                <kbd>Esc</kbd> back
              </span>
            </div>
          </div>
        )}

        {view.kind === "manual" && (
          <DetailsForm
            heading="Add a source by hand"
            details={{ ...blankDetails(), kind: "book" }}
            style={style}
            onCancel={() => back()}
            onSave={(d) => void onAddManual(d).then((id) => back(id ?? undefined))}
          />
        )}
        {view.kind === "edit" && detail && (
          <DetailsForm
            heading="Source details"
            details={detailsOf(detail)}
            style={style}
            onCancel={() => back()}
            onSave={(d) => void onDetails(detail.id, d).then(() => back(detail.id))}
          />
        )}

        {view.kind === "detail" && detail && (
          <div
            ref={detailRef}
            tabIndex={0}
            className="src-detail"
            data-testid="source-detail"
            onKeyDown={(e) => {
              if (e.key === "Delete" || e.key === "Backspace") {
                e.preventDefault();
                removeWithConfirm(detail);
              } else if (e.key === "e" && !e.ctrlKey && !e.metaKey && !e.altKey) {
                e.preventDefault();
                setView({ kind: "edit", id: detail.id });
              } else if (e.key === "Enter") {
                if (e.target !== e.currentTarget) return; // a button in it
                e.preventDefault();
                if (detail.kind !== "manual" && !detail.partial) onRetry(detail.id);
              } else {
                setConfirmDelete(null);
              }
            }}
          >
            <h1>{detail.digest?.title ?? (detail.details ? detailsOf(detail).title : detail.name)}</h1>
            <p className="muted">
              {detail.digest ? citeOf(detail.digest) + " · " : ""}
              {detail.media?.type === "application/pdf" ? "Scanned PDF" : KIND_LABEL[detail.kind]} · {detail.name}
              {detail.truncated ? " · only the first part was read (it's very long)" : ""}
            </p>
            {detail.partial && (
              <p className="muted" data-testid="source-partial">
                The full source is kept on another computer. This is what the AI took from it.
              </p>
            )}
            {detail.status !== "ready" || detail.error ? (
              <p className={detail.status === "failed" ? "error" : "muted"} data-testid="source-status">
                {statusLine(detail)}
                {!detail.partial && (detail.status === "failed" || detail.error) ? " Press Enter to read it again." : ""}
              </p>
            ) : null}
            <div className="src-entry" data-testid="source-entry">
              <p className="works-entry">
                <Cited runs={worksList([{ id: detail.id, details: detailsOf(detail) }], style)[0].runs} />
              </p>
              <div className="src-entry-foot">
                <button type="button" className="link-btn" onClick={() => setView({ kind: "edit", id: detail.id })} data-testid="source-edit">
                  Edit details
                </button>
                {missingDetails(detailsOf(detail)).length > 0 && (
                  <span className="cf-missing">Missing: {missingDetails(detailsOf(detail)).join(", ")}</span>
                )}
              </div>
            </div>
            {detail.digest && (
              <>
                <p className="src-summary">{detail.digest.summary}</p>
                {detail.digest.unchecked && (
                  <p className="warn" data-testid="source-unchecked">
                    Read from a picture, so these quotes couldn't be checked against the text. Check them against the
                    page before you cite them.
                  </p>
                )}
                <ol className="src-points">
                  {detail.digest.points.map((p, i) => (
                    <li key={i} data-testid="source-point">
                      <span className={`stance ${p.stance}`}>
                        {p.stance === "challenges"
                          ? "challenges your thesis"
                          : p.supports != null && points[p.supports]
                            ? `point ${p.supports + 1}: ${points[p.supports]}`
                            : p.stance === "supports"
                              ? "supports your thesis"
                              : "background"}
                      </span>
                      <span className="src-point-text">{p.text}</span>
                      <blockquote>
                        “{p.quote}”{p.page ? <span className="page"> p. {p.page}</span> : null}
                      </blockquote>
                    </li>
                  ))}
                </ol>
              </>
            )}
            {confirmDelete === detail.id && <p className="warn">Press Delete again to remove this source.</p>}
            <div className="overlay-foot">
              <span>
                <kbd>E</kbd> edit details
              </span>
              {detail.kind !== "manual" && !detail.partial && (
                <span>
                  <kbd>Enter</kbd> read again
                </span>
              )}
              <span>
                <kbd>Del</kbd> remove
              </span>
              <span>
                <kbd>Esc</kbd> back
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
