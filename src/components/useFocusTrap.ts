import { useLayoutEffect, useRef } from "react";

const FOCUSABLE =
  'input:not([disabled]), textarea:not([disabled]), button:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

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
    // Focus can't leave the overlay, even by a stray pointer.
    const onFocusIn = (e: FocusEvent) => {
      if (!root.contains(e.target as Node)) (first ?? root).focus();
    };
    root.addEventListener("keydown", onKey);
    document.addEventListener("focusin", onFocusIn);
    return () => {
      root.removeEventListener("keydown", onKey);
      document.removeEventListener("focusin", onFocusIn);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return ref;
}
