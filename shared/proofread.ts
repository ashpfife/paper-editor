// What the AI proofreader may change. The model names the words it would
// replace; here each is found in the paragraph, word for word, or dropped.
// Quotations are never touched, and neither is anything that amounts to
// rewriting: the fix has to be about the size of the mistake.

import type { ProofreadIssue } from "./api";

export type RawProof = { p: number; wrong: string; before: string; fix: string; why: string; sure: boolean };

const words = (s: string) => s.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0;

/** Where quotations and citations in brackets are: someone else's words. */
export function keptSpans(text: string): [number, number][] {
  const out: [number, number][] = [];
  for (const m of text.matchAll(/“[^”]*(?:”|$)|"[^"]*(?:"|$)|\([^()]*\d[^()]*\)/g)) out.push([m.index, m.index + m[0].length]);
  return out;
}

export function placeIssues(paragraphs: string[], raw: RawProof[]): ProofreadIssue[] {
  const out: ProofreadIssue[] = [];
  for (const r of raw) {
    const text = paragraphs[r.p - 1];
    if (!text || !r.wrong.trim() || r.wrong === r.fix) continue;
    // Small fixes only: never a rewritten sentence.
    if (words(r.wrong) > 10 || words(r.fix) > words(r.wrong) + 3 || r.fix.includes("\n")) continue;
    // With the words before it, or else the only place it occurs.
    const at = r.before ? text.indexOf(r.before + r.wrong) : -1;
    let start = at >= 0 ? at + r.before.length : -1;
    if (start < 0) {
      start = text.indexOf(r.wrong);
      if (start < 0 || text.indexOf(r.wrong, start + 1) >= 0) continue;
    }
    let end = start + r.wrong.length;
    let fix = r.fix;
    // Only what changes: "costs was" → "costs were" is about "was". Whole words, so it reads well in a list.
    const lead = /^(?:\S+\s+)+/.exec(r.wrong)?.[0] ?? "";
    let same = 0;
    for (const m of lead.matchAll(/\S+\s+/g)) {
      if (!fix.startsWith(r.wrong.slice(0, m.index + m[0].length))) break;
      same = m.index + m[0].length;
    }
    if (same && fix.length > same) {
      start += same;
      fix = fix.slice(same);
    }
    // And the same from the other end: "less workers" → "fewer workers" is about "less".
    for (;;) {
      const tail = /\s+\S+$/.exec(text.slice(start, end))?.[0];
      if (!tail || !fix.endsWith(tail) || fix.length <= tail.length) break;
      end -= tail.length;
      fix = fix.slice(0, -tail.length);
    }
    // A word taken out goes with one of its spaces.
    if (!fix.trim() && text[end] === " " && (start === 0 || text[start - 1] === " ")) end++;
    if (/[\p{L}\p{N}]/u.test(text[start - 1] ?? "") && /^[\p{L}\p{N}]/u.test(text[start])) continue; // inside a word
    if (/[\p{L}\p{N}]/u.test(text[end] ?? "") && /[\p{L}\p{N}]$/u.test(text.slice(start, end))) continue;
    if (keptSpans(text).some(([a, b]) => start < b && end > a)) continue;
    if (out.some((o) => o.paragraph === r.p - 1 && start < o.end && end > o.start)) continue;
    out.push({ paragraph: r.p - 1, start, end, fix, why: r.why.trim().slice(0, 140), sure: r.sure });
  }
  return out.sort((a, b) => a.paragraph - b.paragraph || a.start - b.start);
}

/** The words that were asked about, in the case the answer gives them; anything else in the answer is dropped. */
export function realWords(asked: string[], real: string[]): string[] {
  const byLower = new Map<string, string>();
  for (const w of asked) byLower.set(w.toLowerCase(), w);
  return [...new Set(real.map((w) => w.trim()).filter((w) => byLower.has(w.toLowerCase())))];
}
