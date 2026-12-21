// Cite: pick a source, or one of its quotes, and it goes in at the cursor in
// the paper's style. Keyboard: type to search, ↑ ↓ move, → shows a source's
// quotes, Enter puts it in, Shift+Enter cites a quote without its words.

import { useEffect, useMemo, useRef, useState } from "react";
import type { Source } from "../types";
import { CITE_STYLES, inText, type CiteStyle } from "../../shared/cite";
import { detailsOf, quotesOf, sourceLabel, worksOf, type SourceQuote } from "../lib/works";
import { useFocusTrap } from "./useFocusTrap";
import { Icon } from "./Icon";
import { Cited } from "./Cited";

type Row = { kind: "source"; s: Source; quotes: number; open: boolean } | { kind: "quote"; s: Source; q: SourceQuote };
export type CitePick = { id: string; page: string; authorNamed: boolean; quote?: string };

const has = (hay: string, words: string[]) => words.every((w) => hay.includes(w));

export function CitePicker({
  sources,
  style,
  citedIds,
  adding,
  onStyle,
  onPick,
  onSources,
  onManual,
  onClose,
}: {
  sources: Source[];
  style: CiteStyle;
  /** Works the paper already cites, so the preview tells two alike apart. */
  citedIds: string[];
  /** Adding a second work to a citation that's there: no quotes. */
  adding: boolean;
  onStyle: (s: CiteStyle) => void;
  onPick: (p: CitePick) => void;
  onSources: () => void;
  onManual: () => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [page, setPage] = useState<string | null>(null);
  const [authorNamed, setAuthorNamed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const ref = useFocusTrap<HTMLDivElement>(onClose, () => inputRef.current);

  const rows = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return sources.flatMap((s): Row[] => {
      const d = detailsOf(s);
      const quotes = adding ? [] : quotesOf(s);
      const name = `${d.authors.map((n) => `${n.given} ${n.family}`).join(" ")} ${d.title} ${d.year} ${d.container} ${s.name}`.toLowerCase();
      const hit = has(name, words);
      const found = words.length ? quotes.filter((q) => has(`${q.quote} ${q.text}`.toLowerCase(), words)) : [];
      if (!hit && !found.length) return [];
      const isOpen = open === s.id || (words.length > 0 && !hit);
      const shown = open === s.id ? quotes : isOpen ? found.slice(0, 6) : [];
      return [{ kind: "source", s, quotes: quotes.length, open: isOpen }, ...shown.map((q): Row => ({ kind: "quote", s, q }))];
    });
  }, [sources, query, open, adding]);

  useEffect(() => setIndex((i) => Math.max(0, Math.min(i, rows.length - 1))), [rows.length]);
  useEffect(() => {
    listRef.current?.querySelector(".active")?.scrollIntoView({ block: "nearest" });
  }, [index, open]);

  const row = rows[index];
  const pageNow = page ?? (row?.kind === "quote" ? row.q.page : "");
  const works = useMemo(() => worksOf(sources), [sources]);
  const preview = row
    ? inText([{ id: row.s.id, page: pageNow }], works.filter((w) => w.id === row.s.id || citedIds.includes(w.id)), style, authorNamed)
    : [];

  const move = (i: number) => {
    setIndex(i);
    setPage(null);
  };
  const pick = (r: Row | undefined, citeOnly = false) => {
    if (!r) return;
    onPick({
      id: r.s.id,
      page: (page ?? (r.kind === "quote" ? r.q.page : "")).trim(),
      authorNamed,
      quote: r.kind === "quote" && !citeOnly ? r.q.quote : undefined,
    });
  };
  const toggle = (s: Source) => {
    setOpen(open === s.id ? null : s.id);
    // Closing the one above moves this row up.
    const at = rows.filter((r) => r.kind === "source" || r.s.id === s.id).findIndex((r) => r.kind === "source" && r.s.id === s.id);
    move(open && open !== s.id ? at : rows.findIndex((r) => r.kind === "source" && r.s.id === s.id));
  };

  return (
    <div className="overlay-backdrop palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        className="palette cite-picker"
        role="dialog"
        aria-modal="true"
        aria-label={adding ? "Add another source to the citation" : "Cite a source"}
        data-testid="cite-picker"
        onKeyDown={(e) => {
          if (e.key !== "Enter" || (e.target as HTMLElement).closest("button, select")) return;
          e.preventDefault();
          pick(row, e.shiftKey);
        }}
      >
        <div className="palette-search">
          <Icon name="cite" size={18} />
          <input
            ref={inputRef}
            value={query}
            placeholder={adding ? "Which source to add?" : "Find a source, or words from a quote"}
            aria-label="Find a source or a quote"
            role="combobox"
            aria-expanded="true"
            aria-controls="cite-list"
            aria-activedescendant={row ? `cite-row-${index}` : undefined}
            data-testid="cite-search"
            onChange={(e) => {
              setQuery(e.target.value);
              move(0);
            }}
            onKeyDown={(e) => {
              const atEnd = e.currentTarget.selectionStart === query.length;
              if (e.key === "ArrowDown") move(Math.min(rows.length - 1, index + 1));
              else if (e.key === "ArrowUp") move(Math.max(0, index - 1));
              else if (e.key === "ArrowRight" && atEnd && row?.kind === "source" && open !== row.s.id && row.quotes) toggle(row.s);
              else if (e.key === "ArrowLeft" && !query && row && open === row.s.id) toggle(row.s);
              else return;
              e.preventDefault();
            }}
          />
          <select
            className="cite-style"
            value={style}
            onChange={(e) => onStyle(e.target.value as CiteStyle)}
            aria-label="Citation style"
            data-testid="cite-style"
          >
            {CITE_STYLES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        {sources.length === 0 ? (
          <div className="cite-empty">
            <p>
              <strong>No sources in this paper yet.</strong> Add what you're reading and Inkling finds the quotes worth citing, or
              type in the details of a book you have beside you.
            </p>
            <div className="cite-empty-actions">
              <button type="button" className="btn btn-primary" onClick={onSources} data-testid="cite-add-sources">
                <Icon name="plus" size={16} /> Add sources
              </button>
              <button type="button" className="btn" onClick={onManual} data-testid="cite-manual">
                Type in the details
              </button>
            </div>
          </div>
        ) : (
          <>
            <ul id="cite-list" ref={listRef} role="listbox" className="palette-list cite-list">
              {rows.length === 0 && <li className="palette-empty">Nothing in your sources matches “{query}”.</li>}
              {rows.map((r, i) => (
                <li
                  key={r.kind === "source" ? r.s.id : `${r.s.id}-${r.q.quote}`}
                  id={`cite-row-${i}`}
                  role="option"
                  aria-selected={i === index}
                  className={`${r.kind === "source" ? "cite-source" : "cite-quote"}${i === index ? " active" : ""}`}
                  onClick={() => move(i)}
                  onDoubleClick={() => pick(r)}
                  data-testid={r.kind === "source" ? "cite-source" : "cite-quote"}
                >
                  {r.kind === "source" ? (
                    <>
                      <span className="cite-source-main">
                        <span className="cite-source-name">{sourceLabel(r.s)}</span>
                        <span className="cite-source-title">{detailsOf(r.s).title}</span>
                      </span>
                      {r.quotes > 0 && (
                        <button
                          type="button"
                          tabIndex={-1}
                          className="cite-more"
                          aria-expanded={r.open}
                          onClick={(e) => {
                            e.stopPropagation();
                            toggle(r.s);
                            inputRef.current?.focus();
                          }}
                          data-testid="cite-quotes"
                        >
                          {r.quotes} quote{r.quotes === 1 ? "" : "s"}
                          <Icon name="chevron" size={14} />
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <span className="cite-quote-text">“{r.q.quote}”</span>
                      <span className="cite-quote-page">
                        {r.q.page ? `p. ${r.q.page}` : "no page"}
                        {r.q.unchecked ? " · check it against the page" : ""}
                      </span>
                    </>
                  )}
                </li>
              ))}
            </ul>
            <div className="cite-foot">
              <label className="cite-page">
                Page
                <input value={pageNow} onChange={(e) => setPage(e.target.value)} placeholder="none" data-testid="cite-page" />
              </label>
              <label className="cite-named" title="For “Chen argues that… (12)”">
                <input type="checkbox" checked={authorNamed} onChange={(e) => setAuthorNamed(e.target.checked)} data-testid="cite-named" />
                My sentence names the author
              </label>
              <span className="cite-preview" data-testid="cite-preview">
                <Cited runs={preview} />
              </span>
              {row?.kind === "quote" && (
                <button type="button" className="btn btn-sm" onClick={() => pick(row, true)} title="Shift+Enter">
                  Cite only
                </button>
              )}
              <button type="button" className="btn btn-sm btn-primary" disabled={!row} onClick={() => pick(row)} data-testid="cite-insert">
                {adding ? "Add" : row?.kind === "quote" ? "Quote and cite" : "Cite"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
