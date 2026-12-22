import { AI_CHECKS, type AiCheck } from "../lib/proofreader";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { COMMANDS, defaultSettings, validateSettings } from "../commands/registry";
import type { CommandId, Settings } from "../types";
import { DEFAULT_VIEW, DIALECTS, DOC_FONTS, PAGE_MAX, PAGE_MIN, SPACINGS, THEMES, zoomLabel, type View } from "../lib/view";
import { useFocusTrap } from "./useFocusTrap";
import { AiSettingsSection } from "./AiSettingsSection";
import { UpdatesSection } from "./UpdatesSection";
import { UsageSection } from "./UsageSection";
import type { UpdateState } from "../lib/desktop";
import { Icon, type IconName } from "./Icon";
import { checker } from "../lib/checker";
import { KindsSection } from "./KindsSection";
import { InkySection } from "./InkySection";
import { AccountSection } from "./AccountSection";
import { IS_SITE } from "../lib/account";
import { named, useMe } from "../lib/me";
import { manyOf, type Kinds } from "../lib/kinds";
import type { WritingMode } from "../../shared/modes";

export type SettingsSection = "appearance" | "inky" | "kinds" | "writing" | "ai" | "usage" | "page" | "keys" | "papers" | "account" | "updates" | "log";

const SECTIONS: { id: SettingsSection; label: string; icon: IconName }[] = [
  { id: "appearance", label: "Appearance", icon: "sun" },
  { id: "inky", label: "Inky", icon: "spark" },
  { id: "kinds", label: "Kinds of writing", icon: "panel" },
  { id: "writing", label: "Spelling & grammar", icon: "spell" },
  { id: "ai", label: "AI", icon: "chat" },
  { id: "usage", label: "Token usage", icon: "stats" },
  { id: "keys", label: "Keys", icon: "keyboard" },
  { id: "page", label: "Page", icon: "file" },
  { id: "papers", label: "Papers & export", icon: "download" },
  { id: "account", label: "Account", icon: "account" },
  { id: "updates", label: "Updates", icon: "update" },
  { id: "log", label: "Command log", icon: "history" },
];
/** The website is always the newest version. */
const NAV = SECTIONS.filter((s) => !IS_SITE || s.id !== "updates");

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
  onDocx,
  onPdf,
  onRequests,
  onTour,
  update: updateState,
  saveFirst,
  section,
  hasPaper,
  kinds,
  onKinds,
  mode,
}: {
  /** A paper is open: there's something to export. */
  hasPaper: boolean;
  /** Your defaults for each kind of writing. */
  kinds: Kinds;
  onKinds: (k: Kinds) => void;
  /** The kind of the open paper. */
  mode?: WritingMode;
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
  onDocx: () => void;
  onPdf: () => void;
  /** Opens the list of feature requests. */
  onRequests: () => void;
  onTour: () => void;
  /** The desktop app's update state (null in the browser). */
  update: UpdateState | null;
  /** Saves the open paper (before an update restarts the app). */
  saveFirst: () => Promise<void>;
  /** Open scrolled to this section. */
  section?: SettingsSection;
}) {
  useMe(); // its name is in the list of sections
  const [draft, setDraft] = useState<Settings>(settings);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const triggerRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // From the keyboard (trigger then ,) the cursor starts in the trigger box;
  // from a button or the menu, in the section asked for.
  const ref = useFocusTrap<HTMLDivElement>(onClose, () =>
    section
      ? (bodyRef.current?.querySelector<HTMLElement>(section === "inky" ? "#inky-name" : `[data-section="${section}"] :is(input, select, button:not([disabled]))`) ?? null)
      : triggerRef.current,
  );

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
  const [active, setActive] = useState<SettingsSection>(section ?? (focusAi ? "ai" : "keys"));
  const jump = (id: SettingsSection, smooth = true) => {
    setActive(id);
    const el = bodyRef.current?.querySelector<HTMLElement>(`[data-section="${id}"]`);
    el?.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" });
  };
  useLayoutEffect(() => {
    if (section) jump(section, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // The nav follows the scrolling.
  const onScroll = () => {
    const body = bodyRef.current;
    if (!body) return;
    const top = body.getBoundingClientRect().top + 40;
    let cur: SettingsSection = NAV[0].id;
    for (const n of NAV) {
      const el = body.querySelector<HTMLElement>(`[data-section="${n.id}"]`);
      if (el && el.getBoundingClientRect().top <= top) cur = n.id;
    }
    if (body.scrollTop + body.clientHeight >= body.scrollHeight - 4) cur = NAV[NAV.length - 1].id;
    setActive(cur);
  };

  return (
    <div className="overlay-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="overlay settings" role="dialog" aria-modal="true" aria-labelledby="settings-title">
        <nav className="settings-nav" aria-label="Settings sections">
          <h1 id="settings-title">Settings</h1>
          {NAV.map((n) => (
            <button
              key={n.id}
              type="button"
              tabIndex={-1}
              className={`settings-nav-item${active === n.id ? " active" : ""}`}
              onClick={() => jump(n.id)}
              data-testid={`settings-nav-${n.id}`}
            >
              <Icon name={n.icon} size={16} />
              {named(n.label)}
            </button>
          ))}
          <button type="button" tabIndex={-1} className="settings-close icon-btn" aria-label="Close settings" onClick={onClose}>
            <Icon name="x" size={18} />
          </button>
        </nav>
        <div className="settings-body" ref={bodyRef} onScroll={onScroll}>
        <Section id="appearance" title="Appearance">
          <div className="seg" role="radiogroup" aria-label="Theme">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={view.theme === t.id}
                className={`seg-item${view.theme === t.id ? " on" : ""}`}
                onClick={() => onView((v) => ({ ...v, theme: t.id }))}
                data-testid={`theme-${t.id}`}
              >
                <Icon name={t.id === "light" ? "sun" : t.id === "dark" ? "moon" : "settings"} size={15} />
                {t.label}
              </button>
            ))}
          </div>
          <div className="settings-pair">
            <div>
              <label htmlFor="doc-font">Font of the paper</label>
              <select
                id="doc-font"
                value={view.font}
                onChange={(e) => onView((v) => ({ ...v, font: e.target.value as View["font"] }))}
                data-testid="doc-font"
              >
                {DOC_FONTS.map((f) => (
                  <option key={f.id} value={f.id} style={{ fontFamily: f.css }}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="doc-spacing">Line spacing</label>
              <select
                id="doc-spacing"
                value={view.spacing}
                onChange={(e) => onView((v) => ({ ...v, spacing: e.target.value as View["spacing"] }))}
                data-testid="doc-spacing"
              >
                {SPACINGS.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {hasPaper && kinds[mode ?? "essay"]?.look && (
            <p className="muted">Your {manyOf(mode ?? "essay")} have a look of their own, so the font and spacing here are theirs.</p>
          )}
          <p className="muted">The font and spacing carry over to Word and PDF exports. For most class papers (MLA, APA): Times New Roman, double spaced, first lines indented.</p>
          <div className="settings-actions">
            <button
              type="button"
              className="btn"
              onClick={() => onView((v) => ({ ...v, font: "times", spacing: "double", indentAll: true, textSize: 17 }))}
              data-testid="preset-mla"
            >
              Use the class paper style
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => onView((v) => ({ ...v, font: DEFAULT_VIEW.font, spacing: DEFAULT_VIEW.spacing, indentAll: false, textSize: DEFAULT_VIEW.textSize }))}
            >
              Back to Inkling's style
            </button>
          </div>
          <label className="settings-check">
            <input type="checkbox" checked={view.sheet} onChange={(e) => onView((v) => ({ ...v, sheet: e.target.checked }))} data-testid="sheet" />
            Show the paper as a sheet
          </label>
          <label className="settings-check">
            <input type="checkbox" checked={view.toolbar} onChange={(e) => onView((v) => ({ ...v, toolbar: e.target.checked }))} data-testid="show-toolbar" />
            Show the toolbar (everything in it also has a key, and is in the command palette)
          </label>
        </Section>

        <InkySection onRequests={onRequests} onTour={onTour} />

        <KindsSection kinds={kinds} onChange={onKinds} start={mode ?? "essay"} view={view} />

        <Section id="writing" title="Spelling and grammar">
          <p className="muted">
            Inkling underlines spelling mistakes in red and grammar in blue as you write. Click one, or press F7, for suggestions. The
            check runs on this computer: your writing isn't sent anywhere for it.
          </p>
          <label className="settings-check">
            <input type="checkbox" checked={view.check} onChange={(e) => onView((v) => ({ ...v, check: e.target.checked }))} data-testid="check-on" />
            Check spelling and grammar as I write
          </label>
          <div className="settings-pair">
            <div>
              <label htmlFor="check-dialect">Language</label>
              <select
                id="check-dialect"
                value={view.dialect}
                onChange={(e) => onView((v) => ({ ...v, dialect: e.target.value as View["dialect"] }))}
                data-testid="check-dialect"
              >
                {DIALECTS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <Dictionary />
          <div className="settings-pair">
            <div>
              <label htmlFor="ai-proof">AI proofreading</label>
              <select id="ai-proof" value={view.aiCheck} onChange={(e) => onView((v) => ({ ...v, aiCheck: e.target.value as AiCheck }))} data-testid="ai-proof">
                {AI_CHECKS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="muted">
            The AI reads each paragraph once you finish it, and marks in orange what the check above can't see: a wrong word, a slip in
            tense, a sentence that broke. When this is on, your paragraphs are sent to your AI provider with your key. It never touches quotations or
            your style, and anything it fixes is marked, with your words one click away.
          </p>
          <p className="muted">
            It also looks up words the spelling check doesn't know, and adds the real ones, such as names and terms, to your
            dictionary. A word you take out stays out.
          </p>
        </Section>

        <div data-section="ai">
          <AiSettingsSection focusKey={focusAi} onChanged={onAiChanged} />
        </div>

        <UsageSection />

        <section data-section="keys">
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
              <KeyRow key={c.id} id={c.id} label={named(c.label)} value={draft.keys[c.id]} trigger={draft.trigger} onChange={setKey} />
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

        <section data-section="page">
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

        <section data-section="papers">
          {hasPaper && (
          <>
          <h2>Get the paper out</h2>
          <div className="settings-actions">
            <button type="button" onClick={() => onDocx()} data-testid="download-docx">
              Download Word (.docx)
            </button>
            <button type="button" onClick={() => onPdf()} data-testid="download-pdf">
              Save as PDF
            </button>
            <button type="button" onClick={async () => flash((await onCopy()) ? "Copied as rich text." : "Copy failed.")} data-testid="copy-rich">
              Copy as rich text
            </button>
            <button type="button" onClick={() => onMarkdown()} data-testid="download-md">
              Download Markdown
            </button>
          </div>
          </>
          )}
          <h2 className={hasPaper ? "settings-sub" : undefined}>Your papers</h2>
          <p className="muted">
            {IS_SITE
              ? "Papers are saved in this browser and in your account. A backup is one file with every paper, its sources, plan and chat: yours to keep, whatever happens to the account."
              : "Papers are saved on this computer, in this app (or this browser). A backup is one file with every paper, its sources, plan and chat: keep it somewhere safe, or restore it in the desktop app or another browser to move your papers there."}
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

        <Section id="account" title="Account">
          <AccountSection />
        </Section>

        {!IS_SITE && (
          <section data-section="updates">
            <h2>Updates</h2>
            <UpdatesSection update={updateState} saveFirst={saveFirst} />
          </section>
        )}

        <section data-section="log">
          <h2>Command log</h2>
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
          <span>Changes are saved as you make them.</span>
        </div>
        </div>
      </div>
    </div>
  );
}

/** The words you've added, each with a way to take it back out. */
function Dictionary() {
  const [words, setWords] = useState(checker.words);
  const found = words.filter((w) => checker.aiWords.has(w));
  const [adding, setAdding] = useState("");
  useLayoutEffect(() => checker.subscribe(() => setWords(checker.words)), []);
  return (
    <div className="dictionary">
      <h3>Your dictionary</h3>
      <p className="muted">Words here are never marked as misspelled: names, terms from your class.</p>
      <form
        className="dict-add"
        onSubmit={(e) => {
          e.preventDefault();
          if (adding.trim()) void checker.addWord(adding.trim());
          setAdding("");
        }}
      >
        <input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Add a word" aria-label="Add a word" data-testid="dict-input" />
        <button type="submit" className="btn btn-ghost" disabled={!adding.trim()}>
          Add
        </button>
      </form>
      {words.length ? (
        <ul className="dict-words">
          {words.map((w) => (
            <li key={w} className={checker.aiWords.has(w) ? "found" : undefined} data-testid="dict-word">
              <span title={checker.aiWords.has(w) ? "Added by AI proofreading" : undefined}>{w}</span>
              <button type="button" className="icon-btn" aria-label={`Remove ${w}`} title="Remove" onClick={() => void checker.removeWords([w])}>
                <Icon name="x" size={14} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted">No words yet. “Add to dictionary” on an underlined word puts it here.</p>
      )}
      {found.length > 0 && (
        <p className="muted dict-found">
          <span className="dict-dot" aria-hidden="true" /> Added by AI proofreading.{" "}
          <button type="button" className="link-btn" onClick={() => void checker.removeWords(found)} data-testid="dict-remove-found">
            Take {found.length === 1 ? "it" : "them"} out
          </button>
        </p>
      )}
    </div>
  );
}

function Section({ id, title, children }: { id: SettingsSection; title: string; children: ReactNode }) {
  return (
    <section data-section={id}>
      <h2>{title}</h2>
      {children}
    </section>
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
