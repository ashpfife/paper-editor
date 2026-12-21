// Bring in a plan made with another AI: copy a prompt for it, then drop, pick
// or paste what it gives back, see what was found, and fill in the paper.

import { useLayoutEffect, useRef, useState } from "react";
import type { Doc } from "../types";
import { paragraphTypeLabel } from "../../shared/api";
import { PLAN_FILE_NAME, planPrompt, readPlan, type PlanFile } from "../../shared/planFile";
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
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [off, setOff] = useState<Set<Part>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  const applyRef = useRef<HTMLButtonElement>(null);
  const ref = useFocusTrap<HTMLDivElement>(onClose, () => applyRef.current ?? copyRef.current);

  const take = (raw: string) => {
    const p = readPlan(raw);
    setFound(p);
    setOff(new Set());
    setError(p ? null : "There's no thesis or paragraph plan in that. Give the AI the prompt from step 1, then bring its answer here.");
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
      setError("The prompt couldn't be copied. Select it below and copy it yourself.");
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
        <p className="muted">Planned the paper with another AI? Bring your {m.thesis.short} and paragraph plans over from there.</p>

        {!found && (
          <ol className="import-steps">
            <li>
              <span className="step-num">1</span>
              <div>
                <strong>Give it this prompt</strong>
                <p>Paste it into the same chat you planned in. It asks for your plan as a file, and not to add anything new.</p>
                <button ref={copyRef} type="button" className="btn btn-primary" onClick={() => void copy()} data-testid="plan-copy-prompt">
                  <Icon name={copied ? "check" : "copy"} size={16} /> {copied ? "Copied" : "Copy the prompt"}
                </button>{" "}
                <button type="button" className="link-btn" aria-expanded={showPrompt} onClick={() => setShowPrompt((s) => !s)}>
                  {showPrompt ? "Hide it" : "Read it first"}
                </button>
                {showPrompt && <pre className="import-prompt" tabIndex={0}>{prompt}</pre>}
              </div>
            </li>
            <li>
              <span className="step-num">2</span>
              <div>
                <strong>Bring back what it gives you</strong>
                <p>Drop {PLAN_FILE_NAME} here, choose it, or paste the answer.</p>
                <button type="button" className="btn" onClick={() => fileRef.current?.click()} data-testid="plan-choose">
                  <Icon name="open" size={16} /> Choose the file
                </button>
                <textarea
                  rows={3}
                  value=""
                  placeholder="Or paste its answer here"
                  aria-label="Paste the plan"
                  data-testid="plan-paste"
                  onChange={(e) => e.target.value.trim() && take(e.target.value)}
                />
              </div>
            </li>
          </ol>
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
              Use a different one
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
