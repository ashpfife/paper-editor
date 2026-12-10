import { describe, expect, it } from "vitest";
import type { SourceDigest } from "./api";
import { briefsFor, citeOf, normalizeForMatch, processDigest, quoteInText } from "./sources";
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
