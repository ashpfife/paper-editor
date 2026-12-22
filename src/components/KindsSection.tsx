// Settings → Kinds of writing: your own defaults for essays, reports, stories
// and freeform papers. Everything here applies at once.

import { useState } from "react";
import { FEATURES, MODES, modeOf, type WritingMode } from "../../shared/modes";
import { CITE_STYLES, type CiteStyle } from "../../shared/cite";
import { AI_CHECKS, type AiCheck } from "../lib/proofreader";
import { lookOf, manyOf, movePart, PANEL_PARTS, panelOrder, withKind, type Kinds, type Look, type PanelPart } from "../lib/kinds";
import { DOC_FONTS, SPACINGS, TEXT_MAX, TEXT_MIN, type View } from "../lib/view";
import { Icon } from "./Icon";
import { usePartDrag } from "./usePartDrag";

export function KindsSection({ kinds, start, view, onChange }: { kinds: Kinds; start: WritingMode; view: View; onChange: (k: Kinds) => void }) {
  const [mode, setMode] = useState<WritingMode>(start);
  const m = modeOf(mode);
  const kind = kinds[mode] ?? {};
  const hidden = kind.hidden ?? [];
  const set = (patch: Parameters<typeof withKind>[2]) => onChange(withKind(kinds, mode, patch));
  const setLook = (patch: Partial<Look>) => kind.look && set({ look: { ...kind.look, ...patch } });
  const on = (f: (typeof FEATURES)[number]["id"]) => kind.features?.[f] ?? !m.off.includes(f);

  const { box: listRef, start: startDrag, dragging, order } = usePartDrag<HTMLUListElement>(panelOrder(kinds, mode), (panel) => set({ panel }));
  /** One step up or down; the buttons move with the row, so focus stays on them. */
  const step = (part: PanelPart, by: 1 | -1) => {
    const target = order[order.indexOf(part) + by];
    if (!target) return;
    set({ panel: movePart(order, part, target, by > 0) });
    requestAnimationFrame(() => {
      const row = listRef.current?.querySelector(`[data-part="${part}"]`);
      const want = row?.querySelector<HTMLButtonElement>(`[data-by="${by}"]`);
      (want?.disabled ? row?.querySelector<HTMLButtonElement>("button:not(:disabled)") : want)?.focus();
    });
  };

  return (
    <section data-section="kinds" className="kinds" data-testid="kinds">
      <h2>Kinds of writing</h2>
      <p className="muted">Your own defaults for each kind. What you choose in one paper still comes first there.</p>
      <div className="seg" role="radiogroup" aria-label="Kind of writing">
        {MODES.map((x) => (
          <button
            key={x.id}
            type="button"
            role="radio"
            aria-checked={x.id === mode}
            className={`seg-item${x.id === mode ? " on" : ""}`}
            onClick={() => setMode(x.id)}
            data-testid={`kind-${x.id}`}
          >
            {x.label}
          </button>
        ))}
      </div>

      <div className="kinds-cols">
        <div>
          <h3>Side panel</h3>
          <p className="muted">Drag to reorder, or untick what you don't want to see.</p>
          <ul className="part-list" ref={listRef} data-testid="part-list">
            {order.map((id, i) => {
              const label = PANEL_PARTS.find((p) => p.id === id)!.label(m);
              return (
                <li
                  key={id}
                  data-part={id}
                  className={dragging === id ? "dragging" : undefined}
                  onPointerDown={(e) => !(e.target as HTMLElement).closest("button, input") && startDrag(e, id)}
                >
                  <Icon name="grip" size={14} className="grip" />
                  <label>
                    <input
                      type="checkbox"
                      checked={!hidden.includes(id)}
                      onChange={(e) => set({ hidden: e.target.checked ? hidden.filter((h) => h !== id) : [...hidden, id] })}
                    />
                    {label}
                  </label>
                  <button type="button" className="icon-btn" data-by="-1" disabled={i === 0} aria-label={`Move ${label} up`} title="Move up" onClick={() => step(id, -1)}>
                    <Icon name="arrowUp" size={14} />
                  </button>
                  <button type="button" className="icon-btn" data-by="1" disabled={i === order.length - 1} aria-label={`Move ${label} down`} title="Move down" onClick={() => step(id, 1)}>
                    <Icon name="arrowDown" size={14} />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
        <div>
          <h3>Parts it uses</h3>
          {FEATURES.map((f) => (
            <label key={f.id} className="settings-check">
              <input type="checkbox" checked={on(f.id)} onChange={() => set({ features: { ...kind.features, [f.id]: !on(f.id) } })} data-testid={`kind-part-${f.id}`} />
              {f.label(m)}
            </label>
          ))}
          {on("sources") && (
            <>
              <label htmlFor="kind-style">Citations in a new paper</label>
              <select id="kind-style" value={kind.style ?? ""} onChange={(e) => set({ style: (e.target.value || undefined) as CiteStyle | undefined })} data-testid="kind-style">
                <option value="">The style I used last</option>
                {CITE_STYLES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </>
          )}
        </div>
      </div>

      <label className="settings-check">
        <input type="checkbox" checked={!!kind.look} onChange={(e) => set({ look: e.target.checked ? lookOf(view) : undefined })} data-testid="kind-look" />
        Give {manyOf(mode)} a look of their own
      </label>
      {kind.look && (
        <div className="settings-pair kind-look">
          <div>
            <label htmlFor="kind-font">Font</label>
            <select id="kind-font" value={kind.look.font} onChange={(e) => setLook({ font: e.target.value as View["font"] })} data-testid="kind-font">
              {DOC_FONTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="kind-spacing">Line spacing</label>
            <select id="kind-spacing" value={kind.look.spacing} onChange={(e) => setLook({ spacing: e.target.value as View["spacing"] })} data-testid="kind-spacing">
              {SPACINGS.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="kind-size">Text size</label>
            <select id="kind-size" value={kind.look.textSize} onChange={(e) => setLook({ textSize: Number(e.target.value) })}>
              {Array.from({ length: TEXT_MAX - TEXT_MIN + 1 }, (_, i) => TEXT_MIN + i).map((n) => (
                <option key={n} value={n}>
                  {n} px
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="kind-proof">AI proofreading</label>
            <select id="kind-proof" value={kind.look.aiCheck} onChange={(e) => setLook({ aiCheck: e.target.value as AiCheck })}>
              {AI_CHECKS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <label className="settings-check">
            <input type="checkbox" checked={kind.look.indentAll} onChange={(e) => setLook({ indentAll: e.target.checked })} />
            Indent first lines
          </label>
          <label className="settings-check">
            <input type="checkbox" checked={kind.look.check} onChange={(e) => setLook({ check: e.target.checked })} />
            Check spelling and grammar
          </label>
        </div>
      )}
      {kinds[mode] && (
        <div className="settings-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              const { [mode]: _, ...rest } = kinds;
              onChange(rest);
            }}
            data-testid="kind-reset"
          >
            Back to Inkling's defaults for {manyOf(mode)}
          </button>
        </div>
      )}
    </section>
  );
}
