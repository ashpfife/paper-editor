// Token counts, by what the AI was used for. The app on your own computer keeps
// them in a file there; the website keeps them with the account.

import { TASKS, type AiTask } from "./api";

/** `input` is what was sent for the first time; `cacheRead` was sent again and cost about a tenth. */
export type Tokens = { input: number; cacheWrite: number; cacheRead: number; output: number };
export type Used = Tokens & { calls: number };
/** `app`: shared from a desktop app, not used on the website. */
export type UsageRow = Used & { feature: AiTask; app?: boolean };
/** Months like "2026-12", first and last. */
export type UsageAsk = { from: string; to: string };
/** `share`: only in the desktop app. `account` is whether there's one to share with. */
export type MyUsage = { rows: UsageRow[]; share?: { on: boolean; account: boolean } };
/** `dollars`: what they spent of the code word's key. */
export type Person = { id: string; email: string; name: string; dollars: number; rows: UsageRow[] };
export type AllUsage = { people: Person[]; dollars: number };
/** What a desktop app shares: its counts for each month and feature so far, so sending them twice changes nothing. */
export type SharedUsage = { source: string; rows: (Used & { month: string; feature: AiTask })[] };

export const USED_KEYS = ["calls", "input", "cacheWrite", "cacheRead", "output"] as const;
export const nothing = (): Used => ({ calls: 0, input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });
export const plus = (a: Used, b: Used): Used => ({
  calls: a.calls + b.calls,
  input: a.input + b.input,
  cacheWrite: a.cacheWrite + b.cacheWrite,
  cacheRead: a.cacheRead + b.cacheRead,
  output: a.output + b.output,
});
export const sentOf = (u: Tokens) => u.input + u.cacheWrite + u.cacheRead;
export const totalOf = (u: Tokens) => sentOf(u) + u.output;

export const monthOf = (at = new Date()) => at.toISOString().slice(0, 7);
export const isMonth = (v: unknown): v is string => typeof v === "string" && /^20\d\d-(0[1-9]|1[0-2])$/.test(v);
export const isFeature = (v: unknown): v is AiTask => TASKS.some((t) => t.id === v);
/** Counts from somewhere else, made safe to keep: whole numbers, none below zero. */
export const cleanUsed = (v: unknown): Used => {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const whole = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.min(1e12, Math.max(0, Math.round(n))) : 0);
  return { calls: whole(o.calls), input: whole(o.input), cacheWrite: whole(o.cacheWrite), cacheRead: whole(o.cacheRead), output: whole(o.output) };
};

/** One row per feature, most tokens first. */
export function byFeature(rows: UsageRow[]): UsageRow[] {
  const all = new Map<AiTask, UsageRow>();
  for (const r of rows) all.set(r.feature, { feature: r.feature, ...plus(all.get(r.feature) ?? nothing(), r) });
  return [...all.values()].sort((a, b) => totalOf(b) - totalOf(a));
}
