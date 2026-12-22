import { mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { MyUsage, SharedUsage } from "../shared/usage";
import { usageBook } from "./usage";
import { usedOf } from "./wire";

const t = (input: number, output: number) => ({ input, cacheWrite: 0, cacheRead: 0, output });

function setUp() {
  const file = path.join(mkdtempSync(path.join(os.tmpdir(), "inkling-usage-")), "usage.json");
  const sent: SharedUsage[] = [];
  const at = { account: null as string | null, up: true };
  const open = () => {
    const book = usageBook(file, 60_000);
    const app = new Hono();
    book.routes(app, {
      account: () => at.account,
      send: async (_, body) => {
        if (!at.up) throw new Error("offline");
        sent.push(structuredClone(body) as SharedUsage);
        return new Response("{}");
      },
    });
    const ask = async <T>(what: string, body: object = {}) => (await (await app.request(`/api/usage/${what}`, { method: "POST", body: JSON.stringify(body) })).json()) as T;
    return { ...book, mine: () => ask<MyUsage>("mine"), share: (on: boolean) => ask("sharing", { on }) };
  };
  return { file, sent, at, open };
}

describe("token counts on your own computer", () => {
  it("adds up by feature, stays after a restart, and sends nothing without an account", async () => {
    const { sent, open } = setUp();
    const a = open();
    a.count("chat", t(100, 10));
    a.count("chat", t(50, 5));
    a.count("synonym", t(7, 1));
    await a.send();
    const { rows, share } = await open().mine();
    expect(rows.find((r) => r.feature === "chat")).toMatchObject({ calls: 2, input: 150, output: 15 });
    expect(rows).toHaveLength(2);
    expect(share).toEqual({ on: false, account: false });
    expect(sent).toEqual([]);
  });

  it("shares from signing in, only what's counted after it", async () => {
    const { sent, at, open } = setUp();
    const a = open();
    a.count("chat", t(1000, 100));
    at.account = "u1";
    a.signedIn("u1");
    expect((await a.mine()).share).toEqual({ on: true, account: true });
    a.count("chat", t(20, 2));
    await a.send();
    a.count("chat", t(30, 3));
    await a.send();
    // The totals so far, not one count after another, under the same name.
    expect(sent.map((s) => s.rows)).toMatchObject([[{ feature: "chat", calls: 1, input: 20 }], [{ feature: "chat", calls: 2, input: 50 }]]);
    expect(sent[0].source).toBe(sent[1].source);
  });

  it("sends what it couldn't once it can", async () => {
    const { sent, at, open } = setUp();
    at.account = "u1";
    const a = open();
    a.signedIn("u1");
    at.up = false;
    a.count("next", t(5, 1));
    await a.send();
    at.up = true;
    await open().send();
    expect(sent).toHaveLength(1);
  });

  it("stays off once turned off, even after signing in again", async () => {
    const { file, sent, at, open } = setUp();
    at.account = "u1";
    const a = open();
    a.signedIn("u1");
    await a.share(false);
    a.signedOut();
    a.signedIn("u1");
    a.count("chat", t(9, 9));
    await a.send();
    expect((await open().mine()).share?.on).toBe(false);
    expect(sent).toEqual([]);
    expect(JSON.parse(readFileSync(file, "utf8")).share).toBeUndefined();
    await a.share(true);
    a.count("chat", t(1, 1));
    await a.send();
    expect(sent[0].rows).toMatchObject([{ calls: 1, input: 1 }]);
  });
});

it("reads each provider's own way of counting", () => {
  expect(usedOf({ input_tokens: 100, input_tokens_details: { cached_tokens: 60 }, output_tokens: 9 })).toEqual({ input: 40, cacheWrite: 0, cacheRead: 60, output: 9 });
  expect(usedOf({ prompt_tokens: 100, completion_tokens: 5, total_tokens: 130 })).toEqual({ input: 100, cacheWrite: 0, cacheRead: 0, output: 30 });
  expect(usedOf({ prompt_tokens: 100, prompt_cache_hit_tokens: 80, completion_tokens: 5 })).toMatchObject({ input: 20, cacheRead: 80, output: 5 });
  expect(usedOf(undefined)).toEqual({ input: 0, cacheWrite: 0, cacheRead: 0, output: 0 });
});
