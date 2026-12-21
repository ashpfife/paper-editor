// Short messages at the bottom of the window ("Saved a PDF", "Paper deleted ·
// Undo"). One store for the whole app; <Toasts/> draws them.

import { useSyncExternalStore } from "react";

export type Toast = {
  id: number;
  message: string;
  kind: "info" | "success" | "error";
  action?: { label: string; run: () => void };
  at: number;
};

let toasts: Toast[] = [];
let seq = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());

export function toast(
  message: string,
  opts: { kind?: Toast["kind"]; action?: Toast["action"]; ms?: number } = {},
): number {
  const t: Toast = { id: ++seq, message, kind: opts.kind ?? "info", action: opts.action, at: Date.now() };
  // One at a time, except that an Undo or an error stays its full time. Three at most.
  toasts = [...toasts.filter(lasting).slice(-2), t];
  emit();
  setTimeout(() => dismiss(t.id), opts.ms ?? (opts.action ? 8000 : 3500));
  return t.id;
}

const lasting = (t: Toast) => t.kind === "error" || t.action?.label === "Undo";

/** Another screen opened: messages about the last one go, so they don't cover it. */
export function settleToasts() {
  const next = toasts.filter((t) => lasting(t) || Date.now() - t.at < 500);
  if (next.length !== toasts.length) {
    toasts = next;
    emit();
  }
}

export function dismiss(id: number) {
  const next = toasts.filter((t) => t.id !== id);
  if (next.length !== toasts.length) {
    toasts = next;
    emit();
  }
}

export function useToasts(): Toast[] {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => toasts,
  );
}
