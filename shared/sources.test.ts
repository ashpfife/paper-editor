import { describe, expect, it } from "vitest";
import type { SourceDigest, SourcePool } from "./api";
import {
  MAX_PASSAGES,
  MAX_POINTS,
  briefsFor,
  citeOf,
  digestFromPool,
  digestWithoutThesis,
  normalizeForMatch,
  processDigest,
  processPool,
  quoteInText,
} from "./sources";
import * as H from "../server/handlers";
import { cleanText } from "../src/lib/extract";

const TEXT = `[page 1]
Remote Work and the Office
By Chen (2023)
Firms that moved to hybrid schedules cut their office lease costs by 30 per-
cent within two years.

[page 2]
However, new employees reported weaker mentoring and slower promotion when they
rarely met colleagues in person.`;

const raw = (over: Partial<SourceDigest> = {}): SourceDigest => ({
  title: " Remote Work and the Office ",
  author: "Chen",
  year: "2023",
  summary: "Hybrid work cuts office costs but weakens mentoring.",
  points: [
    {
      text: "Hybrid firms cut lease costs 30% in two years.",
      quote: "cut their office lease costs by 30 percent within two years",
      page: 1,
      supports: 0,
      stance: "supports",
    },
    {
      text: "New hires get weaker mentoring.",
      quote: "“new employees reported weaker mentoring and slower promotion”",
      page: 2,
      supports: 1,
      stance: "challenges",
    },
    { text: "Invented.", quote: "productivity rose by 50 percent at every firm studied", page: 1, supports: 0, stance: "supports" },
  ],
  ...over,
});

describe("quote checking", () => {
  it("ignores spacing, line breaks, hyphenation, case and curly quotes", () => {
    const n = normalizeForMatch(TEXT);
    expect(quoteInText("cut their office LEASE costs by 30 percent", n)).toBe(true);
    expect(quoteInText("“weaker mentoring and slower promotion when they rarely met”", n)).toBe(true);
  });
  it("rejects words that aren't in the source, and very short quotes", () => {
    const n = normalizeForMatch(TEXT);
    expect(quoteInText("productivity rose by 50 percent", n)).toBe(false);
    expect(quoteInText("30 per", n)).toBe(false);
  });
});

describe("processDigest", () => {
  it("keeps verified points and drops invented ones", () => {
    const d = processDigest(raw(), TEXT, 3)!;
    expect(d.points.map((p) => p.text)).toEqual(["Hybrid firms cut lease costs 30% in two years.", "New hires get weaker mentoring."]);
    expect(d.points[1].quote).toBe("new employees reported weaker mentoring and slower promotion");
    expect(d.title).toBe("Remote Work and the Office");
  });
  it("clamps an outline index that doesn't exist, and bad pages", () => {
    const r = raw();
    r.points[0].supports = 7;
    r.points[0].page = -2;
    const d = processDigest(r, TEXT, 3)!;
    expect(d.points[0].supports).toBeNull();
    expect(d.points[0].page).toBeNull();
  });
  it("returns null when no point survives", () => {
    expect(processDigest(raw({ points: [raw().points[2]] }), TEXT, 3)).toBeNull();
  });
  it("keeps only a four-digit year", () => {
    expect(processDigest(raw({ year: "c. 2021?" }), TEXT, 3)!.year).toBe("2021");
    expect(processDigest(raw({ year: "n.d." }), TEXT, 3)!.year).toBeNull();
  });
});

describe("reading in two stages", () => {
  const rawPool = (): SourcePool => ({
    title: " Remote Work and the Office ",
    author: "Chen",
    year: "(2023)",
    summary: "Hybrid work cuts office costs but weakens mentoring.",
    passages: [
      { text: "Hybrid firms cut lease costs 30% in two years.", quote: "cut their office lease costs by 30 percent within two years", page: 1 },
      { text: "New hires get weaker mentoring.", quote: "“new employees reported weaker mentoring and slower promotion”", page: 2 },
      { text: "Invented.", quote: "productivity rose by 50 percent at every firm studied", page: 1 },
      { text: "The same passage again.", quote: "cut their office lease costs by 30 percent within two years", page: 1 },
    ],
  });

  it("keeps only passages whose quote is in the source, once each", () => {
    const pool = processPool(rawPool(), TEXT)!;
    expect(pool.passages.map((p) => p.text)).toEqual(["Hybrid firms cut lease costs 30% in two years.", "New hires get weaker mentoring."]);
    expect(pool.passages[1].quote).toBe("new employees reported weaker mentoring and slower promotion");
    expect(pool.title).toBe("Remote Work and the Office");
    expect(pool.year).toBe("2023");
    expect(pool.unchecked).toBeUndefined();
  });
  it("caps the pool, marks a picture's pool unchecked, and returns null when nothing survives", () => {
    const many = rawPool();
    many.passages = Array.from({ length: 50 }, (_, i) => ({ text: `Point ${i}.`, quote: `words printed on page number ${i} of it`, page: i + 1 }));
    const pool = processPool(many, null)!;
    expect(pool.passages).toHaveLength(MAX_PASSAGES);
    expect(pool.unchecked).toBe(true);
    expect(processPool({ ...rawPool(), passages: [rawPool().passages[2]] }, TEXT)).toBeNull();
  });

  it("builds the digest from picks, in pick order, with the pool's checked quotes", () => {
    const pool = processPool(rawPool(), TEXT)!;
    const d = digestFromPool(
      pool,
      [
        { id: 2, supports: 1, stance: "challenges" },
        { id: 1, supports: 0, stance: "supports" },
      ],
      3,
    )!;
    expect(d.points.map((p) => [p.quote, p.page, p.supports, p.stance])).toEqual([
      ["new employees reported weaker mentoring and slower promotion", 2, 1, "challenges"],
      ["cut their office lease costs by 30 percent within two years", 1, 0, "supports"],
    ]);
    expect([d.title, d.author, d.year, d.summary]).toEqual([pool.title, "Chen", "2023", pool.summary]);
  });
  it("drops picks that name no passage or repeat one, and clamps the outline index", () => {
    const pool = processPool(rawPool(), TEXT)!;
    const d = digestFromPool(
      pool,
      [
        { id: 0, supports: 0, stance: "supports" },
        { id: 9, supports: 0, stance: "supports" },
        { id: 1.5, supports: 0, stance: "supports" },
        { id: 1, supports: 7, stance: "nonsense" as "context" },
        { id: 1, supports: 0, stance: "supports" },
      ],
      3,
    )!;
    expect(d.points).toHaveLength(1);
    expect(d.points[0]).toMatchObject({ supports: null, stance: "context" });
    expect(digestFromPool(pool, [{ id: 5, supports: null, stance: "context" }], 3)).toBeNull();
  });
  it("every point of every digest is a passage of the pool, whatever the picks", () => {
    const many = rawPool();
    many.passages = Array.from({ length: 20 }, (_, i) => ({ text: `Point ${i}.`, quote: `words printed on page number ${i} of it`, page: i + 1 }));
    const pool = processPool(many, null)!;
    let seed = 7;
    const rand = (n: number) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
    for (let run = 0; run < 300; run++) {
      const picks = Array.from({ length: rand(14) }, () => ({
        id: rand(30) - 4,
        supports: rand(3) ? rand(6) - 1 : null,
        stance: (["supports", "challenges", "context"] as const)[rand(3)],
      }));
      const d = digestFromPool(pool, picks, 3);
      if (!d) continue;
      expect(d.points.length).toBeLessThanOrEqual(MAX_POINTS);
      expect(new Set(d.points.map((p) => p.quote)).size).toBe(d.points.length);
      expect(d.unchecked).toBe(true);
      for (const p of d.points) {
        expect(pool.passages).toContainEqual({ text: p.text, quote: p.quote, page: p.page });
        expect(p.supports == null || (p.supports >= 0 && p.supports < 3)).toBe(true);
      }
    }
  });
  it("with no thesis, takes the pool's own first passages", () => {
    const pool = processPool(rawPool(), TEXT)!;
    const d = digestWithoutThesis(pool)!;
    expect(d.points.map((p) => p.stance)).toEqual(["context", "context"]);
    expect(d.points.map((p) => p.supports)).toEqual([null, null]);
  });

  it("demo mode: one pool serves two theses, with different picks and checked quotes", async () => {
    const signal = new AbortController().signal;
    const text = [
      "This report looks at what remote work changed for firms and for staff.",
      "Firms that moved to hybrid schedules cut their office lease costs by 30 percent within two years.",
      "However, new employees reported weaker mentoring and slower promotion when they rarely met colleagues.",
      "Home heating bills rose for staff who stayed away from the office all winter.",
    ].join(" ");
    const pool = await H.sourcePool({ name: "chen.txt", text, assignment: "Write about remote work." }, "mock", signal);
    const read = (thesis: string, points: string[]) => H.sourceRank({ pool, setup: { assignment: "", thesis, points } }, "mock", signal);
    const a = await read("Remote work cuts office lease costs for firms.", ["Lease costs fall"]);
    const b = await read("Remote work harms mentoring of new employees.", ["Mentoring weakens"]);
    expect(a.points[0].quote).toContain("lease costs");
    expect(b.points[0].quote).toContain("mentoring");
    const normalized = normalizeForMatch(text);
    for (const p of [...a.points, ...b.points]) expect(quoteInText(p.quote, normalized)).toBe(true);
    // No thesis: the pool's order, and no ranking at all.
    const none = await read("", []);
    expect(none.points.map((p) => p.quote)).toEqual(pool.passages.slice(0, MAX_POINTS).map((p) => p.quote));
  });
});

describe("citations and briefs", () => {
  it("cites by author and year, else by title", () => {
    expect(citeOf({ author: "Chen", year: "2023", title: "X" })).toBe("Chen (2023)");
    expect(citeOf({ author: null, year: null, title: "Office Futures" })).toBe('"Office Futures"');
  });
  it("puts points for the focus outline point first, then counterpoints", () => {
    const a = processDigest(raw(), TEXT, 3)!;
    const b: SourceDigest = {
      ...a,
      author: "Ruiz",
      points: [{ ...a.points[0], text: "Ruiz context.", supports: null, stance: "context" }],
    };
    const briefs = briefsFor([a, b], 1, 2);
    expect(briefs.map((x) => x.label)).toEqual(["S1", "S2"]);
    // Point 1 (index 1) is the focus: Chen's mentoring point first; the
    // second slot goes to Chen's own first point (rank 0) over Ruiz's.
    expect(briefs[0].points.map((p) => p.text)).toEqual(["Hybrid firms cut lease costs 30% in two years.", "New hires get weaker mentoring."]);
    expect(briefs[1].points).toEqual([]);
  });
});

describe("cleanText", () => {
  it("rejoins hyphenated words and tidies spacing", () => {
    expect(cleanText("costs by 30 per-\ncent  within\r\n\r\n\r\n\r\ntwo years")).toBe("costs by 30 percent within\n\ntwo years");
  });
});
