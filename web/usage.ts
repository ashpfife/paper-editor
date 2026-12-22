// Token counts on the website: added up for each account by month and feature,
// shown to that person, and to whoever runs the site (an account with `owner` set).

import type { Hono } from "hono";
import type { AiTask } from "../shared/api";
import { cleanUsed, isFeature, isMonth, monthOf, type AllUsage, type MyUsage, type Person, type Tokens, type UsageRow } from "../shared/usage";
import { bodyOf, signedIn, type C, type Site } from "./accounts";

const SITE = "site";
/** An app shares at most this many rows at once, and an account this many apps. */
const MOST_ROWS = 200;
const MOST_APPS = 20;

export function countOf(db: D1Database, ctx: { waitUntil(p: Promise<unknown>): void }, who: string) {
  return (feature: AiTask, t: Tokens) =>
    ctx.waitUntil(
      db
        .prepare(
          `INSERT INTO usage (user_id, month, feature, source, calls, input, cache_write, cache_read, output) VALUES (?, ?, ?, '${SITE}', 1, ?, ?, ?, ?)
           ON CONFLICT DO UPDATE SET calls = calls + 1, input = input + excluded.input, cache_write = cache_write + excluded.cache_write,
             cache_read = cache_read + excluded.cache_read, output = output + excluded.output`,
        )
        .bind(who, monthOf(), feature, t.input, t.cacheWrite, t.cacheRead, t.output)
        .run()
        // A count that's lost mustn't take the reply with it.
        .catch((err: Error) => console.error(JSON.stringify({ at: "usage", error: err.name, message: err.message }))),
    );
}

const SUMS = "SUM(calls) AS calls, SUM(input) AS input, SUM(cache_write) AS cacheWrite, SUM(cache_read) AS cacheRead, SUM(output) AS output";
type Row = Omit<UsageRow, "app"> & { user_id: string; app: number };
const rowOf = ({ user_id: _, app, ...r }: Row): UsageRow => ({ ...r, ...(app ? { app: true } : {}) });

async function months(c: C) {
  const b = await bodyOf(c);
  return { from: isMonth(b.from) ? b.from : monthOf(), to: isMonth(b.to) ? b.to : monthOf() };
}

export function usageRoutes(app: Hono<Site>) {
  app.use("/api/usage/*", signedIn);

  app.post("/api/usage/mine", async (c) => {
    const { from, to } = await months(c);
    const r = await c.env.DB.prepare(`SELECT user_id, feature, source <> '${SITE}' AS app, ${SUMS} FROM usage WHERE user_id = ? AND month BETWEEN ? AND ? GROUP BY feature, app`)
      .bind(c.var.user.id, from, to)
      .all<Row>();
    return c.json<MyUsage>({ rows: r.results.map(rowOf) });
  });

  app.post("/api/usage/all", async (c) => {
    // Only on the website itself, so a token kept by an app doesn't open it.
    if (!c.var.user.owner || c.var.app) return c.json({ error: "forbidden" }, 403);
    const { from, to } = await months(c);
    const db = c.env.DB;
    const [used, spent] = await db.batch([
      db.prepare(`SELECT user_id, feature, source <> '${SITE}' AS app, ${SUMS} FROM usage WHERE month BETWEEN ? AND ? GROUP BY user_id, feature, app`).bind(from, to),
      db.prepare("SELECT user_id, SUM(micros) AS micros FROM spend WHERE month BETWEEN ? AND ? GROUP BY user_id").bind(from, to),
    ]);
    const dollars = new Map((spent.results as { user_id: string; micros: number }[]).map((s) => [s.user_id, s.micros / 1_000_000]));
    const who = await db.prepare("SELECT id, email, name FROM users").all<Pick<Person, "id" | "email" | "name">>();
    const people = new Map(who.results.map((u) => [u.id, { ...u, dollars: dollars.get(u.id) ?? 0, rows: [] as UsageRow[] }]));
    for (const r of used.results as Row[]) people.get(r.user_id)?.rows.push(rowOf(r));
    return c.json<AllUsage>({ people: [...people.values()], dollars: dollars.get("*") ?? 0 });
  });

  /** From a desktop app whose writer turned sharing on. */
  app.post("/api/usage/share", async (c) => {
    if (!c.var.app) return c.json({ error: "forbidden" }, 403);
    const b = await bodyOf(c);
    const source = typeof b.source === "string" && /^[0-9a-f-]{36}$/.test(b.source) ? `app ${b.source}` : null;
    const rows = (Array.isArray(b.rows) ? b.rows : []) as Record<string, unknown>[];
    if (!source || rows.length > MOST_ROWS) return c.json({ error: "bad request" }, 400);
    const db = c.env.DB;
    const id = c.var.user.id;
    const others = await db.prepare(`SELECT COUNT(DISTINCT source) AS n FROM usage WHERE user_id = ? AND source <> '${SITE}' AND source <> ?`).bind(id, source).first<number>("n");
    if ((others ?? 0) >= MOST_APPS) return c.json({ error: "too many" }, 429);
    const good = rows.filter((r) => r && isMonth(r.month) && r.month <= monthOf(new Date(Date.now() + 86_400_000)) && isFeature(r.feature));
    if (good.length)
      await db.batch(
        good.map((r) => {
          const u = cleanUsed(r);
          return db
            .prepare(
              `INSERT INTO usage (user_id, month, feature, source, calls, input, cache_write, cache_read, output) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
               ON CONFLICT DO UPDATE SET calls = excluded.calls, input = excluded.input, cache_write = excluded.cache_write, cache_read = excluded.cache_read, output = excluded.output`,
            )
            .bind(id, r.month, r.feature, source, u.calls, u.input, u.cacheWrite, u.cacheRead, u.output);
        }),
      );
    return c.json({ ok: true });
  });
}
