import type { Doc, Source } from "../types";
import { briefsFor } from "../../shared/sources";
import { paragraphTypeLabel, type CurrentPlan } from "../../shared/api";

const STATUS_LABEL = { not_started: "not started", in_progress: "in progress", covered: "covered" } as const;

/**
 * Read-only. Nothing in it takes keyboard focus. It scrolls with the mouse,
 * and a click in it hands the cursor straight back to the draft (unless the
 * writer selected text to copy).
 */
export function SidePanel({
  doc,
  nextUp,
  words,
  reading,
  sources,
  trigger,
  sourcesKey,
  planKey,
  paragraph,
  planNow,
  onRelease,
  popped,
  onPop,
}: {
  doc: Doc;
  nextUp: string;
  words: number;
  reading: boolean;
  sources: Source[];
  trigger: string;
  sourcesKey: string;
  planKey: string;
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
      {onPop && (
        <button
          type="button"
          className="pop-btn panel-pop"
          onClick={onPop}
          title={popped ? "Put the panel back beside the page" : "Open the panel in its own window, to place anywhere"}
          data-testid="panel-pop"
        >
          {popped ? "Dock" : "Pop out ⧉"}
        </button>
      )}
      <section>
        <h2>Next up</h2>
        <p className={`next-up ${nextUp ? "" : "empty"}`} data-testid="panel-next">
          {nextUp || "Nothing yet"}
        </p>
      </section>

      <section data-testid="panel-plan">
        <h2>{paragraph ? `Paragraph ${paragraph} plan` : "Paragraph plan"}</h2>
        {planNow ? (
          <>
            <p className="plan-kind" data-testid="panel-plan-type">{paragraphTypeLabel(planNow.type)}</p>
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
            {doc.plan?.length
              ? `No plan for this paragraph (${doc.plan.length} planned). `
              : "Plan each paragraph: "}
            <kbd>{trigger}</kbd> <kbd>{planKey}</kbd>
          </p>
        )}
      </section>

      <section>
        <h2>Requirements</h2>
        {setup.requirements.length === 0 ? (
          <p className="empty">{reading ? "Reading the assignment…" : setup.assignment ? "None found in the assignment" : "No assignment given"}</p>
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

      <section>
        <h2>Skeleton</h2>
        {setup.thesis || setup.points.length ? (
          <>
            {setup.thesis && <p className="thesis">{setup.thesis}</p>}
            <ol className="points">
              {setup.points.map((p, i) => (
                <li key={i} className={coverage.currentPoint === i ? "current" : ""}>
                  {p}
                  {coverage.currentPoint === i && <span className="here">writing</span>}
                </li>
              ))}
            </ol>
          </>
        ) : (
          <p className="empty">No thesis or points</p>
        )}
      </section>

      <SourcesSection doc={doc} sources={sources} trigger={trigger} sourcesKey={sourcesKey} />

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
    </aside>
  );
}

/**
 * The best source points for the outline point being written (or the next
 * one), so the writer sees what their reading offers right where they are.
 */
function SourcesSection({ doc, sources, trigger, sourcesKey }: { doc: Doc; sources: Source[]; trigger: string; sourcesKey: string }) {
  const read = sources.filter((s) => s.digest);
  const busy = sources.filter((s) => s.status === "queued" || s.status === "reading").length;
  const focus = doc.coverage.currentPoint ?? doc.coverage.nextPoint ?? (doc.setup.points.length ? 0 : null);
  const briefs = briefsFor(
    read.map((s) => s.digest!),
    focus,
    3,
  );
  const picks = briefs.flatMap((b) => b.points.map((p) => ({ cite: b.cite, ...p })));

  return (
    <section data-testid="panel-sources">
      <h2>Sources</h2>
      {sources.length === 0 ? (
        <p className="empty">
          None yet. <kbd>{trigger}</kbd>
          <kbd>{sourcesKey}</kbd> to add your reading.
        </p>
      ) : (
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
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
