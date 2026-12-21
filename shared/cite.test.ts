import { describe, expect, it } from "vitest";
import { blankDetails, checkFound, detailsFrom, initials, inText, missingDetails, namesFromLabel, parseNames, parseReference, plain, shortTitle, worksList, type CiteDetails, type CiteStyle, type Work } from "./cite";
import { normalizeForMatch } from "./sources";

const make = (id: string, d: Partial<CiteDetails>): Work => ({ id, details: { ...blankDetails(), ...d } });
const names = (s: string) => parseNames(s);

const article = make("a", {
  authors: names("Chen, Li Wei\nRuiz, Ana"),
  title: "Hidden Costs of Remote Work",
  container: "Journal of Labor Studies",
  volume: "12",
  issue: "3",
  year: "2023",
  pages: "45-67",
  doi: "10.1000/jls.2023.045",
});
const book = make("b", { kind: "book", authors: names("Okafor, Chidi"), title: "The Office at Home", publisher: "Harbor Press", year: "2021" });
const web = make("w", {
  kind: "web",
  authors: names("World Health Organization"),
  title: "Working from Home and Health",
  container: "WHO Newsroom",
  year: "2022",
  month: "3",
  day: "14",
  url: "https://www.who.int/remote",
});
const chapter = make("c", {
  kind: "chapter",
  authors: names("Haddad, Mona"),
  title: "Commuting and Its Discontents",
  container: "Cities After the Office",
  editors: names("Lee, Sam\nPark, Jo"),
  publisher: "Verso",
  year: "2020",
  pages: "101-120",
});
const many = make("m", { authors: names("Adams, Bea\nBrown, Cy\nCole, Dee"), title: "Teams Apart", container: "Work", year: "2019" });

const one = (w: Work, style: CiteStyle) => plain(worksList([w], style)[0].runs);
const text = (items: [string, string][], works: Work[], style: CiteStyle, named = false) =>
  plain(inText(items.map(([id, page]) => ({ id, page })), works, style, named));

describe("in-text citations", () => {
  it("MLA: names and page, no comma", () => {
    expect(text([["b", "12"]], [book], "mla")).toBe("(Okafor 12)");
    expect(text([["a", "45-47"]], [article], "mla")).toBe("(Chen and Ruiz 45–47)");
    expect(text([["m", ""]], [many], "mla")).toBe("(Adams et al.)");
    expect(text([["b", "p. 12"]], [book], "mla")).toBe("(Okafor 12)");
    expect(text([["w", "par. 4"]], [web], "mla")).toBe("(World Health Organization, par. 4)");
  });
  it("APA: names, year, p. or pp.", () => {
    expect(text([["b", "12"]], [book], "apa")).toBe("(Okafor, 2021, p. 12)");
    expect(text([["a", "45-47"]], [article], "apa")).toBe("(Chen & Ruiz, 2023, pp. 45–47)");
    expect(text([["m", ""]], [many], "apa")).toBe("(Adams et al., 2019)");
  });
  it("Chicago: names and year, then the page", () => {
    expect(text([["b", "12"]], [book], "chicago")).toBe("(Okafor 2021, 12)");
    expect(text([["a", ""]], [article], "chicago")).toBe("(Chen and Ruiz 2023)");
  });
  it("leaves the name out when the sentence has it", () => {
    expect(text([["b", "12"]], [book], "mla", true)).toBe("(12)");
    expect(text([["b", "12"]], [book], "apa", true)).toBe("(2021, p. 12)");
    expect(text([["b", ""]], [book], "chicago", true)).toBe("(2021)");
    // MLA with no page has nothing else to show, so the name stays.
    expect(text([["b", ""]], [book], "mla", true)).toBe("(Okafor)");
  });
  it("puts several works in one pair of brackets, in APA's order", () => {
    expect(text([["b", "3"], ["a", ""]], [article, book], "mla")).toBe("(Okafor 3; Chen and Ruiz)");
    expect(text([["b", ""], ["a", ""]], [article, book], "apa")).toBe("(Chen & Ruiz, 2023; Okafor, 2021)");
  });
  it("tells two works by one author apart", () => {
    const b2 = make("b2", { kind: "article", authors: names("Okafor, Chidi"), title: "A Desk of One's Own", container: "Space", year: "2021" });
    expect(text([["b", "12"]], [book, b2], "mla")).toBe("(Okafor, Office at Home 12)");
    expect(inText([{ id: "b", page: "12" }], [book, b2], "mla").find((r) => r.italic)?.text).toBe("Office at Home");
    expect(text([["b2", "4"]], [book, b2], "mla")).toBe("(Okafor, “Desk of One's Own” 4)");
    expect(text([["b2", ""]], [book, b2], "apa")).toBe("(Okafor, 2021a)");
    expect(text([["b", ""]], [book, b2], "chicago")).toBe("(Okafor 2021b)");
  });
  it("tells two people with one surname apart", () => {
    const other = make("o", { kind: "book", authors: names("Okafor, Ngozi"), title: "Lagos Hours", publisher: "Ace", year: "2018" });
    expect(text([["b", "12"]], [book, other], "mla")).toBe("(C. Okafor 12)");
    expect(text([["o", ""]], [book, other], "apa")).toBe("(N. Okafor, 2018)");
  });
  it("uses a short title when there's no author", () => {
    const anon = make("n", { title: "The Long Commute: What It Costs", container: "The Times", year: "2020" });
    expect(text([["n", ""]], [anon], "mla")).toBe("(“Long Commute”)");
    expect(text([["n", ""]], [anon], "apa")).toBe("(“Long Commute,” 2020)");
  });
});

describe("the list of works", () => {
  it("MLA", () => {
    expect(one(article, "mla")).toBe("Chen, Li Wei, and Ana Ruiz. “Hidden Costs of Remote Work.” Journal of Labor Studies, vol. 12, no. 3, 2023, pp. 45–67, https://doi.org/10.1000/jls.2023.045.");
    expect(one(book, "mla")).toBe("Okafor, Chidi. The Office at Home. Harbor Press, 2021.");
    expect(one(web, "mla")).toBe("World Health Organization. “Working from Home and Health.” WHO Newsroom, 14 Mar. 2022, https://www.who.int/remote.");
    expect(one(chapter, "mla")).toBe("Haddad, Mona. “Commuting and Its Discontents.” Cities After the Office, edited by Sam Lee and Jo Park, Verso, 2020, pp. 101–120.");
    expect(one(many, "mla")).toBe("Adams, Bea, et al. “Teams Apart.” Work, 2019.");
  });
  it("APA", () => {
    expect(one(article, "apa")).toBe("Chen, L. W., & Ruiz, A. (2023). Hidden Costs of Remote Work. Journal of Labor Studies, 12(3), 45–67. https://doi.org/10.1000/jls.2023.045");
    expect(one(book, "apa")).toBe("Okafor, C. (2021). The Office at Home. Harbor Press.");
    expect(one(web, "apa")).toBe("World Health Organization. (2022, March 14). Working from Home and Health. WHO Newsroom. https://www.who.int/remote");
    expect(one(chapter, "apa")).toBe("Haddad, M. (2020). Commuting and Its Discontents. In S. Lee & J. Park (Eds.), Cities After the Office (pp. 101–120). Verso.");
    expect(one(many, "apa")).toBe("Adams, B., Brown, C., & Cole, D. (2019). Teams Apart. Work.");
  });
  it("Chicago", () => {
    expect(one(article, "chicago")).toBe("Chen, Li Wei, and Ana Ruiz. 2023. “Hidden Costs of Remote Work.” Journal of Labor Studies 12 (3): 45–67. https://doi.org/10.1000/jls.2023.045.");
    expect(one(book, "chicago")).toBe("Okafor, Chidi. 2021. The Office at Home. Harbor Press.");
    expect(one(chapter, "chicago")).toBe("Haddad, Mona. 2020. “Commuting and Its Discontents.” In Cities After the Office, edited by Sam Lee and Jo Park, 101–120. Verso.");
  });
  it("puts the right titles in italics", () => {
    const italic = (w: Work, s: CiteStyle) => worksList([w], s)[0].runs.filter((r) => r.italic).map((r) => r.text);
    expect(italic(article, "mla")).toEqual(["Journal of Labor Studies"]);
    expect(italic(article, "apa")).toEqual(["Journal of Labor Studies", "12"]);
    expect(italic(book, "chicago")).toEqual(["The Office at Home"]);
    expect(italic(web, "apa")).toEqual(["Working from Home and Health"]);
  });
  it("sorts by author, or by title without its article, and repeats an MLA author as ---", () => {
    const b2 = make("b2", { authors: names("Okafor, Chidi"), title: "Zoned Out", container: "Space", year: "2022" });
    const anon = make("n", { title: "The Bus", container: "Metro", year: "2020" });
    const list = worksList([b2, book, anon, article], "mla");
    expect(list.map((e) => e.id)).toEqual(["n", "a", "b", "b2"]);
    expect(plain(list[3].runs)).toMatch(/^---\. “Zoned Out\.”/);
  });
  it("copes with missing details", () => {
    const bare = make("x", { title: "Notes?" });
    expect(one(bare, "mla")).toBe("“Notes?”");
    expect(one(bare, "apa")).toBe("Notes? (n.d.).");
    expect(missingDetails(bare.details)).toEqual(["author", "year", "journal or newspaper"]);
    expect(missingDetails(article.details)).toEqual([]);
  });
});

describe("names and titles", () => {
  it("reads names from a reading's short label", () => {
    expect(namesFromLabel("Chen and Ruiz")).toEqual({ authors: [{ family: "Chen", given: "" }, { family: "Ruiz", given: "" }], etAl: false });
    expect(namesFromLabel("Chen et al.")).toEqual({ authors: [{ family: "Chen", given: "" }], etAl: true });
    expect(namesFromLabel(null)).toEqual({ authors: [], etAl: false });
  });
  it("makes initials", () => {
    expect(initials("Jean-Paul")).toBe("J.-P.");
    expect(initials("Martin Luther, Jr.")).toBe("M. L., Jr.");
  });
  it("shortens titles", () => {
    expect(shortTitle("The Effects of Remote Work on New Hires")).toBe("Effects of Remote Work");
    expect(shortTitle("Walden")).toBe("Walden");
  });
});

describe("details from a reading", () => {
  const src = normalizeForMatch("Hidden Costs. By Li Wei Chen. Journal of Labor Studies, vol. 12, no. 3");
  const inSource = (s: string) => src.includes(normalizeForMatch(s));
  it("drops anything the source doesn't say", () => {
    const f = checkFound({ kind: "article", authors: [{ family: "Chen", given: "Li Wei" }, { family: "Invented", given: "Ivy" }], container: "Journal of Labor Studies", publisher: "Made Up Press", volume: "12", doi: "10.9/fake", month: "13" }, inSource)!;
    expect(f.authors).toEqual([{ family: "Chen", given: "Li Wei" }]);
    expect(f).toMatchObject({ container: "Journal of Labor Studies", publisher: null, volume: "12", doi: null, month: null });
  });
  it("falls back to the short label", () => {
    expect(detailsFrom({ title: "T", author: "Chen et al.", year: "2023" })).toMatchObject({ kind: "article", authors: [{ family: "Chen", given: "" }], etAl: true, year: "2023" });
    expect(checkFound(undefined, null)).toBeUndefined();
  });
});

describe("pasted references", () => {
  it("BibTeX", () => {
    const d = parseReference(`@article{chen2023, title={Hidden {Costs} of Remote Work}, author={Chen, Li Wei and M{\\"u}ller, Jan and others},
      journal={Labor \\& Work}, volume={12}, number={3}, pages={45--67}, year={2023}, month=mar, publisher={X} }`)!;
    expect(d).toMatchObject({ kind: "article", title: "Hidden Costs of Remote Work", container: "Labor & Work", pages: "45-67", issue: "3", month: "3", year: "2023", etAl: true });
    expect(d.authors).toEqual([{ family: "Chen", given: "Li Wei" }, { family: "Müller", given: "Jan" }]);
  });
  it("RIS", () => {
    const d = parseReference("TY  - JOUR\nAU  - Ruiz, Ana\nTI  - Hybrid Work\nJO  - Work\nPY  - 2022/05/01\nSP  - 1\nEP  - 9\nDO  - 10.1/x\nER  - ")!;
    expect(d).toMatchObject({ kind: "article", title: "Hybrid Work", container: "Work", year: "2022", month: "5", day: "1", pages: "1-9", doi: "10.1/x" });
  });
  it("isn't fooled by ordinary text", () => {
    expect(parseReference("Email me at someone@example.com, thanks")).toBeNull();
  });
});
