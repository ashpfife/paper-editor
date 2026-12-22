// "Remind me later" for a new version: until when not to ask, and a version the
// writer doesn't want to hear about. Kept on this computer. A reminder holds for
// any version that comes out meanwhile; skipping is for that one version only.

import { useEffect, useState, useSyncExternalStore } from "react";
import type { UpdateState } from "./desktop";

export type Later = { until?: number; skip?: string };
export type When = "hour" | "tomorrow" | "week";

const KEY = "inkling.updateLater";
/** Nobody can ask for longer than this, so a later date means the clock was wrong. */
const LONGEST = 8 * 24 * 60 * 60 * 1000;

export function cleanLater(raw: unknown): Later {
  const r = (raw && typeof raw === "object" ? raw : {}) as Later;
  return {
    ...(typeof r.until === "number" && Number.isFinite(r.until) ? { until: r.until } : {}),
    ...(typeof r.skip === "string" && r.skip ? { skip: r.skip } : {}),
  };
}
function load(): Later {
  try {
    return cleanLater(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return {};
  }
}

/** "Tomorrow" and "next week" are mornings, not the minute you happened to click. */
export function timeFor(when: When, now = Date.now()): number {
  if (when === "hour") return now + 60 * 60 * 1000;
  const d = new Date(now);
  d.setDate(d.getDate() + (when === "tomorrow" ? 1 : 7));
  d.setHours(8, 0, 0, 0);
  return d.getTime();
}

export const isSkipped = (version: string | undefined, l: Later) => !!version && l.skip === version;
export const isWaiting = (l: Later, now = Date.now()) => l.until !== undefined && l.until > now && l.until - now <= LONGEST;

/** Is there a new version to ask about now? */
export const shouldAsk = (s: UpdateState | null, l: Later, now = Date.now()) =>
  !!s && (s.status === "available" || s.status === "ready") && !!s.latest && !isSkipped(s.latest.version, l) && !isWaiting(l, now);

let later: Later = typeof localStorage === "undefined" ? {} : load();
const listeners = new Set<() => void>();
export const getLater = () => later;
export function setLater(next: Later) {
  later = next;
  localStorage.setItem(KEY, JSON.stringify(next));
  listeners.forEach((f) => f());
}
export const useLater = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    getLater,
    getLater,
  );

/** Looks again every half minute while a reminder is waiting (a long timer would stop while the computer sleeps). */
export function useTickWhile(waiting: boolean) {
  const [, setNow] = useState(0);
  useEffect(() => {
    if (!waiting) return;
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [waiting]);
}
