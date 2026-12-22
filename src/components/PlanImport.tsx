// Bring in a plan made elsewhere, in any form: paste it, drop it or pick the
// file. One in Inkling's own layout is read at once; anything else, the AI sorts
// into the fields. Nothing changes until the writer has seen what was found.

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Doc } from "../types";
import { MAX_PLAN_CHARS, paragraphTypeLabel } from "../../shared/api";
import { isPlanFile, PLAN_FILE_NAME, planPrompt, readPlan, type PlanFile } from "../../shared/planFile";
import * as api from "../lib/api";
import { modeOf } from "../../shared/modes";
import { planFileText } from "../lib/planImport";
import { isBlank } from "../editor/paragraphs";
import { useFocusTrap } from "./useFocusTrap";
import { Icon } from "./Icon";

/** The parts to fill in; one left out keeps what the paper has. */
export type PlanParts = Partial<PlanFile>;
type Part = Exclude<keyof PlanFile, "mode">;

export function PlanImport({ doc, text, onApply, onClose }: { doc: Doc; text?: string; onApply: (p: PlanParts) => void; onClose: () => void }) {
  const [found, setFound] = useState<PlanFile | null>(() => (text ? readPlan(text) : null));
  /** What was pasted or read from a file. */
  const [raw, setRaw] = useState(text ?? "");
  /** The AI is sorting it. */
  const [sorting, setSorting] = useState<AbortController | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [off, setOff] = useState<Set<Part>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);
  const pasteRef = useRef<HTMLTextAreaElement>(null);
  const applyRef = useRef<HTMLButtonElement>(null);
  const ref = useFocusTrap<HTMLDivElement>(onClose, () => applyRef.current ?? pasteRef.current);
  useEffect(() => () => sorting?.abort(), [sorting]);

  const show = (p: PlanFile) => {
    setFound(p);
    setOff(new Set());
    setError(null);
  };
  /** Its own layout, or close to it, needs no AI. */
  const take = (t: string) => {
    setRaw(t);
    setError(null);
    const p = readPlan(t);
    if (p && (isPlanFile(t) || p.paragraphs.filter((x) => x.idea || x.info).length > 1)) show(p);
  };
  const sort = async () => {
    const t = raw.trim();
    if (!t) return;
    if (t.length > MAX_PLAN_CHARS) return setError("That's too long to be a plan. Paste only the part that plans the paper.");
    const ctrl = new AbortController();
    setSorting(ctrl);
    setError(null);
    const r = await api.plan({ text: t, mode: doc.mode }, ctrl.signal);
    if (ctrl.signal.aborted && !r.ok) return setSorting(null);
    setSorting(null);
    if (r.ok && r.data) return show(r.data);
    // Without the AI, what can be read from it by itself.
    const p = readPlan(t);
    if (p) {
      show(p);
      setError("The AI couldn't be reached, so this is only what could be read without it. Check it before you use it.");
    } else setError(!r.ok && r.reason === "timeout" ? "That took too long. Try again." : "The AI couldn't make a plan of that. Check your key in Settings, under AI, or try again.");
  };
  useLayoutEffect(() => {
    if (found) applyRef.current?.focus();
  }, [found]);
  const takeFile = async (f: File) => {
    try {
      take(await planFileText(f));
    } catch (e) {
      setFound(null);
      setError((e as Error).message);
    }
  };
  const prompt = planPrompt(modeOf(doc.mode).id);
  const m = modeOf(found?.mode ?? doc.mode);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
    } catch {
      setShowPrompt(true);
      setError("The prompt couldn't be copied. Select it above and copy it yourself.");
    }
  };

  const planned = (doc.plan ?? []).filter((e) => !isBlank(e)).length;
  const parts: { id: Part; label: string; has: boolean; replaces: boolean }[] = found
    ? [
        { id: "assignment", label: m.assignment.label, has: !!found.assignment, replaces: !!doc.setup.assignment.trim() },
        { id: "thesis", label: m.thesis.label, has: !!found.thesis, replaces: !!doc.setup.thesis.trim() },
        { id: "points", label: m.points.label, has: found.points.length > 0, replaces: doc.setup.points.length > 0 },
        {
          id: "paragraphs",
          label: `${found.paragraphs.length} paragraph plan${found.paragraphs.length === 1 ? "" : "s"}`,
          has: found.paragraphs.some((p) => p.idea || p.goal || p.info || p.section?.title),
          replaces: planned > 0,
        },
      ]
    : [];
  const using = parts.filter((p) => p.has && !off.has(p.id));
  const body = (id: Part) =>
    id === "points" ? (
      <ul>
        {found!.points.map((p, i) => (
          <li key={i}>{p}</li>
        ))}
      </ul>
    ) : id === "paragraphs" ? (
      <ol>
        {found!.paragraphs.map((p, i) => (
          <li key={i} data-testid="plan-found-paragraph">
            {p.section?.title && <strong className="found-section">{p.section.title}</strong>}
            <span className="found-type">{paragraphTypeLabel(p.type)}</span> {p.idea || p.goal || <span className="muted">no idea yet</span>}
          </li>
        ))}
      </ol>
    ) : (
      <p>{found![id]}</p>
    );

  return (
    <div className="overlay-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        className={`overlay plan-import${dropping ? " dropping" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Bring in a plan"
        data-testid="plan-import"
        onDragOver={(e) => {
          if (!e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setDropping(true);
        }}
        onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDropping(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDropping(false);
          const f = e.dataTransfer.files[0];
          if (f) void takeFile(f);
        }}
      >
        <h1>Bring in a plan</h1>
        {!found && <p className="muted">Notes, an outline, a chat with another AI: any form will do. Inkling sorts it into your {m.thesis.short} and paragraph plans, in your words, and shows you first.</p>}

        {!found && (
          <>
            <textarea
              ref={pasteRef}
              className="import-paste"
              rows={8}
              value={raw}
              readOnly={!!sorting}
              placeholder="Paste your plan here, or drop a file"
              aria-label="Your plan"
              data-testid="plan-paste"
              onChange={(e) => {
                const t = e.target.value;
                // Pasted, not typed: it may be in the layout already.
                if (t.length - raw.length > 30) take(t);
                else setRaw(t);
              }}
              onKeyDown={(e) => {
                if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return;
                e.preventDefault();
                void sort();
              }}
            />
            <div className="import-row">
              <button type="button" className="btn" onClick={() => fileRef.current?.click()} disabled={!!sorting} data-testid="plan-choose">
                <Icon name="open" size={16} /> Choose a file
              </button>
              <span className="grow" />
              {sorting ? (
                <>
                  <span className="muted" role="status">
                    Sorting your plan…
                  </span>
                  <button type="button" className="btn btn-ghost" onClick={() => sorting.abort()}>
                    Stop
                  </button>
                </>
              ) : (
                <button type="button" className="btn btn-primary" onClick={() => void sort()} disabled={!raw.trim()} title="Ctrl+Enter" data-testid="plan-sort">
                  <Icon name="spark" size={16} /> Fill in the fields
                </button>
              )}
            </div>
            <details className="import-other">
              <summary>Planned it in another AI? Have it write the plan in Inkling's layout</summary>
              <p>Paste this prompt into the chat you planned in, then bring back {PLAN_FILE_NAME} or its answer. It asks for your plan only, and nothing new.</p>
              <button type="button" className="btn" onClick={() => void copy()} data-testid="plan-copy-prompt">
                <Icon name={copied ? "check" : "copy"} size={16} /> {copied ? "Copied" : "Copy the prompt"}
              </button>{" "}
              <button type="button" className="link-btn" aria-expanded={showPrompt} onClick={() => setShowPrompt((s) => !s)}>
                {showPrompt ? "Hide it" : "Read it first"}
              </button>
              {showPrompt && <pre className="import-prompt" tabIndex={0}>{prompt}</pre>}
            </details>
          </>
        )}
        {error && (
          <p className="error" role="alert" data-testid="plan-import-error">
            {error}
          </p>
        )}

        {found && (
          <div className="import-found" data-testid="plan-found">
            {parts.map((p) =>
              p.has ? (
                <section key={p.id} className={off.has(p.id) ? "off" : ""}>
                  <label className="settings-check">
                    <input
                      type="checkbox"
                      checked={!off.has(p.id)}
                      data-testid={`plan-use-${p.id}`}
                      onChange={() =>
                        setOff((s) => {
                          const next = new Set(s);
                          if (!next.delete(p.id)) next.add(p.id);
                          return next;
                        })
                      }
                    />
                    <span>
                      <strong>{p.label}</strong>
                      {p.replaces && <span className="import-replaces"> replaces {p.id === "paragraphs" ? `the ${planned} you have` : "yours"}</span>}
                    </span>
                  </label>
                  {body(p.id)}
                </section>
              ) : null,
            )}
          </div>
        )}
        <div className="cf-actions">
          {found && (
            <button type="button" className="btn btn-ghost" onClick={() => setFound(null)}>
              Back to the text
            </button>
          )}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          {found && (
            <button
              ref={applyRef}
              type="button"
              className="btn btn-primary"
              disabled={!using.length}
              onClick={() => onApply({ ...Object.fromEntries(using.map((p) => [p.id, found[p.id]])), ...(found.mode ? { mode: found.mode } : {}) } as PlanParts)}
              data-testid="plan-apply"
            >
              Fill in the paper
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept=".md,.markdown,.txt,.json,.docx"
          hidden
          data-testid="plan-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) void takeFile(f);
          }}
        />
      </div>
    </div>
  );
}
