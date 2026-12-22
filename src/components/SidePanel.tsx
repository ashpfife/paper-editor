import type { Editor } from "@tiptap/react";
import type { Doc, Source } from "../types";
import { briefsFor } from "../../shared/sources";
import { paragraphTypeLabel, type CurrentPlan } from "../../shared/api";
import { modeOf, type Feature } from "../../shared/modes";
import type { ActionId } from "../lib/actions";
import type { ReviseKind } from "../lib/revise";
import { OutlineTab, ReviseTab } from "./PanelTabs";
import { Icon } from "./Icon";
import { MenuButton, type MenuItem } from "./Menu";
import { movePart, PANEL_PARTS, type PanelPart } from "../lib/kinds";
import { usePartDrag } from "./usePartDrag";
import type { ReactNode } from "react";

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
  order: saved,
  hidden,
  onArrange,
}: {
  editor: Editor | null;
  tab: PanelTab;
  onTab: (t: PanelTab) => void;
  onReadAloud: () => void;
  /** The Guide's parts, in the writer's order for this kind of paper. */
  order: PanelPart[];
  hidden: PanelPart[];
  onArrange: (patch: { panel?: PanelPart[]; hidden?: PanelPart[] }) => void;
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

  const { box, start, dragging, order } = usePartDrag<HTMLElement>(saved, (panel) => onArrange({ panel }));
  /** The parts with something to show, in order. */
  const shown = () => order.filter((id) => !hidden.includes(id) && parts[id]);
  const part = (id: PanelPart, title: string, body: ReactNode, opts: { className?: string; testId?: string } = {}) => {
    const at = shown().indexOf(id);
    const label = PANEL_PARTS.find((p) => p.id === id)!.label(m);
    const move = (by: 1 | -1) => onArrange({ panel: movePart(order, id, shown()[at + by], by > 0) });
    const items: MenuItem[] = [
      { label: "Move up", icon: "arrowUp", disabled: at <= 0, onSelect: () => move(-1), testId: `part-up-${id}` },
      { label: "Move down", icon: "arrowDown", disabled: at === shown().length - 1, onSelect: () => move(1), testId: `part-down-${id}` },
      { label: "Hide", icon: "x", onSelect: () => onArrange({ hidden: [...hidden, id] }), testId: `part-hide-${id}` },
      { kind: "separator" },
      { label: "Arrange the panel…", icon: "settings", onSelect: () => onAction("panel-arrange") },
    ];
    return (
      <section
        key={id}
        data-part={id}
        data-testid={opts.testId}
        className={[opts.className, dragging === id && "dragging"].filter(Boolean).join(" ") || undefined}
      >
        <div className="part-head">
          <h2 title="Drag to move" onPointerDown={(e) => start(e, id)}>
            {title}
          </h2>
          <MenuButton label={`${label}: move or hide`} icon="more" chevron={false} className="part-more" items={items} testId={`part-menu-${id}`} />
        </div>
        {body}
      </section>
    );
  };

  /** What each part shows now; null when it has nothing to. */
  const parts: Record<PanelPart, (() => ReactNode) | null> = {
    next: nextUp
      ? () =>
          part(
            "next",
            "Next up",
            <p className="next-up" data-testid="panel-next">
              {nextUp}
            </p>,
            { className: "next-card" },
          )
      : null,
    words: () =>
      part(
        "words",
        "Words",
        <>
        <p className="count">
          <strong>{words.toLocaleString()}</strong>
          {target ? <> / {target.toLocaleString()}</> : null}
        </p>
        {target ? (
          <div className="bar" aria-hidden>
            <div style={{ width: `${pct}%` }} />
          </div>
        ) : null}
        </>,
      ),
    plan:
      features.plan && planned > 0
        ? () =>
            part(
              "plan",
              paragraph ? `Paragraph ${paragraph} plan` : "Paragraph plan",
              <>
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
              </>,
              { testId: "panel-plan" },
            )
        : null,
    requirements:
      features.assignment && (setup.assignment || setup.requirements.length > 0)
        ? () =>
            part(
              "requirements",
              "Requirements",
              <>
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
              </>,
            )
        : null,
    thesis:
      features.thesis && (setup.thesis || setup.points.length > 0)
        ? () =>
            part(
              "thesis",
              setup.thesis ? m.thesis.label : m.points.label,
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
              </>,
            )
        : null,
    sources: features.sources && sources.length > 0 ? () => part("sources", "Sources", <SourcesSection doc={doc} sources={sources} onCite={onCite} />, { testId: "panel-sources" }) : null,
    todo:
      todo.length > 0
        ? () =>
            part(
              "todo",
              "When you're ready",
              <>
          {todo.map((t) => (
            <button key={t.id} type="button" className="link-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => onAction(t.id)} data-testid={`todo-${t.id}`}>
              {t.label}
            </button>
          ))}
              </>,
              { className: "panel-todo", testId: "panel-todo" },
            )
        : null,
  };

  return (
    <aside
      ref={box}
      className="panel"
      aria-label="Side panel"
      data-testid="panel"
      onMouseUp={(e) => {
        // A click in a popped-out panel stays in its window.
        if (popped || (e.target as HTMLElement).closest("button, .menu")) return;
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
        <>{shown().map((id) => parts[id]!())}</>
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
  );
}
