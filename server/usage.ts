// Token counts in the app on your own computer: kept in a file next to the AI
// settings, and shown in Settings, under Token usage. Signing in turns sharing
// on (the sign-in form says so): what's counted from then on also goes to your
// account on the website, the counts alone, by month and feature. Turned off, it
// stays off on this computer until it's turned on again.

import { randomUUID } from "node:crypto";
import path from "node:path";
import type { Hono } from "hono";
import type { AiTask } from "../shared/api";
import { cleanUsed, isFeature, isMonth, monthOf, nothing, plus, type MyUsage, type SharedUsage, type Tokens, type UsageRow, type Used } from "../shared/usage";
import { CONFIG_FILE, readJson, writeJson } from "./configFile";

/** By "2026-12 chat". */
type Counts = Record<string, Used>;
/** `source` stands for this app; a new one each time sharing is turned on. `behind`: not all sent yet. */
type Share = { account: string; source: string; counts: Counts; behind?: boolean };
type Saved = { counts: Counts; share?: Share; off?: true };
/** The account signed in here, and how to reach the website with it. */
export type Way = { account(): string | null; send(what: string, body: unknown): Promise<Response> };

const cleanCounts = (raw: unknown): Counts => {
  const out: Counts = {};
  for (const [k, v] of Object.entries(raw && typeof raw === "object" ? raw : {})) {
    const [month, feature] = k.split(" ");
    if (isMonth(month) && isFeature(feature)) out[k] = cleanUsed(v);
  }
  return out;
};
const add = (to: Counts, feature: AiTask, t: Tokens) => {
  const k = `${monthOf()} ${feature}`;
  to[k] = plus(to[k] ?? nothing(), { ...t, calls: 1 });
};
const list = (counts: Counts) => Object.entries(counts).map(([k, u]) => ({ month: k.slice(0, 7), feature: k.slice(8) as AiTask, ...u }));

export function usageBook(file = path.join(path.dirname(CONFIG_FILE), "usage.json"), wait = 20_000) {
  const raw = readJson(file) as Partial<Saved>;
  const saved: Saved = { counts: cleanCounts(raw.counts), ...(raw.off === true ? { off: true } : {}) };
  if (raw.share?.account && raw.share.source) saved.share = { ...raw.share, counts: cleanCounts(raw.share.counts) };
  let way: Way | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const keep = () => {
    try {
      writeJson(file, saved);
    } catch {
      /* a full or read-only disk: the count is lost, the reply isn't */
    }
  };
  /** Sharing, and still with the account that's signed in. */
  const sharing = () => (saved.share && way?.account() === saved.share.account ? saved.share : null);

  async function send() {
    clearTimeout(timer);
    timer = undefined;
    const s = sharing();
    if (!s?.behind) return;
    delete s.behind;
    const rows = list(s.counts).sort((a, b) => b.month.localeCompare(a.month)).slice(0, 200);
    const ok = await way!.send("/api/usage/share", { source: s.source, rows } satisfies SharedUsage).then((r) => r.ok, () => false);
    // Tried again with the next count, or the next time the app opens.
    if (!ok) s.behind = true;
    keep();
  }
  const start = (account: string) => void (saved.share = { account, source: randomUUID(), counts: {} });
  const later = () => {
    timer ??= setTimeout(() => void send(), wait);
    timer.unref?.();
  };

  return {
    count(feature: AiTask, t: Tokens) {
      add(saved.counts, feature, t);
      const s = sharing();
      if (s) {
        add(s.counts, feature, t);
        s.behind = true;
        later();
      }
      keep();
    },
    send,
    /** Signed in: shared from here on, unless it was turned off. */
    signedIn(account: string) {
      delete saved.share;
      if (!saved.off) start(account);
      keep();
    },
    signedOut() {
      if (!saved.share) return;
      delete saved.share;
      keep();
    },
    routes(app: Hono, w: Way) {
      way = w;
      if (sharing()?.behind) later();
      const mine = (from: string, to: string): MyUsage => ({
        rows: list(saved.counts).flatMap(({ month, ...r }): UsageRow[] => (month >= from && month <= to ? [r] : [])),
        share: { on: !!sharing(), account: !!w.account() },
      });
      const body = async (c: { req: { json(): Promise<unknown> } }) => ((await c.req.json().catch(() => null)) ?? {}) as Record<string, unknown>;
      app.post("/api/usage/mine", async (c) => {
        const b = await body(c);
        return c.json(mine(isMonth(b.from) ? b.from : monthOf(), isMonth(b.to) ? b.to : monthOf()));
      });
      app.post("/api/usage/sharing", async (c) => {
        const on = (await body(c)).on === true;
        const account = w.account();
        if (on && !account) return c.json({ error: "Sign in to go on.", signedOut: true }, 401);
        if (!on) {
          await send();
          delete saved.share;
          saved.off = true;
        } else {
          delete saved.off;
          if (!sharing()) start(account!);
        }
        keep();
        return c.json({ on: !!sharing() });
      });
    },
  };
}
