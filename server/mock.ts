// Canned results for demo mode (no API key) and for the acceptance test.
// Clearly not the real model: the client labels the session "demo AI".

import type {
  CoverageRequest,
  CoverageResponse,
  NextRequest,
  NextResponse,
  OpenerRequest,
  OpenerResponse,
  SetupRequest,
  SetupResponse,
  SourcePool,
  SourcePoolRequest,
  SourcePoolResponse,
  SourceRankRequest,
  SourceRequest,
  SourceResponse,
  SourceStance,
  SynonymRequest,
  SynonymResponse,
  RephraseRequest,
  RephraseResponse,
} from "../shared/api";

import { digestFromPool, type PoolPick } from "../shared/sources";

type Table = Record<string, { plain: string[]; stronger?: string[]; weaker?: string[] }>;

const SYN: Table = {
  happy: {
    plain: ["pleased", "glad", "content", "cheerful", "satisfied"],
    stronger: ["delighted", "thrilled", "elated", "overjoyed", "ecstatic"],
    weaker: ["content", "satisfied", "pleased", "okay", "fine"],
  },
  "very happy": { plain: ["overjoyed", "elated", "thrilled", "delighted", "ecstatic"] },
  sad: { plain: ["unhappy", "downcast", "gloomy", "glum", "dejected"], stronger: ["miserable", "heartbroken", "devastated", "despondent", "crushed"] },
  important: { plain: ["significant", "crucial", "vital", "key", "essential"], stronger: ["critical", "pivotal", "paramount", "indispensable", "vital"] },
  good: { plain: ["sound", "solid", "strong", "effective", "worthwhile"], stronger: ["excellent", "outstanding", "superb", "exceptional", "remarkable"] },
  bad: { plain: ["poor", "weak", "flawed", "harmful", "inadequate"], stronger: ["dreadful", "disastrous", "abysmal", "catastrophic", "atrocious"] },
  big: { plain: ["large", "sizable", "substantial", "major", "considerable"], stronger: ["huge", "enormous", "massive", "immense", "vast"] },
  show: { plain: ["reveal", "demonstrate", "indicate", "suggest", "illustrate"] },
  shows: { plain: ["reveals", "demonstrates", "indicates", "suggests", "illustrates"] },
  said: { plain: ["stated", "noted", "argued", "claimed", "observed"] },
  ran: { plain: ["sprinted", "dashed", "raced", "hurried", "jogged"] },
  lowers: { plain: ["reduces", "cuts", "decreases", "trims", "shrinks"] },
};

const ANT: Table = {
  happy: { plain: ["unhappy", "sad", "dejected", "miserable", "gloomy"], stronger: ["miserable", "devastated", "heartbroken", "despairing", "crushed"] },
  "team thrilled": { plain: ["team dismayed", "team disappointed", "team discouraged", "group deflated", "team crushed"] },
  "very happy": { plain: ["quite unhappy", "deeply sad", "miserable", "downcast", "dejected"] },
  "team happy": { plain: ["team unhappy", "team upset", "team dismayed", "team discouraged", "team gloomy"] },
  good: { plain: ["bad", "poor", "weak", "flawed", "harmful"] },
  important: { plain: ["trivial", "minor", "insignificant", "negligible", "peripheral"] },
  big: { plain: ["small", "minor", "modest", "slight", "tiny"] },
  lowers: { plain: ["raises", "increases", "inflates", "boosts", "lifts"] },
};

export function mockSynonym(r: SynonymRequest): SynonymResponse {
  const key = r.target.toLowerCase();
  const table = r.relation === "antonym" ? ANT : SYN;
  const row = table[key];
  if (row) {
    const list = (r.intensity === "stronger" && row.stronger) || (r.intensity === "weaker" && row.weaker) || row.plain;
    return { options: list };
  }
  // Unknown word: obviously canned, but shaped like real output.
  const words = key.split(/\s+/);
  if (r.relation === "antonym") {
    return { options: [`not ${key}`, `un${words[words.length - 1]}`, `less ${key}`].filter((o) => o.split(" ").length <= 3) };
  }
  return { options: [`${key} (alt 1)`, `${key} (alt 2)`, `${key} (alt 3)`].filter((o) => o.split(" ").length <= 3) };
}

/** A few mistakes the computer's own check lets through, and one that needs the writer. */
const PROOF: [RegExp, string, string, boolean][] = [
  [/\bcould of\b/gi, "could have", "“Of” is a mishearing of “have”.", true],
  [/\bloose their\b/gi, "lose their", "“Loose” means not tight.", true],
  [/\bless workers\b/gi, "fewer workers", "Workers can be counted.", false],
];
export function mockProofread(paragraphs: string[]) {
  return {
    issues: paragraphs.flatMap((text, i) =>
      PROOF.flatMap(([re, fix, why, sure]) =>
        [...text.matchAll(re)].map((m) => ({ p: i + 1, wrong: m[0], before: text.slice(Math.max(0, m.index - 12), m.index), fix, why, sure })),
      ),
    ),
  };
}

/** A few real words the computer's own check doesn't have. */
const REAL_WORDS = ["Zorblatt", "Ricapito", "Chamounix", "picaro", "heteroglossia"];
export function mockWords(asked: string[]) {
  const lower = new Set(asked.map((w) => w.toLowerCase()));
  return { real: REAL_WORDS.filter((w) => lower.has(w.toLowerCase())) };
}

const REPHRASE: Table = {
  "have made the decision to cut": { plain: ["have chosen to cut", "have decided to cut", "are cutting", "have cut"] },
  "due to the fact that": { plain: ["because", "since", "as"] },
  "a really big amount of money": { plain: ["a large sum", "considerable money", "substantial costs"], weaker: ["a fair amount of money", "some money"] },
};

export function mockRephrase(r: RephraseRequest): RephraseResponse {
  const key = r.target.toLowerCase();
  // Known phrases; the word tables for short ones ("very happy"); else canned.
  const row = REPHRASE[key] ?? SYN[key];
  if (row) {
    const list = (r.intensity === "stronger" && row.stronger) || (r.intensity === "weaker" && row.weaker) || row.plain;
    return { options: list };
  }
  return { options: [`${r.target} (reworded 1)`, `${r.target} (reworded 2)`, `${r.target} (reworded 3)`] };
}

const STOP = new Set(
  "the a an and or but of to in on for with as by at from that this these those it its is are was were be been being has have had not no can will would should could may might more most very than then so such into about over also which who whom what when where why how their there they them he she his her we our you your i my me".split(" "),
);

function keyPhrase(draft: string): string {
  const sentences = draft.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
  const last = sentences[sentences.length - 1] ?? "";
  const words = (last.match(/[A-Za-z][A-Za-z'-]+/g) ?? []).filter((w) => !STOP.has(w.toLowerCase()));
  return words.slice(-2).join(" ") || "your last sentence";
}

export function mockNext(r: NextRequest): NextResponse {
  const phrase = keyPhrase(r.currentParagraph || r.draft);
  const point = r.coverage.untouchedPoints[0];
  const req = r.coverage.uncoveredRequirements[0];
  const third = point
    ? { text: `Move to the next point: ${trimWords(point, 8)}.`, kind: "point" as const }
    : req
      ? { text: `Address the requirement: ${trimWords(req, 8)}.`, kind: "requirement" as const }
      : { text: `What follows from "${phrase}" for your thesis?`, kind: "claim" as const };
  // With sources, the second direction sends the writer to one of them.
  const src = r.sources?.find((s) => s.points.length);
  const second = src
    ? { text: trimWords(`Bring in ${src.cite} here: ${src.points[0].text}`, 13), kind: "source" as const }
    : { text: `Who would disagree about "${phrase}", and why?`, kind: "claim" as const };
  return {
    directions: [{ text: `Back up "${phrase}" with one figure or a named case.`, kind: "claim" }, second, third],
  };
}

/**
 * Demo reader, stage one: the summary is the first sentence; the passages are
 * the source's other sentences, each quoted as-is. Author and year come from a
 * "By X" / "(2023)" line.
 */
export function mockPool(r: SourcePoolRequest): SourcePoolResponse {
  if (r.media) {
    // Demo mode can't read pictures: a canned reading, marked as from an image.
    return {
      title: r.name.replace(/\.[^.]+$/, ""),
      author: null,
      year: null,
      summary: `A ${r.media.type === "application/pdf" ? "scanned document" : "picture"} (demo mode can't read it; add an API key).`,
      passages: [
        {
          text: "Demo point read from the picture.",
          quote: "words printed on the page in demo mode",
          page: r.media.type === "application/pdf" ? 1 : null,
        },
      ],
    };
  }
  const clean = r.text.replace(/\[page \d+\]/g, " ");
  const sentences = clean
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => {
      const n = s.split(" ").length;
      return n >= 6 && n <= 30;
    });
  const pageOf = (s: string) => {
    const at = r.text.indexOf(s.slice(0, 30));
    const before = at >= 0 ? r.text.slice(0, at).match(/\[page (\d+)\]/g) : null;
    return before ? Number(before[before.length - 1].match(/\d+/)![0]) : null;
  };
  const byLine = r.text.match(/^\s*By ([A-Z][\w'-]+(?: (?:and|&) [A-Z][\w'-]+)?)/m);
  const year = r.text.match(/\((\d{4})\)/)?.[1] ?? null;
  const firstLine = r.text.replace(/\[page \d+\]/g, "").trim().split("\n")[0]?.trim() ?? "";
  return {
    title: firstLine && firstLine.split(" ").length <= 14 ? firstLine : r.name.replace(/\.[^.]+$/, ""),
    author: byLine ? byLine[1] : null,
    year,
    summary: trimWords(sentences[0] ?? firstLine, 30),
    details: {
      kind: "article",
      authors: byLine ? byLine[1].split(/ (?:and|&) /).map((family) => ({ family, given: "" })) : [],
      container: /^\s*Published in (.+?)\.?$/m.exec(r.text)?.[1] ?? null,
      editors: [],
      publisher: null,
      month: null,
      day: null,
      volume: null,
      issue: null,
      pages: null,
      doi: /\b10\.\d{4,}\/[^\s,;]+/.exec(r.text)?.[0] ?? null,
      url: null,
    },
    passages: sentences.slice(1).map((s) => ({ text: trimWords(s, 20), quote: s, page: pageOf(s) })),
  };
}

/**
 * Demo reader, stage two: the five passages that share the most words with
 * the thesis and outline (or carry figures).
 */
export function mockRank(r: SourceRankRequest): { picks: PoolPick[] } {
  const { thesis, points } = r.setup;
  const target = [thesis, ...points].join(" ");
  const picks = r.pool.passages
    .map((p, i) => ({ p, i, score: r.pool.unchecked ? 0 : overlap(target, p.quote) * 2 + (/\d/.test(p.quote) ? 1 : 0) }))
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, 5)
    .map(({ p, i }) => {
      let supports: number | null = null;
      let best = 0;
      for (const [k, point] of points.entries()) {
        const o = overlap(point, p.quote);
        if (o > best) [best, supports] = [o, k];
      }
      // A picture's canned passage goes to the first point, as a stand-in.
      if (r.pool.unchecked) return { id: i + 1, supports: points.length ? 0 : null, stance: "supports" as SourceStance };
      const stance: SourceStance = /\b(however|but|although|critics|despite)\b/i.test(p.quote) ? "challenges" : supports != null ? "supports" : "context";
      return { id: i + 1, supports, stance };
    });
  return { picks };
}

/** The one-request reading: both stages together. */
export function mockSource(r: SourceRequest): SourceResponse {
  const raw = mockPool({ name: r.name, text: r.text, media: r.media, assignment: r.setup.assignment });
  const pool: SourcePool = r.media ? { ...raw, unchecked: true } : raw;
  const { picks } = mockRank({ pool, setup: r.setup });
  const digest = digestFromPool(pool, picks, r.setup.points.length);
  const { unchecked: _unchecked, ...rest } = digest ?? { title: raw.title, author: raw.author, year: raw.year, summary: raw.summary, points: [] };
  return rest;
}

function trimWords(s: string, n: number): string {
  const w = s.replace(/[.!?]+$/, "").split(/\s+/);
  return w.length > n ? w.slice(0, n).join(" ") + "…" : w.join(" ");
}

export function mockOpener(_r: OpenerRequest): OpenerResponse {
  return {
    openers: ["That cost does not disappear; it", "Employees, in turn, now pay for", "Consider what happens to the"],
  };
}

function overlap(a: string, b: string): number {
  const words = (s: string) => new Set((s.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !STOP.has(w)));
  const A = words(a);
  let n = 0;
  for (const w of words(b)) if (A.has(w)) n++;
  return n;
}

export function mockCoverage(r: CoverageRequest): CoverageResponse {
  const draftWords = r.draft.trim().split(/\s+/).filter(Boolean).length;
  const reqs = r.requirements.map((q, i) => {
    const o = overlap(r.draft, q.text);
    const status = o >= 3 ? "covered" : o >= 1 || (i === 0 && draftWords > 5) ? "in_progress" : "not_started";
    return { id: q.id, status } as const;
  });
  const paragraphs = r.draft.split(/\n\s*\n/).filter((p) => p.trim());
  const last = paragraphs[paragraphs.length - 1] ?? "";
  let currentPoint: number | null = null;
  let best = 0;
  r.skeleton.points.forEach((p, i) => {
    const o = overlap(last, p);
    if (o > best) {
      best = o;
      currentPoint = i;
    }
  });
  const developed = r.skeleton.points.map((p) => overlap(r.draft, p) > 0);
  const firstUndeveloped = developed.findIndex((d) => !d);
  return {
    requirements: reqs,
    currentPoint,
    nextPoint: r.skeleton.points.length ? (firstUndeveloped === -1 ? null : firstUndeveloped) : null,
  };
}

/** Demo mode's reading of a rough plan: the first line is the thesis, each line after it a paragraph. */
export function mockPlan(text: string) {
  const lines = text.split("\n").map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim()).filter(Boolean);
  const [first = "", ...rest] = lines;
  return {
    assignment: "",
    thesis: first.replace(/^thesis:?\s*/i, ""),
    points: [] as string[],
    paragraphs: rest.map((idea, i) => ({ type: i === 0 ? ("intro" as const) : i === rest.length - 1 ? ("conclusion" as const) : ("body" as const), idea, goal: "", info: "", section: "" })),
  };
}

export function mockSetup(r: SetupRequest): SetupResponse {
  const lines = r.assignment
    .split(/\n|(?<=[.!?])\s+/)
    .map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim())
    .filter((l) => l.length > 8 && /\b(must|should|include|cite|use|discuss|address|explain|argue|analy[sz]e|compare|support|provide|words?|pages?)\b/i.test(l));
  const m = /(\d[\d,]*)\s*(?:-|–|to)\s*(\d[\d,]*)\s*words?/i.exec(r.assignment) ?? /(\d[\d,]*)\s*words?/i.exec(r.assignment);
  let wordTarget: number | null = null;
  if (m) {
    const a = Number(m[1].replace(/,/g, ""));
    const b = m[2] ? Number(m[2].replace(/,/g, "")) : a;
    wordTarget = Math.round((a + b) / 2);
  }
  return { requirements: lines.slice(0, 8).map((l) => trimWords(l, 14)), wordTarget };
}
