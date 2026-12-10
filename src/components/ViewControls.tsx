import { useRef, type MouseEvent } from "react";
import { DEFAULT_VIEW, PAGE_MAX, PAGE_MIN, dragPage, fitWidth, stepText, stepZoom, zoomLabel, type View } from "../lib/view";

// Buttons that keep the cursor in the draft: a click doesn't take focus.
const keepFocus = (e: MouseEvent) => e.preventDefault();

/** Zoom and text size, in the status bar. */
export function ViewControls({ view, onChange }: { view: View; onChange: (fn: (v: View) => View) => void }) {
  return (
    <span className="view-controls">
      <span className="view-group" title="Text size (Ctrl+Shift+< / Ctrl+Shift+>). The page stays the same width.">
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={keepFocus}
          onClick={() => onChange((v) => ({ ...v, textSize: stepText(v.textSize, -1) }))}
          aria-label="Smaller text"
          data-testid="text-smaller"
        >
          <span className="aa small">A</span>
        </button>
        <button
          type="button"
          tabIndex={-1}
          className="view-value"
          onMouseDown={keepFocus}
          onClick={() => onChange((v) => ({ ...v, textSize: DEFAULT_VIEW.textSize }))}
          aria-label={`Text size ${view.textSize} px; click to reset`}
          data-testid="text-size"
        >
          {view.textSize}px
        </button>
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={keepFocus}
          onClick={() => onChange((v) => ({ ...v, textSize: stepText(v.textSize, 1) }))}
          aria-label="Bigger text"
          data-testid="text-bigger"
        >
          <span className="aa">A</span>
        </button>
      </span>
      <span className="view-group" title="Zoom the page (Ctrl+- / Ctrl+= / Ctrl+0, or Ctrl+wheel)">
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={keepFocus}
          onClick={() => onChange((v) => ({ ...v, zoom: stepZoom(v.zoom, -1) }))}
          aria-label="Zoom out"
          data-testid="zoom-out"
        >
          −
        </button>
        <button
          type="button"
          tabIndex={-1}
          className="view-value"
          onMouseDown={keepFocus}
          onClick={() => onChange((v) => ({ ...v, zoom: 1 }))}
          aria-label={`Zoom ${zoomLabel(view.zoom)}; click for 100%`}
          data-testid="zoom-level"
        >
          {zoomLabel(view.zoom)}
        </button>
        <button
          type="button"
          tabIndex={-1}
          onMouseDown={keepFocus}
          onClick={() => onChange((v) => ({ ...v, zoom: stepZoom(v.zoom, 1) }))}
          aria-label="Zoom in"
          data-testid="zoom-in"
        >
          +
        </button>
      </span>
    </span>
  );
}

/**
 * The edge between a side (chat or panel) and the page. Drag it, or focus it
 * and use the arrow keys; double-click puts it back.
 */
export function Resizer({
  side,
  label,
  width,
  other,
  defaultWidth,
  onChange,
}: {
  side: "chat" | "panel";
  label: string;
  width: number;
  /** Width of the other side, so the page keeps its room. */
  other: number;
  defaultWidth: number;
  onChange: (w: number) => void;
}) {
  const drag = useRef<{ x: number; w: number } | null>(null);
  // The chat grows to the right, the panel to the left.
  const sign = side === "chat" ? 1 : -1;
  const fit = (w: number) => fitWidth(side, w, window.innerWidth, other);

  return (
    <div
      className={`resizer resizer-${side}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      tabIndex={0}
      title="Drag to resize · double-click to reset"
      data-testid={`resize-${side}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, w: width };
        document.body.classList.add("resizing");
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d) onChange(fit(d.w + sign * (e.clientX - d.x)));
      }}
      onPointerUp={(e) => {
        drag.current = null;
        document.body.classList.remove("resizing");
        e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onLostPointerCapture={() => {
        drag.current = null;
        document.body.classList.remove("resizing");
      }}
      onDoubleClick={() => onChange(fit(defaultWidth))}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 64 : 16;
        if (e.key === "ArrowLeft") onChange(fit(width - sign * step));
        else if (e.key === "ArrowRight") onChange(fit(width + sign * step));
        else if (e.key === "Home" || e.key === "Enter") onChange(fit(defaultWidth));
        else return;
        e.preventDefault();
      }}
    />
  );
}

/**
 * The left or right edge of the page's text. Drag it to make the margins
 * narrower or wider (both sides move together, so the page stays centred);
 * arrow keys when focused; double-click puts it back.
 */
export function PageEdge({
  side,
  view,
  onChange,
}: {
  side: "left" | "right";
  view: View;
  onChange: (fn: (v: View) => View) => void;
}) {
  const drag = useRef<{ x: number; w: number } | null>(null);
  const set = (w: number) => onChange((v) => ({ ...v, pageWidth: w }));
  const end = (el: HTMLElement) => {
    drag.current = null;
    el.ownerDocument.body.classList.remove("resizing");
  };
  return (
    <div
      className={`page-edge page-edge-${side}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={`Page ${side} margin`}
      aria-valuenow={view.pageWidth}
      aria-valuemin={PAGE_MIN}
      aria-valuemax={PAGE_MAX}
      tabIndex={-1}
      title="Drag to change the margins · double-click to reset"
      data-testid={`page-edge-${side}`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, w: view.pageWidth };
        e.currentTarget.ownerDocument.body.classList.add("resizing");
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (d) set(dragPage(d.w, e.clientX - d.x, side, view.zoom));
      }}
      onPointerUp={(e) => end(e.currentTarget)}
      onLostPointerCapture={(e) => end(e.currentTarget)}
      onDoubleClick={() => set(DEFAULT_VIEW.pageWidth)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 80 : 20;
        const out = side === "right" ? "ArrowRight" : "ArrowLeft";
        const inn = side === "right" ? "ArrowLeft" : "ArrowRight";
        if (e.key === out) set(Math.min(PAGE_MAX, view.pageWidth + step));
        else if (e.key === inn) set(Math.max(PAGE_MIN, view.pageWidth - step));
        else return;
        e.preventDefault();
      }}
    >
      {drag.current && side === "right" && <span className="page-edge-size">{view.pageWidth}px</span>}
    </div>
  );
}
