import { useRef, useState } from "react";
import type { Doc } from "../types";
import { FEATURES, featuresOf, modeOf, MODES, type Feature, type WritingMode } from "../../shared/modes";
import { ACCEPT } from "../lib/extract";
import { useFocusTrap } from "./useFocusTrap";
import { Icon } from "./Icon";

export type SetupInput = {
  assignment: string;
  thesis: string;
  points: string[];
  sourceFolder: string;
  mode: WritingMode;
  features?: Partial<Record<Feature, boolean>>;
};

/**
 * What the paper is about. The kind of writing decides which boxes there are
 * and what they're called; each part can also be turned on or off here.
 */
export function SetupScreen({
  doc,
  isNew,
  parts,
  sourceNames,
  opening,
  suggestedFolder,
  onAddFiles,
  onSubmit,
  onImport,
  onClose,
}: {
  doc: Doc;
  isNew: boolean;
  /** Open with the parts to turn on or off showing. */
  parts?: boolean;
  sourceNames: string[];
  opening: number;
  /** Offered as the folder for a new paper (it can arrive after the screen opens). */
  suggestedFolder?: string;
  onAddFiles: (files: File[]) => Promise<string[]>;
  onSubmit: (s: SetupInput) => void;
  /** Opens the plan import, once what's typed here is saved. */
  onImport: () => void;
  onClose: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [mode, setMode] = useState<WritingMode>(modeOf(doc.mode).id);
  const [picked, setPicked] = useState(doc.features);
  const [choosing, setChoosing] = useState(!!parts);
  const [assignment, setAssignment] = useState(doc.setup.assignment);
  const [thesis, setThesis] = useState(doc.setup.thesis);
  const [points, setPoints] = useState(doc.setup.points.join("\n"));
  // null = untouched: a new paper shows the suggested folder until it's edited.
  const [folderEdit, setFolderEdit] = useState<string | null>(doc.sourceFolder ?? null);
  const m = modeOf(mode);
  const has = { assignment: !!doc.setup.assignment, sources: sourceNames.length > 0 };
  const show = featuresOf({ mode, features: picked }, has);
  const folder = folderEdit ?? (isNew && show.sources ? (suggestedFolder ?? "") : "");
  const submit = () =>
    onSubmit({
      assignment: assignment.trim(),
      thesis: thesis.trim(),
      points: points.split("\n").map((p) => p.trim()).filter(Boolean),
      sourceFolder: folder.trim().replace(/^"(.*)"$/, "$1"),
      mode,
      features: picked && Object.keys(picked).length ? picked : undefined,
    });
  const ref = useFocusTrap<HTMLDivElement>(isNew ? submit : onClose, () => boxRef.current?.querySelector<HTMLElement>("textarea, input") ?? null);
  const toggle = (f: Feature) =>
    setPicked((p) => {
      const next = { ...p, [f]: !show[f] };
      // Back to what the kind of writing does by itself: nothing to remember.
      if (next[f] === featuresOf({ mode }, has)[f]) delete next[f];
      return next;
    });

  return (
    <div className="overlay-backdrop setup-backdrop">
      <div
        ref={ref}
        className="overlay setup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="setup-title"
        data-testid="setup"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            submit();
          }
        }}
      >
        <h1 id="setup-title">{isNew ? "New paper" : "Setup"}</h1>
        <p className="muted">
          Fill in what you have, or nothing.{" "}
          <button
            type="button"
            className="link-btn"
            tabIndex={-1}
            onClick={() => {
              submit();
              onImport();
            }}
            data-testid="setup-import"
          >
            Bring in a plan from another AI
          </button>
        </p>

        <div className="mode-picker" role="radiogroup" aria-label="Kind of writing">
          {MODES.map((x) => (
            <button
              key={x.id}
              type="button"
              role="radio"
              aria-checked={x.id === mode}
              className={`own mode-card${x.id === mode ? " on" : ""}`}
              onClick={() => setMode(x.id)}
              data-testid={`mode-${x.id}`}
            >
              <strong>{x.label}</strong>
              <span>{x.hint}</span>
            </button>
          ))}
        </div>

        <div ref={boxRef}>
          {show.assignment && (
            <>
              <label htmlFor="setup-assignment">{m.assignment.label}</label>
              <textarea
                id="setup-assignment"
                value={assignment}
                onChange={(e) => setAssignment(e.target.value)}
                placeholder={m.assignment.placeholder}
                rows={3}
                data-testid="setup-assignment"
              />
            </>
          )}
          {show.thesis && (
            <>
              <label htmlFor="setup-thesis">
                {m.thesis.label} <span className="muted">— {m.thesis.hint}</span>
              </label>
              <textarea
                id="setup-thesis"
                value={thesis}
                onChange={(e) => setThesis(e.target.value)}
                placeholder={m.thesis.placeholder}
                rows={2}
                data-testid="setup-thesis"
                onKeyDown={(e) => {
                  // Enter moves on, like Tab; Shift+Enter starts a new line.
                  if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
                    e.preventDefault();
                    document.getElementById("setup-points")?.focus();
                  }
                }}
              />
              <label htmlFor="setup-points">
                {m.points.label} <span className="muted">— {m.points.hint}</span>
              </label>
              <textarea id="setup-points" value={points} onChange={(e) => setPoints(e.target.value)} rows={2} data-testid="setup-points" />
            </>
          )}
          {show.sources && (
            <>
              <label htmlFor="setup-folder">
                Sources <span className="muted">— add files, or drop them in this folder at any time</span>
              </label>
              <div className="setup-sources">
                <input
                  id="setup-folder"
                  value={folder}
                  onChange={(e) => setFolderEdit(e.target.value)}
                  placeholder={suggestedFolder ?? "Full path of a folder"}
                  title={folder}
                  spellCheck={false}
                  data-testid="setup-folder"
                />
                <button id="setup-add-sources" type="button" className="btn" onClick={() => fileRef.current?.click()} data-testid="setup-add-sources">
                  <Icon name="plus" size={14} /> Add files
                </button>
              </div>
              <p className="setup-files muted" data-testid="setup-source-names">
                {sourceNames.length ? sourceNames.join(", ") : "PDF, Word, text or pictures"}
                {opening ? " · opening…" : ""}
              </p>
              <input
                ref={fileRef}
                type="file"
                multiple
                accept={ACCEPT}
                hidden
                data-testid="setup-source-file"
                onChange={async (e) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = "";
                  if (files.length) setFileErrors(await onAddFiles(files));
                }}
              />
            </>
          )}
        </div>
        {fileErrors.map((x) => (
          <p key={x} className="error" role="alert">
            {x}
          </p>
        ))}

        {choosing && (
          <div className="setup-parts" role="group" aria-label="Parts this paper uses">
            {FEATURES.map((f) => (
              <label key={f.id} className="settings-check">
                <input type="checkbox" checked={show[f.id]} onChange={() => toggle(f.id)} data-testid={`part-${f.id}`} />
                <span>{f.label(m)}</span>
              </label>
            ))}
          </div>
        )}
        <div className="cf-actions setup-actions">
          <button type="button" className="link-btn" aria-expanded={choosing} onClick={() => setChoosing((c) => !c)} data-testid="setup-parts">
            {choosing ? "Hide the parts" : "Turn parts on or off"}
          </button>
          <span className="grow" />
          {!isNew && (
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Cancel
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={submit} title="Ctrl+Enter" data-testid="setup-done">
            {isNew ? "Start writing" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
