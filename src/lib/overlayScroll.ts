// Scroll bars that stay out of sight. The browser's own bars are hidden (see
// styles.css); in their place a thin, mostly clear "frosted glass" thumb
// appears over whatever is scrolling, while you scroll, then fades away. It
// can be dragged, and it also shows when the pointer goes to the right edge
// of something that scrolls, so there's always a way to grab it.
//
// One install per document: the main window and each pop-out window.

const SHOW_MS = 900;
const EDGE_PX = 14;
const MIN_THUMB = 28;
/** A scroll counts as the writer's only if they did something just before (not the chat following a reply). */
const INPUT_WINDOW_MS = 600;

type Bar = { thumb: HTMLDivElement; timer: number; hover: boolean; dragging: boolean };

export function installOverlayScrollbars(doc: Document): () => void {
  const win = doc.defaultView!;
  const bars = new Map<Element, Bar>();
  let lastInput = 0;

  const scrollable = (el: Element) => {
    if (el.scrollHeight <= el.clientHeight + 1) return false;
    const oy = win.getComputedStyle(el).overflowY;
    return oy === "auto" || oy === "scroll" || el === doc.scrollingElement;
  };

  function bar(el: Element): Bar {
    let b = bars.get(el);
    if (b) return b;
    const thumb = doc.createElement("div");
    thumb.className = "ovs-thumb";
    thumb.setAttribute("aria-hidden", "true");
    doc.body.append(thumb);
    b = { thumb, timer: 0, hover: false, dragging: false };
    bars.set(el, b);
    const nb = b;
    thumb.addEventListener("pointerenter", () => {
      nb.hover = true;
      show(el);
    });
    thumb.addEventListener("pointerleave", () => {
      nb.hover = false;
      later(el);
    });
    thumb.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      thumb.setPointerCapture(e.pointerId);
      nb.dragging = true;
      thumb.classList.add("drag");
      const startY = e.clientY;
      const startTop = el.scrollTop;
      const { track, size } = geometry(el);
      const ratio = (el.scrollHeight - el.clientHeight) / Math.max(1, track - size);
      const move = (ev: PointerEvent) => {
        el.scrollTop = startTop + (ev.clientY - startY) * ratio;
        lastInput = Date.now();
      };
      const up = () => {
        nb.dragging = false;
        thumb.classList.remove("drag");
        thumb.removeEventListener("pointermove", move);
        thumb.removeEventListener("pointerup", up);
        thumb.removeEventListener("lostpointercapture", up);
        later(el);
      };
      thumb.addEventListener("pointermove", move);
      thumb.addEventListener("pointerup", up);
      thumb.addEventListener("lostpointercapture", up);
    });
    return b;
  }

  function geometry(el: Element) {
    const r = el === doc.scrollingElement ? new DOMRect(0, 0, win.innerWidth, win.innerHeight) : el.getBoundingClientRect();
    const top = r.top + (el as HTMLElement).clientTop + 3;
    const track = el.clientHeight - 6;
    const size = Math.max(MIN_THUMB, (track * el.clientHeight) / el.scrollHeight);
    const max = el.scrollHeight - el.clientHeight;
    const y = top + (max > 0 ? (el.scrollTop / max) * (track - size) : 0);
    const right = win.innerWidth - (r.left + (el as HTMLElement).clientLeft + el.clientWidth) + 3;
    return { y, right, track, size };
  }

  function place(el: Element) {
    const b = bars.get(el);
    if (!b) return;
    const g = geometry(el);
    const s = b.thumb.style;
    s.top = `${g.y}px`;
    s.right = `${g.right}px`;
    s.height = `${g.size}px`;
  }

  function show(el: Element) {
    if (!el.isConnected || !scrollable(el)) return;
    const b = bar(el);
    place(el);
    b.thumb.classList.add("on");
    later(el);
  }

  function later(el: Element) {
    const b = bars.get(el);
    if (!b) return;
    win.clearTimeout(b.timer);
    b.timer = win.setTimeout(() => {
      if (b.hover || b.dragging) return;
      b.thumb.classList.remove("on");
      // Gone from the page (a closed dialog): drop its thumb.
      if (!el.isConnected) {
        b.thumb.remove();
        bars.delete(el);
      }
    }, SHOW_MS);
  }

  const onInput = () => {
    lastInput = Date.now();
  };
  const onScroll = (e: Event) => {
    const t = e.target;
    const el = t === doc || t === win ? doc.scrollingElement : (t as Element);
    if (!el || !(el instanceof win.Element)) return;
    if (Date.now() - lastInput > INPUT_WINDOW_MS && !bars.get(el)?.thumb.classList.contains("on")) return;
    show(el);
  };
  // At the right edge of something that scrolls: show its thumb to grab.
  const onMove = (e: PointerEvent) => {
    if (e.buttons) return;
    for (let el = e.target as Element | null; el && el !== doc.documentElement; el = el.parentElement) {
      if (el.classList?.contains("ovs-thumb")) return;
      if (!scrollable(el)) continue;
      const r = el.getBoundingClientRect();
      if (r.right - e.clientX <= EDGE_PX && e.clientX <= r.right) show(el);
      return;
    }
  };
  const onResize = () => bars.forEach((b, el) => b.thumb.classList.contains("on") && place(el));

  const opts = { capture: true, passive: true } as const;
  doc.addEventListener("scroll", onScroll, opts);
  for (const ev of ["wheel", "touchmove", "keydown", "pointerdown"]) doc.addEventListener(ev, onInput, opts);
  doc.addEventListener("pointermove", onMove, opts);
  win.addEventListener("resize", onResize);

  return () => {
    doc.removeEventListener("scroll", onScroll, opts);
    for (const ev of ["wheel", "touchmove", "keydown", "pointerdown"]) doc.removeEventListener(ev, onInput, opts);
    doc.removeEventListener("pointermove", onMove, opts);
    win.removeEventListener("resize", onResize);
    bars.forEach((b) => {
      win.clearTimeout(b.timer);
      b.thumb.remove();
    });
    bars.clear();
  };
}
