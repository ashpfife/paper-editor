// Rules for sources, shared by client and server: size cap, quote checking,
// citation labels, and choosing which points the other endpoints see.

import type { SourceBrief, SourceDigest, SourcePoint, SourceStance } from "./api";
import { cleanOption, wordCount } from "./rules";

/**
 * Most text read from one source: about 60-80k tokens, which keeps a request
 * under Haiku's 100k-token price step. Longer sources are cut and marked.
 */
export const MAX_SOURCE_CHARS = 250_000;

export const MAX_POINTS = 8;

/** Scanned PDFs go to the model as PDFs: its limit is 100 pages a request. */
export const MAX_SCANNED_PAGES = 100;
/** Base64 adds a third; this keeps the request under the API's 32 MB. */
export const MAX_SCANNED_BYTES = 20_000_000;

/**
 * Letters and digits only, lower case. Makes the quote check ignore spacing,
 * line breaks, hyphenation, curly quotes and dashes from PDF extraction.
 */
export function normalizeForMatch(s: string): string {
  return s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/\[page \d+\]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, "");
}

/** True when the quote occurs in the text (see normalizeForMatch). */
export function quoteInText(quote: string, normalizedText: string): boolean {
  const q = normalizeForMatch(quote);
  return q.length >= 12 && normalizedText.includes(q);
}

/** "Chen (2023)", "Chen", or the title in quotes. */
export function citeOf(d: Pick<SourceDigest, "author" | "year" | "title">): string {
  if (d.author) return d.year ? `${d.author} (${d.year})` : d.author;
  const t = d.title.length > 60 ? `${d.title.slice(0, 57)}…` : d.title;
  return d.year ? `"${t}" (${d.year})` : `"${t}"`;
}

const STANCES: SourceStance[] = ["supports", "challenges", "context"];

/**
 * Server-side checks on what the model returned: every point must carry a
 * quote that really is in the source, short enough to stay a pointer rather
 * than prose. Returns null when nothing usable is left.
 *
 * `text` is null for an image or scanned PDF: there is no text to check the
 * quotes against, so the digest is marked `unchecked` instead.
 */
export function processDigest(raw: SourceDigest, text: string | null, pointCount: number): SourceDigest | null {
  const normalized = text == null ? null : normalizeForMatch(text);
  const seen = new Set<string>();
  const points: SourcePoint[] = [];
  for (const p of raw.points) {
    const t = cleanOption(p.text);
    const quote = cleanOption(p.quote).replace(/^["“'‘]+|["”'’]+$/g, "");
    if (!t || wordCount(t) > 35 || wordCount(quote) > 45) continue;
    if (normalized == null ? normalizeForMatch(quote).length < 12 : !quoteInText(quote, normalized)) continue;
    const key = normalizeForMatch(quote);
    if (seen.has(key)) continue;
    seen.add(key);
    points.push({
      text: t,
      quote,
      page: Number.isInteger(p.page) && p.page! > 0 ? p.page : null,
      supports: Number.isInteger(p.supports) && p.supports! >= 0 && p.supports! < pointCount ? p.supports : null,
      stance: STANCES.includes(p.stance) ? p.stance : "context",
    });
    if (points.length >= MAX_POINTS) break;
  }
  if (!points.length) return null;
  const summary = cleanOption(raw.summary).split(/\s+/).slice(0, 60).join(" ");
  const year = raw.year && /\d{4}/.test(raw.year) ? raw.year.match(/\d{4}/)![0] : null;
  return {
    title: cleanOption(raw.title) || "Untitled source",
    author: raw.author ? cleanOption(raw.author) || null : null,
    year,
    summary,
    points,
    ...(normalized == null ? { unchecked: true } : {}),
  };
}

/**
 * The compact view of the writer's sources that next, opener and coverage get.
 * Points that help the outline point being written come first, then ones that
 * challenge the thesis (counterarguments), then the rest by the model's rank.
 */
export function briefsFor(
  digests: SourceDigest[],
  focusPoint: number | null,
  maxPoints: number,
): SourceBrief[] {
  type Ranked = { s: number; p: number; score: number };
  const ranked: Ranked[] = [];
  digests.forEach((d, s) =>
    d.points.forEach((pt, p) => {
      let score = p; // the model's own order
      if (focusPoint != null && pt.supports === focusPoint) score -= 100;
      else if (pt.stance === "challenges") score -= 50;
      ranked.push({ s, p, score });
    }),
  );
  const keep = new Set(
    ranked
      .sort((a, b) => a.score - b.score)
      .slice(0, maxPoints)
      .map((r) => `${r.s}:${r.p}`),
  );
  return digests.map((d, s) => ({
    label: `S${s + 1}`,
    cite: citeOf(d),
    summary: d.summary,
    points: d.points
      .filter((_, p) => keep.has(`${s}:${p}`))
      .map(({ text, page, supports, stance }) => ({ text, page, supports, stance })),
  }));
}
