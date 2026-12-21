// A source's details for the list of works: only the boxes its kind needs, the
// finished entry as you type, and a place to paste a BibTeX or RIS reference.

import { useRef, useState } from "react";
import {
  CITE_KINDS,
  missingDetails,
  namesText,
  parseNames,
  parseReference,
  styleOf,
  worksList,
  type CiteDetails,
  type CiteKind,
  type CiteStyle,
} from "../../shared/cite";
import { Cited } from "./Cited";

type TextKey = "container" | "publisher" | "year" | "month" | "day" | "volume" | "issue" | "pages" | "doi" | "url";
const FIELDS: Record<CiteKind, TextKey[]> = {
  article: ["container", "year", "month", "day", "volume", "issue", "pages", "doi", "url"],
  book: ["publisher", "year", "doi", "url"],
  chapter: ["container", "publisher", "year", "pages", "doi", "url"],
  web: ["container", "year", "month", "day", "url"],
  report: ["publisher", "year", "doi", "url"],
};
const LABEL: Record<TextKey, string> = {
  container: "Journal",
  publisher: "Publisher",
  year: "Year",
  month: "Month",
  day: "Day",
  volume: "Volume",
  issue: "Issue",
  pages: "Pages",
  doi: "DOI",
  url: "Web address",
};
const HINT: Partial<Record<TextKey, string>> = { pages: "45-67", doi: "10.1000/abc123", url: "https://", year: "2023" };
const WIDE = new Set<TextKey>(["container", "publisher", "doi", "url"]);
const MONTH_NAMES = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleString(undefined, { month: "long" }));

export function DetailsForm({
  details,
  style,
  heading,
  onSave,
  onCancel,
}: {
  details: CiteDetails;
  style: CiteStyle;
  heading: string;
  onSave: (d: CiteDetails) => void;
  onCancel: () => void;
}) {
  const [d, setD] = useState<CiteDetails>(details);
  // Names are typed one to a line; kept as typed until saved.
  const [authors, setAuthors] = useState(namesText(details.authors));
  const [editors, setEditors] = useState(namesText(details.editors));
  const [pasting, setPasting] = useState(false);
  const [pasteError, setPasteError] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const now: CiteDetails = { ...d, authors: parseNames(authors), editors: d.kind === "chapter" ? parseNames(editors) : [] };
  const entry = worksList([{ id: "x", details: now }], style)[0];
  const missing = missingDetails(now);
  const set = (patch: Partial<CiteDetails>) => setD((x) => ({ ...x, ...patch }));

  const field = (k: TextKey) => (
    <div key={k} className={`cf-field${WIDE.has(k) ? " wide" : ""}`}>
      <label htmlFor={`cf-${k}`}>{k === "container" ? CITE_KINDS.find((x) => x.id === d.kind)!.container : LABEL[k]}</label>
      {k === "month" ? (
        <select id="cf-month" value={d.month} onChange={(e) => set({ month: e.target.value })}>
          <option value="">None</option>
          {MONTH_NAMES.map((m, i) => (
            <option key={m} value={String(i + 1)}>
              {m}
            </option>
          ))}
        </select>
      ) : (
        <input id={`cf-${k}`} value={d[k]} placeholder={HINT[k]} onChange={(e) => set({ [k]: e.target.value })} data-testid={`cf-${k}`} />
      )}
    </div>
  );

  return (
    <form
      className="cite-form"
      data-testid="cite-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (now.title.trim()) onSave(now);
        else titleRef.current?.focus();
      }}
      onKeyDown={(e) => {
        // The overlay's own keys (Delete removes a source, Enter reads it again) aren't for typing.
        if (e.key !== "Escape" && e.key !== "Tab") e.stopPropagation();
        if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          e.currentTarget.requestSubmit();
        }
      }}
    >
      <h1>{heading}</h1>
      <p className="muted">
        For the {styleOf(style).list} list. Copy the details from the source's first page, or{" "}
        <button type="button" className="link-btn" onClick={() => setPasting((p) => !p)} data-testid="cf-paste-toggle">
          paste a BibTeX or RIS reference
        </button>
        .
      </p>
      {pasting && (
        <>
          <textarea
            autoFocus
            rows={4}
            className="cf-paste"
            placeholder="@article{… or TY  - JOUR …"
            aria-label="BibTeX or RIS reference"
            data-testid="cf-paste"
            onChange={(e) => {
              const r = parseReference(e.target.value);
              setPasteError(!r && e.target.value.trim().length > 20);
              if (!r) return;
              setD(r);
              setAuthors(namesText(r.authors));
              setEditors(namesText(r.editors));
              setPasting(false);
              requestAnimationFrame(() => titleRef.current?.focus());
            }}
          />
          {pasteError && (
            <p className="muted">That doesn't look like BibTeX or RIS. Look for “Cite” or “Export citation” on the article's page.</p>
          )}
        </>
      )}
      <div className="cf-grid">
        <div className="cf-field wide">
          <label htmlFor="cf-kind">What it is</label>
          <select id="cf-kind" value={d.kind} onChange={(e) => set({ kind: e.target.value as CiteKind })} data-testid="cf-kind">
            {CITE_KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        <div className="cf-field wide">
          <label htmlFor="cf-title">
            Title {style === "apa" && <span className="muted">APA capitalizes only the first word and names</span>}
          </label>
          <input id="cf-title" ref={titleRef} value={d.title} onChange={(e) => set({ title: e.target.value })} data-testid="cf-title" />
        </div>
        <div className="cf-field wide">
          <label htmlFor="cf-authors">
            Authors <span className="muted">one per line, as Last, First</span>
          </label>
          <textarea
            id="cf-authors"
            rows={Math.min(5, Math.max(2, authors.split("\n").length))}
            value={authors}
            placeholder={"Chen, Li\nRuiz, Ana"}
            onChange={(e) => {
              setAuthors(e.target.value);
              set({ etAl: undefined });
            }}
            data-testid="cf-authors"
          />
        </div>
        {d.kind === "chapter" && (
          <div className="cf-field wide">
            <label htmlFor="cf-editors">
              Editors of the book <span className="muted">one per line</span>
            </label>
            <textarea id="cf-editors" rows={2} value={editors} onChange={(e) => setEditors(e.target.value)} />
          </div>
        )}
        {FIELDS[d.kind].map(field)}
      </div>
      <div className="cf-preview" data-testid="cf-preview">
        <span className="cf-preview-label">{styleOf(style).label}</span>
        <p className="works-entry">
          <Cited runs={entry.runs} />
        </p>
        {missing.length > 0 && <p className="cf-missing">Still missing: {missing.join(", ")}.</p>}
      </div>
      <div className="cf-actions">
        <button type="button" className="btn btn-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" data-testid="cf-save">
          Save
        </button>
      </div>
    </form>
  );
}
