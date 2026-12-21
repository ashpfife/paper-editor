// Words the spelling check shouldn't mark, though they're in no dictionary:
// the abbreviations citations use, people and places the paper is about, and
// foreign words set in italics. A name counts once the writer's own material
// vouches for it: it's in a source, the assignment or the setup, in a citation,
// or used more than once. A one-off is still marked, since it may be a slip.

import type { Node as PMNode } from "@tiptap/pm/model";

const ABBREVIATIONS = new Set(
  "qtd et al ibid cf pp vol vols nos ed eds trans par pars ch chs sec secs viz esp ca approx rev repr diss ms mss fig figs op cit loc sic passim".split(" "),
);
const NAME = /\p{Lu}[\p{L}\p{M}]+(?:['’-]\p{L}+)*/gu;
/** A word without a possessive ending or a full stop. */
export const bare = (w: string) => w.replace(/['’]s?$/u, "").replace(/\.$/, "");

/** Every capitalised word in some text. */
export function namesIn(...texts: string[]): Set<string> {
  const out = new Set<string>();
  for (const t of texts) for (const m of t.matchAll(NAME)) out.add(bare(m[0]));
  return out;
}

/** Decides, for one draft, whether a marked word is known after all. */
export function knownIn(doc: PMNode, names: Set<string>): (word: string, from: number, to: number) => boolean {
  const cited = new Set<string>();
  const seen = new Map<string, number>();
  doc.descendants((node) => {
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, undefined, " ");
    for (const m of text.matchAll(/\(([^()]*\d[^()]*)\)/g)) namesIn(m[1]).forEach((n) => cited.add(n));
    for (const m of text.matchAll(NAME)) {
      const w = bare(m[0]);
      seen.set(w, (seen.get(w) ?? 0) + 1);
    }
    return false;
  });
  const italic = doc.type.schema.marks.italic;
  return (word, from, to) => {
    const w = bare(word.trim());
    if (ABBREVIATIONS.has(w.toLowerCase())) return true;
    if (/^\p{Lu}/u.test(w) && (names.has(w) || cited.has(w) || (seen.get(w) ?? 0) > 1)) return true;
    return !!italic && /[^\u0000-\u007f’‘“”–—]/.test(w) && doc.rangeHasMark(from, to, italic);
  };
}
