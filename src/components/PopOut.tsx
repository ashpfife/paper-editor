import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { installOverlayScrollbars } from "../lib/overlayScroll";

/**
 * Shows its children in a separate browser window, which the writer can move
 * and size anywhere on screen (another monitor too). It is the same React
 * tree, so everything stays live: the panel follows the cursor, the chat
 * streams. Closing the window docks it back. Size and place are remembered.
 */

export type PopName = "chat" | "chat-2" | "chat-3" | "panel";
type Bounds = { x: number; y: number; w: number; h: number };

const BOUNDS_KEY = (name: PopName) => `paper-editor.popout.${name}`;

function loadBounds(name: PopName): Bounds | null {
  try {
    const b = JSON.parse(localStorage.getItem(BOUNDS_KEY(name)) ?? "null") as Bounds | null;
    return b && [b.x, b.y, b.w, b.h].every(Number.isFinite) && b.w >= 240 && b.h >= 240 ? b : null;
  } catch {
    return null;
  }
}

/** First time: beside the main window, on the chat's or panel's side. */
function defaultBounds(name: PopName): Bounds {
  const nth = ["chat", "chat-2", "chat-3"].indexOf(name);
  const w = nth >= 0 ? 440 : 340;
  const h = Math.min(window.outerHeight || 900, screen.availHeight || 900);
  const left = (screen as Screen & { availLeft?: number }).availLeft ?? 0;
  const right = left + (screen.availWidth || 1600);
  const x =
    nth >= 0
      ? // More than one: a little lower and to the right each time, so all can be seen.
        Math.max(left, window.screenX - w) + nth * 48
      : Math.min(right - w, window.screenX + (window.outerWidth || 1200));
  const down = Math.max(nth, 0) * 48;
  return { x, y: window.screenY + down, w, h: h - down };
}

/** Windows we are about to close, by name: kept if the component mounts again at once (StrictMode, re-renders). */
const closing = new Map<PopName, number>();

export function PopOut({
  name,
  title,
  onClosed,
  onWindow,
  children,
}: {
  name: PopName;
  title: string;
  /** The writer closed the window (or the browser blocked it): dock back. */
  onClosed: () => void;
  /** The window, once open, or null when it goes away. */
  onWindow?: (w: Window | null) => void;
  children: ReactNode;
}) {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const onClosedRef = useRef(onClosed);
  onClosedRef.current = onClosed;
  const onWindowRef = useRef(onWindow);
  onWindowRef.current = onWindow;

  useLayoutEffect(() => {
    const pending = closing.get(name);
    if (pending) {
      clearTimeout(pending);
      closing.delete(name);
    }
    const b = loadBounds(name) ?? defaultBounds(name);
    const features = `popup=yes,width=${Math.round(b.w)},height=${Math.round(b.h)},left=${Math.round(b.x)},top=${Math.round(b.y)}`;
    // An empty URL keeps a window of this name that is still open.
    const w = window.open("", `paper-editor-${name}`, features);
    if (!w) {
      // Blocked by the browser: stay docked.
      onClosedRef.current();
      return;
    }
    const doc = w.document;
    doc.title = title;
    // The page's styles, copied over (and again if the window is reused).
    doc.head.querySelectorAll("[data-popout-style]").forEach((n) => n.remove());
    document.head.querySelectorAll('style, link[rel="stylesheet"]').forEach((n) => {
      const copy = n.cloneNode(true) as HTMLElement;
      copy.setAttribute("data-popout-style", "");
      if (copy instanceof HTMLLinkElement) copy.href = (n as HTMLLinkElement).href;
      doc.head.append(copy);
    });
    doc.documentElement.lang = document.documentElement.lang;
    doc.body.replaceChildren();
    const root = doc.createElement("div");
    root.className = `popout popout-${name === "panel" ? "panel" : "chat"}`;
    root.setAttribute("data-testid", `popout-${name}`);
    doc.body.append(root);
    setContainer(root);
    onWindowRef.current?.(w);
    const uninstallScroll = installOverlayScrollbars(doc);

    const save = () => {
      if (w.closed) return;
      const bounds = { x: w.screenX, y: w.screenY, w: w.outerWidth, h: w.outerHeight };
      if (bounds.w >= 240 && bounds.h >= 240) localStorage.setItem(BOUNDS_KEY(name), JSON.stringify(bounds));
    };
    // Browsers have no "moved" event for a window: check now and then.
    const timer = setInterval(save, 1500);
    let appClosing = false;
    const onHide = () => {
      save();
      onWindowRef.current?.(null);
      // The writer closed it: dock. (Not when the whole app is closing: in the
      // desktop app it opens again next time.)
      if (!appClosing) onClosedRef.current();
    };
    // Closing or reloading the app closes its windows too.
    const onMainHide = () => {
      appClosing = true;
      w.close();
    };
    w.addEventListener("resize", save);
    w.addEventListener("pagehide", onHide);
    window.addEventListener("pagehide", onMainHide);

    return () => {
      save();
      clearInterval(timer);
      uninstallScroll();
      w.removeEventListener("resize", save);
      w.removeEventListener("pagehide", onHide);
      window.removeEventListener("pagehide", onMainHide);
      setContainer(null);
      onWindowRef.current?.(null);
      closing.set(
        name,
        window.setTimeout(() => {
          closing.delete(name);
          w.close();
        }, 60),
      );
    };
  }, [name, title]);

  return container ? createPortal(children, container) : null;
}
