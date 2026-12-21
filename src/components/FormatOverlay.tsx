// Paper format: MLA, APA or Chicago. Sets how citations look, the heading or
// title page, and the page numbers, with the first page drawn as you type.

import { useState } from "react";
import type { PaperFormat } from "../types";
import { CITE_STYLES, styleOf, type CiteStyle } from "../../shared/cite";
import { dateFor, frontOf, headerName, skipsFirst } from "../../shared/front";
import { useFocusTrap } from "./useFocusTrap";
import { PaperFront } from "./PaperFront";

const ME_KEY = "inkling.me";
/** Your name and school, filled in on the next paper too. Kept on this computer. */
export function loadMe(): { author: string; school: string } {
  try {
    const v = JSON.parse(localStorage.getItem(ME_KEY) ?? "{}") as { author?: unknown; school?: unknown };
    return { author: typeof v.author === "string" ? v.author : "", school: typeof v.school === "string" ? v.school : "" };
  } catch {
    return { author: "", school: "" };
  }
}

const TEXT = [
  ["author", "Your name"],
  ["instructor", "Instructor"],
  ["course", "Course"],
  ["school", "School"],
  ["date", "Date"],
] as const;

export function FormatOverlay({
  format,
  title,
  sample,
  classLook,
  onSave,
  onClose,
}: {
  format: PaperFormat;
  /** From the heading the paper opens with. */
  title: string;
  /** The paper's first words, for the picture of the page. */
  sample: string;
  /** Times, double spaced and indented already. */
  classLook: boolean;
  onSave: (f: PaperFormat, setLook: boolean) => void;
  onClose: () => void;
}) {
  // The first time, everything a class paper needs is ticked and ready.
  const fresh = !format.front && !format.pageNumbers && !format.author;
  const [f, setF] = useState<PaperFormat>(() =>
    fresh ? { ...format, ...loadMe(), front: true, pageNumbers: true, date: dateFor(format.style, new Date()) } : format,
  );
  const [look, setLook] = useState(!classLook);
  const ref = useFocusTrap<HTMLFormElement>(onClose);
  const set = (patch: Partial<PaperFormat>) => setF((x) => ({ ...x, ...patch }));
  const setStyle = (style: CiteStyle) => {
    // A date we wrote follows the style; one you typed stays.
    const today = new Date();
    set({ style, date: f.date === dateFor(f.style, today) ? dateFor(style, today) : f.date });
  };
  const front = frontOf(f, title);
  const name = headerName(f);
  const number = f.pageNumbers && !skipsFirst(f, title);

  return (
    <div className="overlay-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form
        ref={ref}
        className="overlay format"
        role="dialog"
        aria-modal="true"
        aria-label="Paper format"
        data-testid="format"
        onSubmit={(e) => {
          e.preventDefault();
          localStorage.setItem(ME_KEY, JSON.stringify({ author: f.author, school: f.school }));
          onSave(f, look && !classLook);
        }}
      >
        <h1>Paper format</h1>
        <p className="muted">Pick the style your class uses. Citations, the list of sources and the first page follow it.</p>
        <div className="format-body">
          <div>
            <div className="seg" role="radiogroup" aria-label="Style">
              {CITE_STYLES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  role="radio"
                  aria-checked={f.style === s.id}
                  className={`seg-item${f.style === s.id ? " on" : ""}`}
                  onClick={() => setStyle(s.id)}
                  data-testid={`format-${s.id}`}
                >
                  {s.label}
                </button>
              ))}
            </div>
            <label className="settings-check">
              <input type="checkbox" checked={f.front} onChange={(e) => set({ front: e.target.checked })} data-testid="format-front" />
              {f.style === "mla" ? "Heading above the title" : "Title page"}
            </label>
            <label className="settings-check">
              <input type="checkbox" checked={f.pageNumbers} onChange={(e) => set({ pageNumbers: e.target.checked })} data-testid="format-numbers" />
              Page numbers{f.style === "mla" ? " with your surname" : ""}, in Word and PDF
            </label>
            {!classLook && (
              <label className="settings-check">
                <input type="checkbox" checked={look} onChange={(e) => setLook(e.target.checked)} data-testid="format-look" />
                Times New Roman, double spaced, first lines indented
              </label>
            )}
            <div className="format-fields">
              {TEXT.filter(([k]) => k !== "school" || f.style !== "mla").map(([k, label]) => (
                <div key={k}>
                  <label htmlFor={`format-${k}`}>{label}</label>
                  <input id={`format-${k}`} value={f[k]} onChange={(e) => set({ [k]: e.target.value })} data-testid={`format-in-${k}`} />
                </div>
              ))}
            </div>
          </div>
          <div className="format-preview" aria-hidden="true">
            <div className="format-page">
              {number && (
                <div className="format-number">
                  {name} 1
                </div>
              )}
              {front && <PaperFront front={front} />}
              {front?.kind !== "page" && (
                <>
                  <p className="format-title">{title || "Your title"}</p>
                  <p className="format-sample">{sample || "The first words of your paper."}</p>
                </>
              )}
            </div>
            {f.front && !title && (
              <p className="muted format-hint">The title comes from the heading at the top of your paper. Make your first line a Heading 1.</p>
            )}
          </div>
        </div>
        <div className="cf-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" data-testid="format-save">
            Use {styleOf(f.style).label}
          </button>
        </div>
      </form>
    </div>
  );
}
