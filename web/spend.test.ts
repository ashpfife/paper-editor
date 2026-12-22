import { describe, expect, it } from "vitest";
import { OverLimit } from "../server/config";
import { costOf, leftOf, meterOf } from "./spend";

const used = (over: object) => ({ input: 0, cacheWrite: 0, cacheRead: 0, output: 0, ...over });

/** The two statements spend.ts uses, over a Map. */
function fakeDb() {
  const rows = new Map<string, number>();
  const prepare = (sql: string) => ({
    bind: (...v: unknown[]) => {
      const [a, b, n] = v as [string, string, number];
      return {
        run: () => {
          const next = Math.max(0, (rows.get(`${a} ${b}`) ?? 0) + n);
          rows.set(`${a} ${b}`, next);
          return { results: [{ micros: next }] };
        },
        first: async () => (sql.startsWith("SELECT") ? (rows.get(`${a} ${b}`) ?? null) : null),
      };
    },
  });
  const batch = async (list: { run(): unknown }[]) => list.map((s) => s.run());
  return { prepare, batch } as unknown as D1Database;
}

describe("the shared key's allowance", () => {
  it("prices what was used", () => {
    expect(costOf("claude-sonnet-5-5", used({ input: 1000, output: 500 }))).toBe(1000 * 2 + 500 * 10);
    expect(costOf("claude-haiku-5-5", used({ input: 1_000 }))).toBe(100);
    // A long prompt costs Haiku five times as much.
    expect(costOf("claude-haiku-5-5", used({ input: 200_000 }))).toBe(100_000);
    expect(() => costOf("claude-something-else", used({ input: 1 }))).toThrow(OverLimit);
    expect(() => costOf("constructor", used({ input: 1 }))).toThrow(OverLimit);
  });

  it("sets the most aside first, and gives back what wasn't used", async () => {
    const waits: Promise<unknown>[] = [];
    const env = { DB: fakeDb(), SHARED_MONTHLY_EACH: "0.10", SHARED_MONTHLY_ALL: "0.15" };
    const ctx = { waitUntil: (p: Promise<unknown>) => void waits.push(p) };
    const ann = meterOf(env, ctx, "ann");
    const tab = await ann.open("claude-sonnet-5-5", 0, 8000); // 8 cents
    expect(await leftOf(env, "ann")).toBeCloseTo(0.2);
    // A second one at the same moment would go past ten cents.
    await expect(ann.open("claude-sonnet-5-5", 0, 8000)).rejects.toThrow(OverLimit);
    expect(await leftOf(env, "ann")).toBeCloseTo(0.2);
    tab.close(used({ output: 1000 }));
    tab.close(used({ output: 1000 })); // only counts once
    await Promise.all(waits);
    expect(await leftOf(env, "ann")).toBeCloseTo(0.9);
  });

  it("stops everyone when the whole month's money is gone", async () => {
    const env = { DB: fakeDb(), SHARED_MONTHLY_EACH: "0.10", SHARED_MONTHLY_ALL: "0.15" };
    const ctx = { waitUntil: () => {} };
    await meterOf(env, ctx, "ann").open("claude-sonnet-5-5", 0, 9000);
    await expect(meterOf(env, ctx, "ben").open("claude-sonnet-5-5", 0, 9000)).rejects.toThrow(OverLimit);
    await meterOf(env, ctx, "ben").open("claude-sonnet-5-5", 0, 5000);
  });

  it("only runs models it can price", () => {
    const m = meterOf({ DB: fakeDb(), SHARED_MONTHLY_EACH: "1", SHARED_MONTHLY_ALL: "1" }, { waitUntil: () => {} }, "ann");
    expect(m.allows("claude-sonnet-5-5")).toBe(true);
    expect(m.allows("claude-opus-5-5")).toBe(false);
  });
});
