// Target resolution and word replacement helpers. Pure functions over the
// text of one paragraph, so they are unit-tested without an editor.

export type Target = {
  /** Offsets into the paragraph text. [from, to) covers what gets replaced (brackets included). */
  from: number;
  to: number;
  /** The word or phrase sent to the model (no brackets). */
  text: string;
  /** Where the cursor goes after the replacement, as an offset past the replaced text. */
  skippedSpace: boolean;
  kind: "selection" | "bracket" | "word";
};

const WORD_CHAR = /[\p{L}\p{N}'’-]/u;

/**
 * Finds what synonym/antonym acts on. Uses the first that applies:
 * 1. the selection, 2. a [bracketed phrase] ending right before the cursor,
 * 3. the word just before the cursor, skipping one trailing space.
 *
 * `text` is the paragraph text. `cursor` is the cursor offset in it.
 * `selection` is [from, to) when text is selected within the paragraph.
 */
export function resolveTarget(text: string, cursor: number, selection?: [number, number] | null): Target | null {
  if (selection && selection[1] > selection[0]) {
    let [from, to] = selection;
    const raw = text.slice(from, to);
    // Leave punctuation and spaces at the edges of a selection in place.
    const lead = raw.length - raw.replace(/^[^\p{L}\p{N}]+/u, "").length;
    const trail = raw.length - raw.replace(/[^\p{L}\p{N}]+$/u, "").length;
    if (lead + trail >= raw.length) return null;
    from += lead;
    to -= trail;
    return { from, to, text: text.slice(from, to), skippedSpace: false, kind: "selection" };
  }

  const before = text.slice(0, cursor);

  const bracket = /\[([^\[\]]+)\]$/.exec(before);
  if (bracket) {
    const inner = bracket[1].trim();
    if (inner) return { from: cursor - bracket[0].length, to: cursor, text: inner, skippedSpace: false, kind: "bracket" };
  }

  let end = cursor;
  let skippedSpace = false;
  if (end > 0 && before[end - 1] === " ") {
    end -= 1;
    skippedSpace = true;
  }
  let start = end;
  while (start > 0 && WORD_CHAR.test(before[start - 1])) start -= 1;
  // Trim quotes/hyphens hugging the word ("'happy" -> happy).
  let word = text.slice(start, end);
  const lead = word.length - word.replace(/^['’-]+/, "").length;
  const trail = word.length - word.replace(/['’-]+$/, "").length;
  start += lead;
  end -= trail;
  word = text.slice(start, end);
  if (!word || !/[\p{L}\p{N}]/u.test(word)) return null;
  // A trailing quote/hyphen sits between the word and the cursor: it stays
  // where it is, and the cursor is restored past it.
  return { from: start, to: end, text: word, skippedSpace: skippedSpace || trail > 0, kind: "word" };
}

/** Makes `replacement` follow the capitalization of `original`. */
export function matchCase(original: string, replacement: string): string {
  const letters = original.replace(/[^\p{L}]/gu, "");
  if (letters.length > 1 && letters === letters.toUpperCase() && letters !== letters.toLowerCase()) {
    return replacement.toUpperCase();
  }
  const first = original.match(/\p{L}/u)?.[0];
  if (first && first === first.toUpperCase() && first !== first.toLowerCase()) {
    return replacement.charAt(0).toUpperCase() + replacement.slice(1);
  }
  // Lowercase original: lowercase the first letter unless the option looks
  // like a proper noun or acronym (all caps or inner capitals).
  if (/^\p{Lu}\p{Ll}*$/u.test(replacement.split(" ")[0] ?? "") && replacement.split(" ")[0].length > 1) {
    return replacement.charAt(0).toLowerCase() + replacement.slice(1);
  }
  return replacement;
}

/** Splits a paragraph into sentences and returns the one containing `offset` and the one before. */
export function sentenceAround(text: string, offset: number): { sentence: string; previous: string } {
  const parts: { start: number; end: number }[] = [];
  const re = /[^.!?]*(?:[.!?]+["'”’)\]]*|$)\s*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) && m[0].length > 0) {
    parts.push({ start: m.index, end: m.index + m[0].length });
    if (re.lastIndex >= text.length) break;
  }
  if (parts.length === 0) return { sentence: text.trim(), previous: "" };
  let i = parts.findIndex((p) => offset >= p.start && offset < p.end);
  if (i === -1) i = parts.length - 1;
  const get = (j: number) => (j >= 0 ? text.slice(parts[j].start, parts[j].end).trim() : "");
  return { sentence: get(i), previous: get(i - 1) };
}

