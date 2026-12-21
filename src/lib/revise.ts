// The Revise tab's checks: things a careful reader would point at. All of it
// runs on this computer, and none of it says what to write: it marks the place
// and says why, and only offers a swap where one word plainly does the work of
// several ("in order to" → "to").

export type ReviseKind = "uncited" | "long" | "starts" | "repeat" | "wordy" | "vague" | "passive" | "casual";

export const REVISE_KINDS: { id: ReviseKind; label: string; why: string }[] = [
  { id: "uncited", label: "Quotes without a citation", why: "Say where these words come from." },
  { id: "long", label: "Long sentences", why: "Over 35 words. See if there are two ideas in it." },
  { id: "starts", label: "Same start, again and again", why: "Three or more sentences in a row open with the same word." },
  { id: "repeat", label: "Repeated words", why: "Used four or more times in one paragraph." },
  { id: "wordy", label: "Wordy phrases", why: "A shorter way says the same." },
  { id: "vague", label: "Vague words", why: "Cut it, or say exactly what you mean." },
  { id: "passive", label: "Passive voice", why: "Fine on purpose. Otherwise, say who did it." },
  { id: "casual", label: "Too casual for a paper", why: "Most teachers ask for full forms." },
];

/** One paragraph or heading: `text` has one character per position, a citation is CITE. */
export type ReviseBlock = { from: number; text: string; heading?: boolean };
export const CITE = "\ufffc";

export type ReviseItem = {
  kind: ReviseKind;
  from: number;
  to: number;
  /** What to show in the list. */
  text: string;
  /** e.g. "42 words", "5 times". */
  note?: string;
  /** A straight swap, when there is one. */
  fix?: string;
  /** Every place it happens, when that's more than one. */
  all?: { from: number; to: number }[];
};

export type Sentence = { from: number; to: number; text: string; words: number };

const wordsIn = (s: string) => s.match(/[\p{L}\p{N}]+(?:['’.-][\p{L}\p{N}]+)*/gu) ?? [];
const ABBR = /(?:\b(?:Dr|Mr|Mrs|Ms|Prof|St|vs|etc|al|e\.g|i\.e|cf|Fig|No|pp?|ed|vol|Jr|Sr|U\.S|U\.K)|\b\p{Lu})\.$/u;

/** A block's sentences, with where each is. "et al.", "Dr." and initials don't end one. */
export function sentencesOf(b: ReviseBlock): Sentence[] {
  const out: Sentence[] = [];
  let start = 0;
  const push = (end: number) => {
    const raw = b.text.slice(start, end);
    const lead = raw.length - raw.trimStart().length;
    const text = raw.trim();
    if (text) out.push({ from: b.from + start + lead, to: b.from + start + lead + text.length, text, words: wordsIn(text).length });
    start = end;
  };
  for (const m of b.text.matchAll(/[.!?]+["”’)\]]*(?=\s|$)|\n/g)) {
    const end = m.index + m[0].length;
    if (m[0].startsWith(".") && ABBR.test(b.text.slice(start, m.index + 1))) {
      // "et al. The" does start a sentence only after a real stop; keep going.
      continue;
    }
    push(end);
  }
  push(b.text.length);
  return out;
}

/** Where quotation marks open and close, inner text only. */
function quotesIn(text: string): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  for (const m of text.matchAll(/“([^”]+)”|"([^"]+)"/g)) out.push({ from: m.index, to: m.index + m[0].length });
  return out;
}

const WORDY: [string, string][] = [
  ["in order to", "to"],
  ["due to the fact that", "because"],
  ["owing to the fact that", "because"],
  ["because of the fact that", "because"],
  ["despite the fact that", "although"],
  ["in spite of the fact that", "although"],
  ["the fact that", ""],
  ["at this point in time", "now"],
  ["at the present time", "now"],
  ["in the event that", "if"],
  ["a large number of", "many"],
  ["a number of", "several"],
  ["a majority of", "most"],
  ["the majority of", "most"],
  ["has the ability to", "can"],
  ["have the ability to", "can"],
  ["is able to", "can"],
  ["are able to", "can"],
  ["for the purpose of", "for"],
  ["with regard to", "about"],
  ["with regards to", "about"],
  ["in regards to", "about"],
  ["in terms of", ""],
  ["it is important to note that", ""],
  ["it should be noted that", ""],
  ["it is worth noting that", ""],
  ["in today's society", ""],
  ["each and every", "every"],
  ["first and foremost", "first"],
  ["until such time as", "until"],
  ["in close proximity to", "near"],
  ["make use of", "use"],
  ["makes use of", "uses"],
  ["on a daily basis", "daily"],
  ["whether or not", "whether"],
];
const VAGUE = ["very", "really", "quite", "basically", "actually", "literally", "extremely", "totally", "things", "stuff", "a lot of", "a lot", "lots of", "somewhat", "sort of", "kind of", "I think", "I believe", "I feel", "in my opinion"];
const FULL: Record<string, string> = {
  "can't": "cannot", "won't": "will not", "shan't": "shall not", "let's": "let us", "it's": "it is", "that's": "that is", "there's": "there is",
  "what's": "what is", "who's": "who is", "here's": "here is", "he's": "he is", "she's": "she is", "i'm": "I am",
};
const IRREGULAR =
  "been|begun|bought|brought|built|caught|chosen|cut|done|drawn|driven|eaten|fallen|felt|found|forgotten|given|gone|grown|heard|held|hidden|hit|kept|known|laid|led|left|lent|lost|made|meant|met|paid|put|read|seen|sent|set|shown|shut|sold|spent|spoken|spread|stolen|struck|taken|taught|thought|thrown|told|understood|won|worn|written";
const PASSIVE = new RegExp(`\\b(?:am|is|are|was|were|be|been|being)\\s+(?:\\w+ly\\s+|not\\s+|also\\s+)?(?:[a-z]{2,}(?:ed)|${IRREGULAR})\\b`, "gi");
/** -ed words that describe rather than report ("is interested in"). */
const NOT_PASSIVE = /\b(?:interested|excited|tired|bored|worried|pleased|concerned|supposed|used|need|indeed|married|related|limited|detailed|complicated|advanced|experienced|motivated|satisfied|committed|dedicated|gone|been)$/i;

const STOP = new Set(
  "about above after again against almost along already although always among another around because become before being below between could doing during either enough every first found going great having however itself later least less likely might other others perhaps rather right seems several shall should since still their theirs them themselves then there these they thing think those though three through today together toward under until using wants where whether which while whole whose within without would years yours".split(" "),
);
/** "costs" and "cost" are one word here. */
const stem = (w: string) => w.replace(/(?:'s|’s)$/, "").replace(/ies$/, "y").replace(/(ss|us|is)$|(?<=[^s])s$/, "$1");

/** `topic`: words the paper is about (its title and thesis), which are bound to come up. */
export function revise(blocks: ReviseBlock[], topic = ""): ReviseItem[] {
  const out: ReviseItem[] = [];
  const about = new Set(wordsIn(topic.toLowerCase()).map(stem));
  for (const b of blocks) {
    if (b.heading) continue;
    const quotes = quotesIn(b.text);
    const quoted = (i: number) => quotes.some((q) => i > q.from && i < q.to);
    const add = (kind: ReviseKind, at: number, len: number, extra: Partial<ReviseItem> = {}) =>
      out.push({ kind, from: b.from + at, to: b.from + at + len, text: b.text.slice(at, at + len), ...extra });
    const each = (re: RegExp, fn: (at: number, text: string) => void) => {
      for (const m of b.text.matchAll(re)) if (!quoted(m.index)) fn(m.index, m[0]);
    };
    const sentences = sentencesOf(b);

    for (const s of sentences) if (s.words > 35) out.push({ kind: "long", from: s.from, to: s.to, text: s.text, note: `${s.words} words` });

    for (let i = 0; i < sentences.length; ) {
      const first = (s: Sentence) => wordsIn(s.text)[0]?.toLowerCase() ?? "";
      let j = i + 1;
      while (j < sentences.length && first(sentences[j]) === first(sentences[i])) j++;
      if (j - i >= 3 && first(sentences[i])) {
        const w = wordsIn(sentences[i].text)[0]!;
        const all = sentences.slice(i, j).map((s) => ({ from: s.from, to: s.from + w.length }));
        out.push({ kind: "starts", ...all[0], text: `“${w}…”`, note: `${j - i} in a row`, all });
      }
      i = j;
    }

    const uses = new Map<string, { from: number; to: number; word: string }[]>();
    for (const m of b.text.matchAll(/\p{L}[\p{L}’']{4,}/gu)) {
      const k = stem(m[0].toLowerCase());
      if (STOP.has(m[0].toLowerCase()) || about.has(k) || quoted(m.index)) continue;
      uses.set(k, [...(uses.get(k) ?? []), { from: b.from + m.index, to: b.from + m.index + m[0].length, word: m[0] }]);
    }
    for (const all of uses.values())
      if (all.length >= 4) out.push({ kind: "repeat", from: all[0].from, to: all[0].to, text: all[0].word.toLowerCase(), note: `${all.length} times`, all: all.map(({ from, to }) => ({ from, to })) });

    const taken: [number, number][] = [];
    for (const [phrase, short] of WORDY)
      each(new RegExp(`\\b${phrase.replace("'", "['’]")}\\b`, "gi"), (at, t) => {
        if (taken.some(([f, e]) => at < e && at + t.length > f)) return;
        taken.push([at, at + t.length]);
        add("wordy", at, t.length, short ? { fix: /^\p{Lu}/u.test(t) ? short[0].toUpperCase() + short.slice(1) : short } : {});
      });
    for (const w of VAGUE)
      each(new RegExp(`\\b${w}\\b`, "gi"), (at, t) => {
        if (taken.some(([f, e]) => at < e && at + t.length > f)) return;
        taken.push([at, at + t.length]);
        add("vague", at, t.length);
      });
    each(PASSIVE, (at, t) => !NOT_PASSIVE.test(t) && add("passive", at, t.length));
    each(/\b\p{L}+['’](?:t|re|ve|ll|m|d|s)\b/giu, (at, t) => {
      const key = t.toLowerCase().replace("’", "'");
      const full =
        FULL[key] ??
        (key.endsWith("n't") ? `${key.slice(0, -3)} not` : key.endsWith("'re") ? `${key.slice(0, -3)} are` : key.endsWith("'ve") ? `${key.slice(0, -3)} have` : key.endsWith("'ll") ? `${key.slice(0, -3)} will` : null);
      if (full) add("casual", at, t.length, { fix: /^\p{Lu}/u.test(t) ? full[0].toUpperCase() + full.slice(1) : full });
    });

    for (const q of quotes) {
      const inner = b.text.slice(q.from + 1, q.to - 1);
      if (wordsIn(inner).length < 4) continue;
      // Cited anywhere in its sentence or right after it, by a citation or typed brackets.
      const s = sentences.find((x) => x.from - b.from <= q.from && x.to - b.from >= q.to);
      const start = s ? s.from - b.from : q.from;
      const end = Math.min(b.text.length, Math.max(q.to, s ? s.to - b.from : q.to) + 3);
      const rest = b.text.slice(start, q.from) + b.text.slice(q.to, end);
      if (rest.includes(CITE) || /\([^()]*(?:\d|\b\p{Lu}\p{L}+)[^()]*\)/u.test(rest)) continue;
      add("uncited", q.from, q.to - q.from);
    }
  }
  return out.sort((a, b) => a.from - b.from);
}

const syllables = (word: string) => {
  const w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length <= 3) return w ? 1 : 0;
  return Math.max(1, (w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").match(/[aeiouy]{1,2}/g) ?? []).length);
};

export type ReviseStats = { words: number; sentences: Sentence[]; average: number; grade: number | null };

/** Sentence lengths for the rhythm chart, and the school grade it reads at (Flesch–Kincaid). */
export function reviseStats(blocks: ReviseBlock[]): ReviseStats {
  const sentences = blocks.filter((b) => !b.heading).flatMap(sentencesOf).filter((s) => s.words > 0);
  const all = sentences.flatMap((s) => wordsIn(s.text));
  const words = all.length;
  const average = sentences.length ? words / sentences.length : 0;
  const grade = words >= 60 ? 0.39 * average + 11.8 * (all.reduce((n, w) => n + syllables(w), 0) / words) - 15.59 : null;
  return { words, sentences, average, grade: grade == null ? null : Math.max(1, Math.round(grade)) };
}
