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
  SourceRequest,
  SourceResponse,
  SourceStance,
  SynonymRequest,
  SynonymResponse,
  RephraseRequest,
  RephraseResponse,
} from "../shared/api";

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
 * Demo reader: the summary is the first sentence; points are the sentences
 * that share the most words with the thesis and outline (or carry figures),
 * each quoted as-is. Author and year come from a "By X" / "(2023)" line.
 */
export function mockSource(r: SourceRequest): SourceResponse {
  if (r.media) {
    // Demo mode can't read pictures: a canned reading, marked as from an image.
    const title = r.name.replace(/\.[^.]+$/, "");
    return {
      title,
      author: null,
      year: null,
      summary: `A ${r.media.type === "application/pdf" ? "scanned document" : "picture"} (demo mode can't read it; add an API key).`,
      points: [
        {
          text: "Demo point read from the picture.",
          quote: "words printed on the page in demo mode",
          page: r.media.type === "application/pdf" ? 1 : null,
          supports: r.setup.points.length ? 0 : null,
          stance: "supports",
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
  const target = [r.setup.thesis, ...r.setup.points].join(" ");
  const scored = sentences.map((s, i) => ({ s, i, score: overlap(target, s) * 2 + (/\d/.test(s) ? 1 : 0) }));
  const picked = scored
    .slice(1)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, 5);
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
    points: picked.map(({ s }) => {
      let supports: number | null = null;
      let best = 0;
      for (const [i, p] of r.setup.points.entries()) {
        const o = overlap(p, s);
        if (o > best) [best, supports] = [o, i];
      }
      const stance: SourceStance = /\b(however|but|although|critics|despite)\b/i.test(s) ? "challenges" : supports != null ? "supports" : "context";
      return { text: trimWords(s, 20), quote: s, page: pageOf(s), supports, stance };
    }),
  };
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
