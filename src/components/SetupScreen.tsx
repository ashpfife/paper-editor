import { useRef, useState } from "react";
import type { Doc } from "../types";
import { ACCEPT } from "../lib/extract";
import { useFocusTrap } from "./useFocusTrap";

export type SetupInput = { assignment: string; thesis: string; points: string[]; sourceFolder: string };

export function SetupScreen({
  doc,
  isNew,
  sourceNames,
  opening,
  suggestedFolder,
  onAddFiles,
  onSubmit,
  onClose,
}: {
  doc: Doc;
  isNew: boolean;
  sourceNames: string[];
  opening: number;
  /** Offered as the folder for a new paper (it can arrive after the screen opens). */
  suggestedFolder?: string;
  onAddFiles: (files: File[]) => Promise<string[]>;
  onSubmit: (s: SetupInput) => void;
  onClose: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileErrors, setFileErrors] = useState<string[]>([]);
  const [assignment, setAssignment] = useState(doc.setup.assignment);
  const [thesis, setThesis] = useState(doc.setup.thesis);
  const [points, setPoints] = useState(doc.setup.points.join("\n"));
  // null = untouched: a new paper shows the suggested folder until it's edited.
  const [folderEdit, setFolderEdit] = useState<string | null>(doc.sourceFolder ?? null);
  const folder = folderEdit ?? (isNew ? (suggestedFolder ?? "") : "");
  const assignmentRef = useRef<HTMLTextAreaElement>(null);
  const submit = () =>
    onSubmit({
      assignment: assignment.trim(),
      thesis: thesis.trim(),
      points: points.split("\n").map((p) => p.trim()).filter(Boolean),
      sourceFolder: folder.trim().replace(/^"(.*)"$/, "$1"),
    });
  const ref = useFocusTrap<HTMLDivElement>(isNew ? submit : onClose, () => assignmentRef.current);

  const pointCount = points.split("\n").filter((p) => p.trim()).length;

  return (
    <div className="overlay-backdrop setup-backdrop">
      <div
        ref={ref}
        className="overlay setup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="setup-title"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            submit();
          }
        }}
      >
        <h1 id="setup-title">{isNew ? "New paper" : "Setup"}</h1>
        <p className="muted">Every field is optional. The thesis and points are yours; the tool never writes them.</p>

        <label htmlFor="setup-assignment">Assignment</label>
        <textarea
          id="setup-assignment"
          ref={assignmentRef}
          value={assignment}
          onChange={(e) => setAssignment(e.target.value)}
          placeholder="Paste the assignment or rubric"
          rows={7}
          data-testid="setup-assignment"
        />

        <label htmlFor="setup-thesis">
          Thesis <span className="muted">— your claim, and if you like, why you hold it</span>
        </label>
        <textarea
          id="setup-thesis"
          value={thesis}
          onChange={(e) => setThesis(e.target.value)}
          placeholder="Your claim in a sentence, then a few lines on the reasoning, in your own words"
          rows={3}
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
          Points <span className="muted">— three to six, one per line{pointCount ? ` (${pointCount})` : ""}</span>
        </label>
        <textarea
          id="setup-points"
          value={points}
          onChange={(e) => setPoints(e.target.value)}
          rows={6}
          data-testid="setup-points"
        />

        <label htmlFor="setup-folder">
          Sources folder <span className="muted">— put your PDFs, Word files and notes here; each is read in full against your thesis</span>
        </label>
        <input
          id="setup-folder"
          value={folder}
          onChange={(e) => setFolderEdit(e.target.value)}
          placeholder={suggestedFolder ?? "Full path of a folder, e.g. C:\\Users\\you\\Documents\\Sources"}
          spellCheck={false}
          data-testid="setup-folder"
        />

        <div className="setup-sources">
          <button id="setup-add-sources" type="button" onClick={() => fileRef.current?.click()} data-testid="setup-add-sources">
            Add source files…
          </button>
          <span className="muted" data-testid="setup-source-names">
            {sourceNames.length ? sourceNames.join(", ") : "PDF, Word, text or images"}
            {opening ? " · opening…" : ""}
          </span>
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
        </div>
        {fileErrors.map((m) => (
          <p key={m} className="error" role="alert">
            {m}
          </p>
        ))}

        <div className="overlay-foot">
          <span>
            <kbd>Tab</kbd> next field
          </span>
          <span>
            <kbd>Ctrl</kbd>+<kbd>Enter</kbd> {isNew ? "start writing" : "save"}
          </span>
          <span>
            <kbd>Esc</kbd> {isNew ? "skip" : "cancel"}
          </span>
        </div>
      </div>
    </div>
  );
}
