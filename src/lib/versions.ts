// Earlier versions of a paper, kept as you write: one every ten minutes or so
// of work, one from before any big cut or restore, and any you name.

import type { Version } from "../types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
export const EVERY_MS = 10 * MINUTE;
/** Room for one paper's unnamed versions; pictures are what fills it. */
export const MAX_SIZE = 30_000_000;

/** Losing a quarter of the paper at once, and more than a few lines of it. */
export const bigCut = (before: number, after: number) => before - after >= 40 && after < before * 0.75;

/**
 * Which versions to let go: named ones never. The rest thin out with age: all
 * from the last day, one an hour for a week, one a day after that.
 */
export function toDrop(versions: Version[], now: number): string[] {
  const drop: string[] = [];
  const seen = new Set<string>();
  let size = 0;
  for (const v of [...versions].sort((a, b) => b.at - a.at)) {
    if (v.reason === "named") continue;
    const age = now - v.at;
    const slot = age < DAY ? v.id : age < 7 * DAY ? `h${Math.floor(v.at / HOUR)}` : `d${Math.floor(v.at / DAY)}`;
    size += v.size;
    // The newest always stays, whatever its size.
    if (seen.has(slot) || (size > MAX_SIZE && seen.size > 0)) {
      drop.push(v.id);
      size -= v.size;
    } else seen.add(slot);
  }
  return drop;
}
