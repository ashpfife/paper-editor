import { useLayoutEffect, useRef } from "react";

const FOCUSABLE =
  'input:not([disabled]), textarea:not([disabled]), button:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** The overlays open now, topmost last: only that one answers keys pressed with nothing in it focused. */
const open: HTMLElement[] = [];

/**
 * Keeps Tab inside an overlay and closes it on Esc. Focuses `initial` (or the
 * first focusable element) on open.
 */
export function useFocusTrap<T extends HTMLElement>(onClose: () => void, initial?: () => HTMLElement | null) {
  const ref = useRef<T>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Layout effect: focus moves in the same task the overlay opens in, so the
  // next keystroke can't reach the editor behind it.
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    // A click on a blank part of the overlay focuses the overlay itself, not the
    // page, so its keys (Esc, Ctrl+Enter) work wherever you clicked last.
    if (!root.hasAttribute("tabindex")) root.tabIndex = -1;
    open.push(root);
    const first = initial?.() ?? root.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? root).focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab") return;
      const items = [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (items.length === 0) return e.preventDefault();
      const i = items.indexOf(document.activeElement as HTMLElement);
      if (e.shiftKey && (i <= 0)) {
        e.preventDefault();
        items[items.length - 1].focus();
      } else if (!e.shiftKey && i === items.length - 1) {
        e.preventDefault();
        items[0].focus();
      }
    };
    // Nothing focused (a click on the backdrop, or the focused thing went away).
    const onStray = (e: KeyboardEvent) => {
      if (open.at(-1) !== root || root.contains(e.target as Node)) return;
      if (e.target !== document.body && e.target !== document.documentElement) return;
      if (e.key === "Escape") onKey(e);
      else if (e.key === "Tab") {
        e.preventDefault();
        root.querySelector<HTMLElement>(FOCUSABLE)?.focus();
      }
    };
    // Focus can't leave the overlay, even by a stray pointer.
    const onFocusIn = (e: FocusEvent) => {
      if (open.at(-1) === root && !root.contains(e.target as Node)) (first ?? root).focus();
    };
    root.addEventListener("keydown", onKey);
    document.addEventListener("keydown", onStray);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      open.splice(open.indexOf(root), 1);
      document.removeEventListener("keydown", onStray);
      root.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocusIn);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return ref;
}
