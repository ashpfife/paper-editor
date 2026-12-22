// What the shared AI key (the one a code word opens) may spend each month: so
// much per person, and so much in all. The most a request could cost is set
// aside before it's sent, and put right when the answer says what it used, so
// neither a burst of requests nor one that's cut off gets past the limit.

import { OverLimit, type Meter, type Tokens } from "../server/config";
import { monthOf } from "../shared/usage";

type Price = { input: number; cacheWrite: number; cacheRead: number; output: number };
const SONNET: Price = { input: 2, cacheWrite: 2.5, cacheRead: 0.1, output: 10 };
/** Dollars per million tokens. From platform.claude.com/docs/en/about-claude/pricing, December 2026. */
const PRICES: Record<string, (asked: number) => Price> = {
  "claude-haiku-5-5": (asked) =>
    asked > 100_000 ? { input: 0.5, cacheWrite: 0.625, cacheRead: 0.05, output: 2.5 } : { input: 0.1, cacheWrite: 0.125, cacheRead: 0.01, output: 0.5 },
  "claude-sonnet-5-5": () => SONNET,
  "claude-sonnet-5-6": () => SONNET,
};

/** In millionths of a dollar, which is what a price per million makes each token. */
export function costOf(model: string, t: Tokens): number {
  const p = Object.hasOwn(PRICES, model) ? PRICES[model](t.input + t.cacheWrite + t.cacheRead) : null;
  if (!p) throw new OverLimit(model);
  return Math.ceil(t.input * p.input + t.cacheWrite * p.cacheWrite + t.cacheRead * p.cacheRead + t.output * p.output);
}

const micros = (dollars: string) => Math.max(0, Math.round(Number(dollars) * 1_000_000)) || 0;
const EVERYONE = "*";

type Limits = Pick<Env, "DB"> & { SHARED_MONTHLY_EACH: string; SHARED_MONTHLY_ALL: string };

const spent = async (db: D1Database, who: string) =>
  (await db.prepare("SELECT micros FROM spend WHERE user_id = ? AND month = ?").bind(who, monthOf()).first<number>("micros")) ?? 0;

/** How much of a person's share is left, 0 to 1; nothing if everyone's is used up. */
export async function leftOf(env: Limits, who: string): Promise<number> {
  const [mine, all] = await Promise.all([spent(env.DB, who), spent(env.DB, EVERYONE)]);
  const most = micros(env.SHARED_MONTHLY_EACH);
  return !most || all >= micros(env.SHARED_MONTHLY_ALL) ? 0 : Math.max(0, 1 - mine / most);
}

export function meterOf(env: Limits, ctx: { waitUntil(p: Promise<unknown>): void }, who: string): Meter {
  const add = (month: string, id: string, n: number) =>
    env.DB.prepare(
      "INSERT INTO spend (user_id, month, micros) VALUES (?1, ?2, MAX(0, ?3)) ON CONFLICT DO UPDATE SET micros = MAX(0, micros + ?3) RETURNING micros",
    ).bind(id, month, n);
  const both = async (month: string, n: number) => {
    const r = await env.DB.batch<{ micros: number }>([add(month, who, n), add(month, EVERYONE, n)]);
    return r.map((x) => x.results[0].micros);
  };
  return {
    allows: (model) => Object.hasOwn(PRICES, model),
    async open(model, input, output) {
      const month = monthOf();
      // As if all of it were written to the cache, which costs the most.
      const most = costOf(model, { input: 0, cacheWrite: input, cacheRead: 0, output });
      const [mine, all] = await both(month, most);
      if (mine > micros(env.SHARED_MONTHLY_EACH) || all > micros(env.SHARED_MONTHLY_ALL)) {
        await both(month, -most);
        throw new OverLimit("limit");
      }
      let closed = false;
      return {
        close(used) {
          if (closed) return;
          closed = true;
          ctx.waitUntil(both(month, costOf(model, used) - most));
        },
      };
    },
  };
}
