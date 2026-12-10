// The "never write the paper" rules, enforced in code on the server.

export function wordCount(s: string): number {
  const t = s.trim();
  return t ? t.split(/\s+/).length : 0;
}

const END_PUNCT = /[.!?;:…]["'”’)\]]*$/;

export function cleanOption(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function validOpener(s: string): boolean {
  const t = cleanOption(s);
  const n = wordCount(t);
  return n >= 4 && n <= 8 && !END_PUNCT.test(t);
}

export function validDirection(s: string): boolean {
  const n = wordCount(cleanOption(s));
  return n >= 2 && n <= 14;
}

function words(s: string): Set<string> {
  return new Set(
    (s.toLowerCase().match(/[\p{L}\p{N}'’-]+/gu) ?? []).map((w) => w.replace(/’/g, "'")),
  );
}

/**
 * Keep synonyms of at most 3 words that are not the target itself and
 * (for single words) not already used in the paragraph. Dedupes, keeps order.
 */
export function filterSynonyms(options: string[], target: string, paragraph: string, max = 5): string[] {
  const used = words(paragraph);
  const t = cleanOption(target).toLowerCase();
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of options) {
    const o = cleanOption(raw).replace(/^["'“‘]|["'”’.,;:!?]$/g, "");
    const key = o.toLowerCase();
    if (!o || wordCount(o) > 3) continue;
    if (key === t || seen.has(key)) continue;
    if (wordCount(o) === 1 && used.has(key.replace(/’/g, "'"))) continue;
    seen.add(key);
    out.push(o);
    if (out.length >= max) break;
  }
  return out;
}

/** The longest highlight that gets reworded; longer ones are refused. */
export const MAX_REPHRASE_WORDS = 40;

/**
 * Keep rewordings that are not the target itself, not much longer than it,
 * and without end punctuation the target didn't have. Dedupes, keeps order.
 */
export function filterRephrase(options: string[], target: string, max = 5): string[] {
  const t = cleanOption(target);
  const n = wordCount(t);
  const limit = Math.min(MAX_REPHRASE_WORDS + 5, n + Math.max(3, Math.ceil(n * 0.3)));
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const seen = new Set([norm(t)]);
  const out: string[] = [];
  for (const raw of options) {
    let o = cleanOption(raw);
    // Wrapping quotes the model added, and a full stop the highlight didn't have.
    if (/^["“].*["”]$/.test(o) && !/^["“]/.test(t)) o = o.slice(1, -1).trim();
    if (/[.!?;:]$/.test(o) && !/[.!?;:]$/.test(t)) o = o.slice(0, -1).trim();
    const key = norm(o);
    if (!o || !key || seen.has(key) || wordCount(o) > limit) continue;
    seen.add(key);
    out.push(o);
    if (out.length >= max) break;
  }
  return out;
}

/** Full draft up to ~6,000 words; beyond that, first paragraph + last 1,500 words. */
export function trimDraft(draft: string): string {
  if (wordCount(draft) <= 6000) return draft;
  const firstPara = draft.split(/\n\s*\n/)[0] ?? "";
  const tail = draft.trim().split(/\s+/).slice(-1500).join(" ");
  return `${firstPara}\n\n[…middle of draft omitted…]\n\n${tail}`;
}
