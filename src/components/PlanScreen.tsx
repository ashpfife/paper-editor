import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { paragraphTypeLabel, type ParagraphType } from "../../shared/api";
import { modeOf, roleFromTitle, type Structure, type WritingMode } from "../../shared/modes";
import type { PlanEntry } from "../types";
import { blankEntry, fromGroups, isBlank, toGroups, type PlanGroup } from "../editor/paragraphs";
import { useFocusTrap } from "./useFocusTrap";
import { Icon } from "./Icon";
import { AskBox } from "./AskBox";

type Field = "idea" | "goal" | "info";

/**
 * The paper planned paragraph by paragraph, in titled sections if the writer
 * likes. Only the idea asks to be filled in; notes sit under it, and a goal
 * when it's wanted. Keyboard: Tab moves through the boxes, Alt+Enter adds a
 * paragraph after this one, Alt+Shift+Enter a section, Alt+↑/↓ moves a
 * paragraph (or, from its title, a section), Esc or Ctrl+Enter saves.
 */
export function PlanScreen({
  plan,
  mode,
  points,
  startAt,
  missingTitles,
  onSave,
  onImport,
  onAsk,
}: {
  plan: PlanEntry[];
  mode?: WritingMode;
  /** The setup's points, to start from. */
  points: string[];
  /** 1-based planned paragraph to start on (where the cursor is in the draft). */
  startAt: number | null;
  /** The section titles that aren't headings in the draft yet. */
  missingTitles: (plan: PlanEntry[]) => string[];
  /** `titles`: also put those in the draft. */
  onSave: (plan: PlanEntry[], titles?: boolean) => void;
  /** Opens the plan import, once this plan is saved. */
  onImport: () => void;
  /** Sends what to change to the chat, once this plan is saved. */
  onAsk: (text: string) => void;
}) {
  const m = modeOf(mode);
  const firstRole = m.roles.includes("intro") ? "intro" : m.roles[0];
  const nextRole: ParagraphType = m.roles.includes("body") ? "body" : m.id === "story" ? "scene" : m.roles[0];
  const fresh = (index: number, role: ParagraphType = index === 0 ? firstRole : nextRole) => blankEntry(index, role);
  const [groups, setGroups] = useState<PlanGroup[]>(() =>
    plan.length ? toGroups(plan) : [{ id: "g0", titled: false, title: "", role: firstRole, entries: [fresh(0)] }],
  );
  /** Paragraphs whose goal box is open, though empty. */
  const [goals, setGoals] = useState<Set<string>>(new Set());
  const bodyRef = useRef<HTMLDivElement>(null);
  const flat = groups.flatMap((g) => g.entries);
  const empty = groups.every((g) => !g.titled && g.entries.every(isBlank));
  const missing = missingTitles(fromGroups(groups));

  // Drawn and focused at once (not a frame later), so the next keys typed land in the new place.
  const find = (id: string, field: string) => bodyRef.current?.querySelector<HTMLElement>(`[data-id="${id}"][data-field="${field}"]`) ?? null;
  const focus = (id: string, field: string) => {
    const el = find(id, field) ?? find(id, "idea");
    el?.focus();
    el?.scrollIntoView({ block: "nearest" });
  };
  const change = (fn: (gs: PlanGroup[]) => PlanGroup[], then?: [id: string, field: string]) => {
    // Paragraphs before the first section only show while there are any.
    flushSync(() => setGroups((gs) => fn(gs).filter((g, i, all) => g.titled || g.entries.length || all.length === 1)));
    if (then) focus(...then);
  };
  const save = () => onSave(fromGroups(groups));
  const start = flat[Math.min(Math.max((startAt ?? 1) - 1, 0), flat.length - 1)];
  const ref = useFocusTrap<HTMLDivElement>(save, () => (start ? find(start.id, "idea") : null));

  const update = (id: string, patch: Partial<PlanEntry>) =>
    setGroups((gs) => gs.map((g) => ({ ...g, entries: g.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) })));
  const updateGroup = (id: string, patch: Partial<PlanGroup>) =>
    setGroups((gs) =>
      gs.map((g) => {
        if (g.id !== id) return g;
        // Paragraphs that had the section's role take its new one.
        const entries = patch.role && patch.role !== g.role ? g.entries.map((e) => (e.type === g.role ? { ...e, type: patch.role! } : e)) : g.entries;
        return { ...g, ...patch, entries };
      }),
    );

  const addParagraph = (gi: number, after: number) => {
    const g = groups[gi];
    const e = g.titled ? fresh(1, g.role) : fresh(flat.length ? 1 : 0);
    change((gs) => gs.map((x, i) => (i === gi ? { ...x, entries: [...x.entries.slice(0, after + 1), e, ...x.entries.slice(after + 1)] } : x)), [e.id, "idea"]);
  };
  const removeParagraph = (gi: number, i: number) => {
    const order = flat.map((e) => e.id);
    const at = order.indexOf(groups[gi].entries[i].id);
    if (order.length === 1) {
      const e = fresh(0);
      return change((gs) => gs.map((g, j) => (j === gi ? { ...g, entries: [e] } : g)), [e.id, "idea"]);
    }
    change((gs) => gs.map((g, j) => (j === gi ? { ...g, entries: g.entries.filter((_, k) => k !== i) } : g)), [order[at - 1] ?? order[at + 1], "idea"]);
  };
  /** Past the end of its section, a paragraph moves into the next one. */
  const moveParagraph = (gi: number, i: number, by: -1 | 1, field: Field) => {
    const e = groups[gi].entries[i];
    const to = i + by;
    change(
      (gs) => {
        const next = gs.map((g) => ({ ...g, entries: [...g.entries] }));
        if (to >= 0 && to < next[gi].entries.length) {
          next[gi].entries.splice(i, 1);
          next[gi].entries.splice(to, 0, e);
        } else if (next[gi + by]) {
          next[gi].entries.splice(i, 1);
          if (by < 0) next[gi - 1].entries.push(e);
          else next[gi + 1].entries.unshift(e);
        }
        return next;
      },
      [e.id, field],
    );
  };
  /** A new section after paragraph `i`, with what followed it; or empty, at the end. */
  const addSection = (gi: number, i: number) => {
    const id = crypto.randomUUID();
    const rest = groups[gi]?.entries.slice(i + 1) ?? [];
    const first = empty;
    const role = first ? firstRole : nextRole;
    const g: PlanGroup = { id, titled: true, title: "", role, entries: first ? [fresh(0, role)] : rest.length ? rest : [fresh(1, role)] };
    change((gs) => (first ? [g] : [...gs.slice(0, gi), { ...gs[gi], entries: gs[gi].entries.slice(0, i + 1) }, g, ...gs.slice(gi + 1)]), [id, "title"]);
  };
  const moveSection = (gi: number, by: -1 | 1) => {
    const to = gi + by;
    if (!groups[to]?.titled) return;
    change(
      (gs) => {
        const next = [...gs];
        [next[gi], next[to]] = [next[to], next[gi]];
        return next;
      },
      [groups[gi].id, "title"],
    );
  };
  /** The title goes; its paragraphs join what's above. */
  const removeTitle = (gi: number) => {
    const g = groups[gi];
    const keep = g.entries.some((e) => !isBlank(e)) || groups.length === 1 ? g.entries : [];
    const to = keep[0]?.id ?? groups[gi - 1]?.entries.at(-1)?.id ?? groups[gi + 1]?.entries[0]?.id ?? "";
    change(
      (gs) => (gi === 0 ? [{ ...g, titled: false, title: "", entries: keep }, ...gs.slice(1)] : [...gs.slice(0, gi - 1), { ...gs[gi - 1], entries: [...gs[gi - 1].entries, ...keep] }, ...gs.slice(gi + 1)]),
      [to, "idea"],
    );
  };
  const startFrom = (s: Structure) => {
    const make = (role: ParagraphType, n = 1) => Array.from({ length: n }, () => blankEntry(1, role));
    const titled = s.sections.some((x) => x.title);
    const next: PlanGroup[] = titled
      ? s.sections.map((x) => ({ id: crypto.randomUUID(), titled: true, title: x.title, role: x.role, entries: make(x.role, x.paragraphs) }))
      : [{ id: crypto.randomUUID(), titled: false, title: "", role: s.sections[0].role, entries: s.sections.flatMap((x) => make(x.role, x.paragraphs)) }];
    change(() => next, [next[0].entries[0].id, "idea"]);
  };
  const startFromPoints = () => {
    const said = points.map((idea) => ({ ...blankEntry(1, nextRole), idea }));
    const entries = m.roles.includes("conclusion") ? [blankEntry(0, firstRole), ...said, blankEntry(1, "conclusion")] : said;
    change(() => [{ id: crypto.randomUUID(), titled: false, title: "", role: firstRole, entries }], [entries[0].id, "idea"]);
  };

  const openGoal = (id: string) => {
    flushSync(() => setGoals((s) => new Set(s).add(id)));
    focus(id, "goal");
  };
  const fieldKeys = (gi: number, i: number, field: Field) => (e: React.KeyboardEvent) => {
    if (e.altKey && e.key === "Enter") {
      e.preventDefault();
      if (e.shiftKey) addSection(gi, i);
      else addParagraph(gi, i);
    } else if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
      e.preventDefault();
      moveParagraph(gi, i, e.key === "ArrowUp" ? -1 : 1, field);
    } else if (e.altKey && e.key === "Backspace") {
      e.preventDefault();
      removeParagraph(gi, i);
    } else if (e.altKey && e.key.toLowerCase() === "g") {
      e.preventDefault();
      openGoal(groups[gi].entries[i].id);
    }
  };
  const roles = (current: ParagraphType) => (m.roles.includes(current) ? m.roles : [current, ...m.roles]);
  const roleSelect = (props: { id: string; label: string; value: ParagraphType; testId: string; onChange: (r: ParagraphType) => void; index?: number }) => (
    <>
      <label htmlFor={props.id} className="sr-only">
        {props.label}
      </label>
      <select
        id={props.id}
        className="plan-type"
        data-index={props.index}
        data-field="type"
        data-testid={props.testId}
        value={props.value}
        onChange={(ev) => props.onChange(ev.target.value as ParagraphType)}
      >
        {roles(props.value).map((r) => (
          <option key={r} value={r}>
            {paragraphTypeLabel(r)}
          </option>
        ))}
      </select>
    </>
  );
  const box = (e: PlanEntry, n: number, gi: number, i: number, field: Field, label: string, rows: number, placeholder: string) => (
    <textarea
      className={`plan-${field}`}
      aria-label={`${label}, paragraph ${n + 1}`}
      data-id={e.id}
      data-index={n}
      data-field={field}
      data-testid={`plan-${field}`}
      rows={rows}
      value={e[field]}
      placeholder={placeholder}
      onChange={(ev) => update(e.id, { [field]: ev.target.value })}
      onKeyDown={fieldKeys(gi, i, field)}
    />
  );

  let n = -1;
  return (
    <div className="overlay-backdrop setup-backdrop">
      <div
        ref={ref}
        className="overlay setup plan"
        role="dialog"
        aria-modal="true"
        aria-labelledby="plan-title"
        data-testid="plan"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            save();
          }
        }}
      >
        <h1 id="plan-title">Plan</h1>
        <p className="muted">
          What goes in each paragraph, in your words. The side panel shows it as you write.{" "}
          <button
            type="button"
            className="link-btn"
            tabIndex={-1}
            onClick={() => {
              save();
              onImport();
            }}
            data-testid="plan-import-open"
          >
            Bring in a plan you made elsewhere
          </button>
        </p>
        <AskBox
          placeholder="Or say what to change: “add a paragraph on cost after the second”"
          onAsk={(text) => {
            save();
            onAsk(text);
          }}
        />
        {empty && (
          <div className="plan-starts" data-testid="plan-starts">
            <span className="muted">Start from</span>
            {points.length > 0 && (
              <button type="button" className="own chip" tabIndex={-1} onClick={startFromPoints} data-testid="plan-from-points">
                Your {m.points.label.toLowerCase()}
              </button>
            )}
            {m.structures.map((s) => (
              <button key={s.label} type="button" className="own chip" tabIndex={-1} onClick={() => startFrom(s)} data-testid="plan-structure">
                {s.label}
              </button>
            ))}
          </div>
        )}
        <div ref={bodyRef}>
          {groups.map((g, gi) => (
            <section key={g.id} className={g.titled ? "plan-section" : "plan-lead"} data-testid={g.titled ? "plan-section" : undefined}>
              {g.titled && (
                <div className="plan-section-head">
                  <input
                    className="plan-title-input"
                    aria-label="Section title"
                    placeholder="Section title"
                    value={g.title}
                    data-id={g.id}
                    data-field="title"
                    data-testid="plan-section-title"
                    onChange={(ev) => {
                      // "Methods" says its own role; a role picked by hand stays.
                      const was = roleFromTitle(g.title);
                      const now = roleFromTitle(ev.target.value);
                      const follow = now && m.roles.includes(now) && (g.role === was || g.role === nextRole || g.role === firstRole);
                      updateGroup(g.id, { title: ev.target.value, ...(follow ? { role: now } : {}) });
                    }}
                    onKeyDown={(ev) => {
                      if (ev.altKey && (ev.key === "ArrowUp" || ev.key === "ArrowDown")) {
                        ev.preventDefault();
                        moveSection(gi, ev.key === "ArrowUp" ? -1 : 1);
                      } else if (ev.altKey && ev.key === "Backspace") {
                        ev.preventDefault();
                        removeTitle(gi);
                      } else if (ev.key === "Enter" && !ev.ctrlKey && !ev.metaKey) {
                        ev.preventDefault();
                        if (g.entries[0]) focus(g.entries[0].id, "idea");
                        else addParagraph(gi, -1);
                      }
                    }}
                  />
                  {roleSelect({ id: `role-${g.id}`, label: "What the section is for", value: g.role, testId: "plan-section-role", onChange: (role) => updateGroup(g.id, { role }) })}
                  <button
                    type="button"
                    className="icon-btn"
                    tabIndex={-1}
                    title="Remove this title; its paragraphs stay (Alt+Backspace)"
                    aria-label="Remove this section title"
                    onClick={() => removeTitle(gi)}
                    data-testid="plan-section-remove"
                  >
                    <Icon name="x" size={14} />
                  </button>
                </div>
              )}
              <ol className="plan-list">
                {g.entries.map((e, i) => {
                  n++;
                  const at = n;
                  return (
                    <li key={e.id} className="plan-entry" data-testid="plan-entry">
                      <div className={`plan-head${g.titled && e.type === g.role ? " same" : ""}`}>
                        <span className="plan-num">{at + 1}</span>
                        {roleSelect({ id: `type-${e.id}`, label: `Paragraph ${at + 1} type`, value: e.type, testId: "plan-type", index: at, onChange: (type) => update(e.id, { type }) })}
                        <span className="grow" />
                        <span className="plan-tools">
                          {!e.goal && !goals.has(e.id) && (
                            <button
                              type="button"
                              className="link-btn"
                              tabIndex={-1}
                              title="What it should do for the reader (Alt+G)"
                              onClick={() => openGoal(e.id)}
                              data-testid="plan-add-goal"
                            >
                              Add a goal
                            </button>
                          )}
                          <button type="button" className="icon-btn" tabIndex={-1} title="Remove this paragraph (Alt+Backspace)" aria-label={`Remove paragraph ${at + 1}`} onClick={() => removeParagraph(gi, i)} data-testid="plan-remove">
                            <Icon name="x" size={14} />
                          </button>
                        </span>
                      </div>
                      {box(e, at, gi, i, "idea", "Idea", 1, m.idea)}
                      {(e.goal || goals.has(e.id)) && box(e, at, gi, i, "goal", "Goal", 1, "What it should do for the reader")}
                      {box(e, at, gi, i, "info", "Notes", 2, `${m.notes} (optional)`)}
                    </li>
                  );
                })}
              </ol>
              {g.titled && (
                <button type="button" className="own plan-add-in" onClick={() => addParagraph(gi, g.entries.length - 1)} data-testid="plan-add-in">
                  <Icon name="plus" size={14} /> Paragraph
                </button>
              )}
            </section>
          ))}
        </div>
        <div className="plan-adds">
          {!groups.some((g) => g.titled) && (
            <button type="button" className="btn btn-sm" onClick={() => addParagraph(groups.length - 1, groups[groups.length - 1].entries.length - 1)} data-testid="plan-add">
              <Icon name="plus" size={14} /> Paragraph
            </button>
          )}
          <button type="button" className="btn btn-sm" onClick={() => addSection(groups.length - 1, groups[groups.length - 1].entries.length)} data-testid="plan-add-section">
            <Icon name="plus" size={14} /> Titled section
          </button>
          <span className="grow" />
          {missing.length > 0 && (
            <button type="button" className="btn" title={missing.join(", ")} onClick={() => onSave(fromGroups(groups), true)} data-testid="plan-titles">
              Save and add the title{missing.length === 1 ? "" : "s"} to the page
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={save} data-testid="plan-done">
            Done
          </button>
        </div>
        <div className="overlay-foot">
          <span>
            <kbd>Alt</kbd>+<kbd>Enter</kbd> paragraph
          </span>
          <span>
            <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>Enter</kbd> section
          </span>
          <span>
            <kbd>Alt</kbd>+<kbd>↑</kbd>/<kbd>↓</kbd> move
          </span>
          <span>
            <kbd>Alt</kbd>+<kbd>G</kbd> goal
          </span>
          <span>
            <kbd>Alt</kbd>+<kbd>Backspace</kbd> remove
          </span>
          <span>
            <kbd>Esc</kbd> save and close
          </span>
        </div>
      </div>
    </div>
  );
}
