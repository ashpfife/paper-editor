// Dragging the side panel's parts into another order, in the panel itself and in
// Settings. It follows the pointer: the parts move out of the way as you go, and
// letting go keeps what you see. Near the top or bottom edge it scrolls until
// you turn back or let go. Esc puts everything back.

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { movePart, type PanelPart } from "../lib/kinds";

/** How far the pointer goes before it's a drag and not a click, and before a change of direction counts. */
const START = 4;
const TURN = 10;
/** The scrolling edges' depth, and the most they scroll in a frame. */
const EDGE = 80;
const FASTEST = 14;

function scrollerOf(el: HTMLElement | null): HTMLElement | null {
  for (let e = el; e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(e).overflowY)) return e;
  return null;
}

/** `box` finds the element the parts are in, each with its data-part. */
export function usePartDrag<T extends HTMLElement>(order: PanelPart[], onOrder: (order: PanelPart[]) => void) {
  const box = useRef<T>(null);
  const [live, setLive] = useState<{ id: PanelPart; order: PanelPart[] } | null>(null);
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);
  const save = useRef(onOrder);
  save.current = onOrder;

  const start = (e: ReactPointerEvent<HTMLElement>, id: PanelPart) => {
    if (e.button !== 0 || !e.isPrimary || stop.current) return;
    const win = e.currentTarget.ownerDocument.defaultView!;
    const root = win.document.documentElement;
    const from = e.clientY;
    const fromX = e.clientX;
    let now = order;
    let on = false;
    let y = from;
    /** The way it's going, and the furthest it has got that way. */
    let way = 0;
    let far = from;
    let frame = 0;
    let scroller: HTMLElement | null = null;

    /** Changes places with the part under the pointer, or the nearest one when it's in a gap or past the end. */
    const place = () => {
      let hit: PanelPart | null = null;
      let least = Infinity;
      for (const el of box.current?.querySelectorAll<HTMLElement>("[data-part]") ?? []) {
        const r = el.getBoundingClientRect();
        const away = Math.max(r.top - y, y - r.bottom, 0);
        if (away < least) [least, hit] = [away, el.dataset.part as PanelPart];
      }
      if (!hit || hit === id) return;
      // Only onward: a tall part that has just moved aside can still be under the pointer.
      const down = now.indexOf(hit) > now.indexOf(id);
      if (way !== (down ? 1 : -1)) return;
      now = movePart(now, id, hit, down);
      setLive({ id, order: now });
    };
    const roll = () => {
      frame = win.requestAnimationFrame(roll);
      if (!scroller || !way) return;
      const r = scroller.getBoundingClientRect();
      const deep = way < 0 ? r.top + EDGE - y : y - (r.bottom - EDGE);
      if (deep <= 0) return;
      const before = scroller.scrollTop;
      scroller.scrollTop += way * Math.ceil(Math.min(1, deep / EDGE) * FASTEST);
      if (scroller.scrollTop !== before) place();
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      y = ev.clientY;
      if (!on) {
        if (Math.hypot(ev.clientX - fromX, y - from) < START) return;
        on = true;
        scroller = scrollerOf(box.current);
        root.classList.add("arranging");
        setLive({ id, order: now });
        frame = win.requestAnimationFrame(roll);
      }
      if (!way) way = Math.sign(y - from);
      else if ((y - far) * way > 0) far = y;
      else if ((far - y) * way >= TURN) [way, far] = [-way, y];
      place();
    };
    const end = (keep: boolean) => {
      stop.current = null;
      win.cancelAnimationFrame(frame);
      root.classList.remove("arranging");
      win.removeEventListener("pointermove", move);
      win.removeEventListener("pointerup", up);
      win.removeEventListener("pointercancel", cancel);
      win.removeEventListener("keydown", key, true);
      setLive(null);
      if (keep && now.join() !== order.join()) save.current(now);
    };
    const up = (ev: PointerEvent) => ev.pointerId === e.pointerId && end(true);
    const cancel = (ev: PointerEvent) => ev.pointerId === e.pointerId && end(false);
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== "Escape" || !on) return;
      ev.preventDefault();
      ev.stopPropagation();
      end(false);
    };
    stop.current = () => end(false);
    win.addEventListener("pointermove", move);
    win.addEventListener("pointerup", up);
    win.addEventListener("pointercancel", cancel);
    win.addEventListener("keydown", key, true);
  };
  return { box, start, dragging: live?.id ?? null, order: live?.order ?? order };
}
