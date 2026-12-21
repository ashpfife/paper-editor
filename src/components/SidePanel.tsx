import type { Editor } from "@tiptap/react";
import type { Doc, Source } from "../types";
import { briefsFor } from "../../shared/sources";
import { paragraphTypeLabel, type CurrentPlan } from "../../shared/api";
import { modeOf, type Feature } from "../../shared/modes";
import type { ActionId } from "../lib/actions";
import type { ReviseKind } from "../lib/revise";
import { OutlineTab, ReviseTab } from "./PanelTabs";
import { Icon } from "./Icon";

export type PanelTab = "guide" | "outline" | "revise";
const TABS: { id: PanelTab; label: string }[] = [
  { id: "guide", label: "Guide" },
  { id: "outline", label: "Outline" },
  { id: "revise", label: "Revise" },
];

const STATUS_LABEL = { not_started: "not started", in_progress: "in progress", covered: "covered" } as const;

/**
 * Three tabs: Guide (what's next, the plan, the assignment, sources), Outline
 * and Revise. Nothing in it takes keyboard focus. It scrolls with the mouse,
 * and a click in it hands the cursor straight back to the draft (unless the
 * writer selected text to copy).
 */
export function SidePanel({
  doc,
  nextUp,
  words,
  reading,
  sources,
  features,
  onAction,
  paragraph,
  planNow,
  onRelease,
  popped,
  onPop,
  editor,
  tab,
  onTab,
  onReadAloud,
  onCite,
}: {
  editor: Editor | null;
  tab: PanelTab;
  onTab: (t: PanelTab) => void;
  onReadAloud: () => void;
  /** Cites a source at the cursor. */
  onCite: (id: string, page: string) => void;
  doc: Doc;
  nextUp: string;
  words: number;
  reading: boolean;
  sources: Source[];
  /** The parts this paper uses. */
  features: Record<Feature, boolean>;
  onAction: (id: ActionId) => void;
  /** The paragraph the cursor is in (1-based), if any. */
  paragraph: number | null;
  /** That paragraph's plan, if it has one. */
  planNow: CurrentPlan | null;
  /** Called after a click in the panel that didn't select text. */
  onRelease: () => void;
  /** Shown in its own window. */
  popped?: boolean;
  /** Pop out into a window, or dock back. */
  onPop?: () => void;
}) {
  const { setup, coverage } = doc;
  const target = setup.wordTarget;
  const pct = target ? Math.min(100, Math.round((words / target) * 100)) : 0;
  const m = modeOf(doc.mode);
  const planned = doc.plan?.length ?? 0;
  /** Parts still empty: one short list to start from, rather than a heading for each. */
  const todo: { id: ActionId; label: string }[] = [
    ...((features.assignment && !setup.assignment) || (features.thesis && !setup.thesis && !setup.points.length)
      ? [{ id: "setup" as const, label: `Add your ${[features.assignment && !setup.assignment && m.assignment.label.toLowerCase(), features.thesis && !setup.thesis && m.thesis.short].filter(Boolean).join(" or ")}` }]
      : []),
    ...(features.plan && !planned ? [{ id: "plan" as const, label: "Plan the paragraphs" }] : []),
    ...(features.sources && !sources.length ? [{ id: "sources" as const, label: "Add your sources" }] : []),
  ];
  const skip: ReviseKind[] = [...(features.sources ? [] : (["uncited"] as const)), ...(m.id === "story" || m.id === "free" ? (["casual"] as const) : [])];

  return (
    <aside
      className="panel"
      aria-label="Side panel"
      data-testid="panel"
      onMouseUp={(e) => {
        // A click in a popped-out panel stays in its window.
        if (popped || (e.target as HTMLElement).closest("button")) return;
        if (!window.getSelection()?.toString()) onRelease();
      }}
    >
      <div className="panel-tabs" role="tablist" aria-label="Side panel">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`panel-tab${tab === t.id ? " on" : ""}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onTab(t.id)}
            data-testid={`panel-tab-${t.id}`}
          >
            {t.label}
          </button>
        ))}
      {onPop && (
        <button
          type="button"
          className="icon-btn panel-pop"
          onClick={onPop}
          title={popped ? "Put the panel back beside the page" : "Open the panel in its own window, to place anywhere"}
          aria-label={popped ? "Dock" : "Pop out"}
          data-testid="panel-pop"
        >
          {popped ? "Dock" : <Icon name="external" size={14} />}
        </button>
      )}
      </div>
      {tab === "outline" ? (
        <OutlineTab editor={editor} paragraph={paragraph} lead={m.outline} />
      ) : tab === "revise" ? (
        <ReviseTab editor={editor} docId={doc.id} topic={`${doc.title} ${setup.thesis}`} skip={skip} onReadAloud={onReadAloud} />
      ) : (
      <>
      {nextUp && (
        <section className="next-card">
          <h2>Next up</h2>
          <p className="next-up" data-testid="panel-next">
            {nextUp}
          </p>
        </section>
      )}

      <section>
        <h2>Words</h2>
        <p className="count">
          <strong>{words.toLocaleString()}</strong>
          {target ? <> / {target.toLocaleString()}</> : null}
        </p>
        {target ? (
          <div className="bar" aria-hidden>
            <div style={{ width: `${pct}%` }} />
          </div>
        ) : null}
      </section>

      {features.plan && planned > 0 && (
      <section data-testid="panel-plan">
        <h2>{paragraph ? `Paragraph ${paragraph} plan` : "Paragraph plan"}</h2>
        {planNow ? (
          <>
            <p className="plan-kind" data-testid="panel-plan-type">{paragraphTypeLabel(planNow.type)}</p>
            {planNow.section?.title && (
              <p className="plan-in muted" data-testid="panel-plan-section">
                {planNow.section.title}
                {planNow.section.of > 1 ? `, ${planNow.section.paragraph} of ${planNow.section.of}` : ""}
              </p>
            )}
            {planNow.idea && (
              <p className="plan-now" data-testid="panel-plan-idea">
                {planNow.idea}
              </p>
            )}
            {planNow.goal && (
              <p className="plan-goal" data-testid="panel-plan-goal">
                <span>Goal:</span> {planNow.goal}
              </p>
            )}
            {planNow.info && (
              <div className="plan-info" data-testid="panel-plan-info">
                {planNow.info}
              </div>
            )}
          </>
        ) : (
          <p className="empty">
            Nothing planned for this one.{" "}
            <button type="button" className="link-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => onAction("plan")}>
              Open the plan
            </button>
          </p>
        )}
      </section>
      )}

      {features.assignment && setup.assignment && (
      <section>
        <h2>Requirements</h2>
        {setup.requirements.length === 0 ? (
          <p className="empty">{reading ? "Reading the assignment…" : "None found in the assignment"}</p>
        ) : (
          <ul className="reqs" data-testid="requirements">
            {setup.requirements.map((r) => {
              const s = coverage.requirements[r.id] ?? "not_started";
              return (
                <li key={r.id} className={`req ${s}`} data-status={s}>
                  <span className="dot" aria-hidden />
                  <span className="req-text">{r.text}</span>
                  <span className="sr-only">{STATUS_LABEL[s]}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      )}

      {features.thesis && (setup.thesis || setup.points.length > 0) && (
        <section>
          <h2>{setup.thesis ? m.thesis.label : m.points.label}</h2>
          {setup.thesis && <p className="thesis">{setup.thesis}</p>}
          <ol className="points">
            {setup.points.map((p, i) => (
              <li key={i} className={coverage.currentPoint === i ? "current" : ""}>
                {p}
                {coverage.currentPoint === i && <span className="here">writing</span>}
              </li>
            ))}
          </ol>
        </section>
      )}

      {features.sources && sources.length > 0 && <SourcesSection doc={doc} sources={sources} onCite={onCite} />}

      {todo.length > 0 && (
        <section className="panel-todo" data-testid="panel-todo">
          <h2>When you're ready</h2>
          {todo.map((t) => (
            <button key={t.id} type="button" className="link-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => onAction(t.id)} data-testid={`todo-${t.id}`}>
              {t.label}
            </button>
          ))}
        </section>
      )}
      </>
      )}
    </aside>
  );
}

/**
 * The best source points for the outline point being written (or the next
 * one), so the writer sees what their reading offers right where they are.
 */
function SourcesSection({
  doc,
  sources,
  onCite,
}: {
  doc: Doc;
  sources: Source[];
  onCite: (id: string, page: string) => void;
}) {
  const read = sources.filter((s) => s.digest);
  const busy = sources.filter((s) => s.status === "queued" || s.status === "reading").length;
  const focus = doc.coverage.currentPoint ?? doc.coverage.nextPoint ?? (doc.setup.points.length ? 0 : null);
  const briefs = briefsFor(
    read.map((s) => s.digest!),
    focus,
    3,
  );
  const picks = briefs.flatMap((b) => b.points.map((p) => ({ cite: b.cite, id: read[Number(b.label.slice(1)) - 1]?.id, ...p })));

  return (
    <section data-testid="panel-sources">
      <h2>Sources</h2>
        <>
          <p className="src-count">
            {sources.length} source{sources.length === 1 ? "" : "s"}
            {busy ? <span className="muted"> · reading {busy}…</span> : null}
          </p>
          {picks.length > 0 && (
            <>
              {focus != null && doc.setup.points[focus] && (
                <p className="src-for muted">For point {focus + 1}:</p>
              )}
              <ul className="src-picks">
                {picks.map((p, i) => (
                  <li key={i} className={p.stance}>
                    <span className="src-cite">{p.cite}</span> {p.text}
                    {p.page ? <span className="muted"> (p. {p.page})</span> : null}
                    {p.stance === "challenges" && <span className="src-flag">counterpoint</span>}
                    {p.id && (
                      <button
                        type="button"
                        className="src-cite-btn"
                        title={`Cite ${p.cite} at the cursor`}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onCite(p.id, p.page ? String(p.page) : "")}
                        data-testid="panel-cite"
                      >
                        Cite
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
    </section>
  );
}
