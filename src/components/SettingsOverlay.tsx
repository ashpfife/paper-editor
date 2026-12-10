import { useRef, useState } from "react";
import { COMMANDS, defaultSettings, validateSettings } from "../commands/registry";
import type { CommandId, Settings } from "../types";
import { DEFAULT_VIEW, PAGE_MAX, PAGE_MIN, zoomLabel, type View } from "../lib/view";
import { useFocusTrap } from "./useFocusTrap";
import { AiSettingsSection } from "./AiSettingsSection";

export function SettingsOverlay({
  settings,
  onChange,
  view,
  onView,
  focusAi,
  onAiChanged,
  onClose,
  onCopy,
  onMarkdown,
  onExportLog,
  onBackup,
  onRestore,
}: {
  settings: Settings;
  onChange: (s: Settings) => void;
  view: View;
  onView: (fn: (v: View) => View) => void;
  /** Opened from "add a key": start in the key box. */
  focusAi?: boolean;
  onAiChanged: () => void;
  onClose: () => void;
  onCopy: () => Promise<boolean>;
  onMarkdown: () => void;
  onExportLog: () => Promise<number>;
  /** Saves every paper to one file; resolves to how many. */
  onBackup: () => Promise<number>;
  /** Adds the papers in a backup file; resolves to a message. */
  onRestore: (file: File) => Promise<string>;
}) {
  const [draft, setDraft] = useState<Settings>(settings);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const triggerRef = useRef<HTMLInputElement>(null);
  const ref = useFocusTrap<HTMLDivElement>(onClose, () => triggerRef.current);

  // Changes apply as soon as they are valid.
  const update = (next: Settings) => {
    setDraft(next);
    const err = validateSettings(next);
    setError(err);
    if (!err) onChange(next);
  };
  const setKey = (id: CommandId, value: string) => update({ ...draft, keys: { ...draft.keys, [id]: lastChar(value) } });
  const restoreRef = useRef<HTMLInputElement>(null);
  const flash = (msg: string, ms = 2500) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), ms);
  };

  return (
    <div className="overlay-backdrop">
      <div ref={ref} className="overlay settings" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <h1 id="settings-title">Settings</h1>

        <AiSettingsSection focusKey={focusAi} onChanged={onAiChanged} />

        <section>
          <h2>Keys</h2>
          <div className="key-grid">
            <label htmlFor="key-trigger">Trigger</label>
            <input
              id="key-trigger"
              ref={triggerRef}
              className="key-input"
              value={draft.trigger}
              onFocus={(e) => e.target.select()}
              onChange={(e) => update({ ...draft, trigger: lastChar(e.target.value) })}
              aria-describedby="trigger-help"
              data-testid="settings-trigger"
            />
            <span id="trigger-help" className="muted">
              Any one character that isn't a letter or digit. <kbd>\</kbd> needs no Shift.
            </span>
            {COMMANDS.map((c) => (
              <KeyRow key={c.id} id={c.id} label={c.label} value={draft.keys[c.id]} trigger={draft.trigger} onChange={setKey} />
            ))}
          </div>
          <div className="settings-actions">
            <button type="button" onClick={() => update(defaultSettings())}>
              Reset keys to defaults
            </button>
          </div>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </section>

        <section>
          <h2>Page</h2>
          <label className="settings-check">
            <input
              type="checkbox"
              checked={view.indentAll}
              onChange={(e) => onView((v) => ({ ...v, indentAll: e.target.checked }))}
              data-testid="indent-all"
            />
            Indent the first line of every paragraph
          </label>
          <label htmlFor="page-width">
            Page width <span className="muted">— {view.pageWidth}px of text; the margins are the rest</span>
          </label>
          <input
            id="page-width"
            type="range"
            min={PAGE_MIN}
            max={PAGE_MAX}
            step={10}
            value={view.pageWidth}
            onChange={(e) => onView((v) => ({ ...v, pageWidth: Number(e.target.value) }))}
            data-testid="page-width"
          />
          <p className="muted">
            Or drag the left or right edge of the text on the page (double-click an edge to reset).
          </p>
          <p className="muted">
            Tab indents the paragraph the cursor is in (first line, then the whole paragraph); Shift+Tab takes it back out.
            Indents carry over when you copy as rich text.
          </p>
          <p className="muted">
            Zoom {zoomLabel(view.zoom)} (<kbd>Ctrl</kbd>+<kbd>-</kbd> / <kbd>Ctrl</kbd>+<kbd>=</kbd> / <kbd>Ctrl</kbd>+<kbd>0</kbd>), text{" "}
            {view.textSize}px (<kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>&lt;</kbd> / <kbd>&gt;</kbd>). Drag the edge of the chat or side
            panel to resize it.
          </p>
          <div className="settings-actions">
            <button
              type="button"
              onClick={() => onView((v) => ({ ...DEFAULT_VIEW, indentAll: v.indentAll }))}
              data-testid="reset-view"
            >
              Reset zoom, text size, page width and side widths
            </button>
          </div>
        </section>

        <section>
          <h2>Get the paper out</h2>
          <div className="settings-actions">
            <button type="button" onClick={async () => flash((await onCopy()) ? "Copied as rich text." : "Copy failed.")} data-testid="copy-rich">
              Copy as rich text
            </button>
            <button type="button" onClick={() => onMarkdown()} data-testid="download-md">
              Download Markdown
            </button>
          </div>
        </section>

        <section>
          <h2>Your papers</h2>
          <p className="muted">
            Papers are saved on this computer, in this app (or this browser). A backup is one file with every paper, its
            sources, plan and chat: keep it somewhere safe, or restore it in the desktop app or another browser to move
            your papers there.
          </p>
          <div className="settings-actions">
            <button type="button" onClick={async () => flash(`Saved a backup of ${await onBackup()} papers.`)} data-testid="backup">
              Save a backup of all papers
            </button>
            <button type="button" onClick={() => restoreRef.current?.click()} data-testid="restore">
              Restore from a backup…
            </button>
            <input
              ref={restoreRef}
              type="file"
              accept=".json,application/json"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) flash(await onRestore(f), 6000);
              }}
              data-testid="restore-file"
            />
          </div>
        </section>

        <section>
          <h2>Usage log</h2>
          <p className="muted">Which commands ran, how fast, and whether a result was taken. No draft text.</p>
          <div className="settings-actions">
            <button
              type="button"
              onClick={async () => flash(`Exported ${await onExportLog()} events.`)}
              data-testid="export-log"
            >
              Export log as JSON
            </button>
          </div>
        </section>

        {notice && (
          <p className="notice" role="status">
            {notice}
          </p>
        )}
        <div className="overlay-foot">
          <span>
            <kbd>Tab</kbd> move
          </span>
          <span>
            <kbd>Enter</kbd> press a button
          </span>
          <span>
            <kbd>Esc</kbd> close
          </span>
        </div>
      </div>
    </div>
  );
}

function KeyRow({
  id,
  label,
  value,
  trigger,
  onChange,
}: {
  id: CommandId;
  label: string;
  value: string;
  trigger: string;
  onChange: (id: CommandId, v: string) => void;
}) {
  return (
    <>
      <label htmlFor={`key-${id}`}>{label}</label>
      <input
        id={`key-${id}`}
        className="key-input"
        value={value}
        onFocus={(e) => e.target.select()}
        onChange={(e) => onChange(id, e.target.value)}
      />
      <span className="muted">
        <kbd>{trigger}</kbd> <kbd>{value || "?"}</kbd>
      </span>
    </>
  );
}

/** Keeps the last character typed, so typing over a selected key replaces it. */
function lastChar(v: string): string {
  const chars = [...v];
  return chars[chars.length - 1] ?? "";
}
