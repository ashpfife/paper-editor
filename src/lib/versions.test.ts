import { describe, expect, it } from "vitest";
import type { Version } from "../types";
import { bigCut, MAX_SIZE, toDrop } from "./versions";

const now = Date.UTC(2026, 5, 20, 12, 30);
const MIN = 60_000;
const v = (id: string, minsAgo: number, extra: Partial<Version> = {}): Version => ({
  id,
  docId: "d",
  at: now - minsAgo * MIN,
  reason: "auto",
  words: 10,
  size: 100,
  content: null,
  ...extra,
});

describe("versions", () => {
  it("keeps everything from the last day", () => {
    expect(toDrop([v("a", 10), v("b", 20), v("c", 600)], now)).toEqual([]);
  });
  it("keeps one an hour for a week, then one a day, the newest of each", () => {
    const d = 24 * 60;
    expect(toDrop([v("a", 2 * d + 5), v("b", 2 * d + 15), v("c", 2 * d + 120)], now)).toEqual(["b"]);
    expect(toDrop([v("a", 10 * d), v("b", 10 * d + 120), v("c", 11 * d)], now)).toEqual(["b"]);
  });
  it("never drops a named one", () => {
    const d = 24 * 60;
    expect(toDrop([v("a", 10 * d), v("b", 10 * d + 5, { reason: "named", size: MAX_SIZE * 2 })], now)).toEqual([]);
  });
  it("lets the oldest go when pictures fill the room, but not the newest", () => {
    const big = { size: MAX_SIZE * 0.6 };
    expect(toDrop([v("a", 10, big), v("b", 20, big), v("c", 30)], now)).toEqual(["b"]);
    expect(toDrop([v("a", 10, { size: MAX_SIZE * 3 })], now)).toEqual([]);
  });
  it("knows a big cut", () => {
    expect(bigCut(400, 200)).toBe(true);
    expect(bigCut(400, 380)).toBe(false);
    expect(bigCut(30, 0)).toBe(false);
  });
});
