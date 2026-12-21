// Citations: in-text citations and the list of works at the end, in MLA 9,
// APA 7 and Chicago (author-date). Pure functions over the details of each
// source, so every rule is unit-tested and nothing needs the internet.
//
// Titles are used as typed: turning a title into sentence case would lower the
// names in it, so the details form says what the style wants instead.

export type CiteStyle = "mla" | "apa" | "chicago";

export const CITE_STYLES: { id: CiteStyle; label: string; list: string }[] = [
  { id: "mla", label: "MLA 9", list: "Works Cited" },
  { id: "apa", label: "APA 7", list: "References" },
  { id: "chicago", label: "Chicago (author-date)", list: "References" },
];
export const styleOf = (s: CiteStyle) => CITE_STYLES.find((x) => x.id === s) ?? CITE_STYLES[0];

export type CiteKind = "article" | "book" | "chapter" | "web" | "report";
export const CITE_KINDS: { id: CiteKind; label: string; container: string }[] = [
  { id: "article", label: "Article (journal, magazine, news)", container: "Journal or newspaper" },
  { id: "book", label: "Book", container: "" },
  { id: "chapter", label: "Chapter in a book", container: "Book title" },
  { id: "web", label: "Web page", container: "Website" },
  { id: "report", label: "Report", container: "" },
];

/** A person, or (with no given name) an organisation or a surname on its own. */
export type CiteName = { family: string; given: string };

export type CiteDetails = {
  kind: CiteKind;
  authors: CiteName[];
  /** There are more authors than the ones listed. */
  etAl?: boolean;
  title: string;
  /** The journal, book or website it's in. */
  container: string;
  editors: CiteName[];
  publisher: string;
  year: string;
  /** "1" to "12", or "". */
  month: string;
  day: string;
  volume: string;
  issue: string;
  pages: string;
  doi: string;
  url: string;
};

/** What a reading of the source can find about it; anything not printed there is null. */
export type FoundDetails = {
  kind: CiteKind | null;
  authors: CiteName[];
  container: string | null;
  editors: CiteName[];
  publisher: string | null;
  month: string | null;
  day: string | null;
  volume: string | null;
  issue: string | null;
  pages: string | null;
  doi: string | null;
  url: string | null;
};

/** A piece of a citation; titles of whole works are in italics. */
export type CiteRun = { text: string; italic?: boolean };
/** One work in an in-text citation, with the page it's from ("" for none). */
export type CiteItem = { id: string; page: string };
/** A source as this file needs it. */
export type Work = { id: string; details: CiteDetails };
export type WorkEntry = { id: string; runs: CiteRun[] };

export const blankDetails = (): CiteDetails => ({
  kind: "article",
  authors: [],
  title: "",
  container: "",
  editors: [],
  publisher: "",
  year: "",
  month: "",
  day: "",
  volume: "",
  issue: "",
  pages: "",
  doi: "",
  url: "",
});

export const plain = (runs: CiteRun[]) => runs.map((r) => r.text).join("");

// ---------------------------------------------------------------- names

/** "Chen, Li" on each line; a line without a comma is kept whole (an organisation). */
export function parseNames(text: string): CiteName[] {
  return text
    .split("\n")
    .map((l) => l.trim().replace(/\s+/g, " "))
    .filter(Boolean)
    .map((l) => {
      const i = l.indexOf(",");
      return i < 0 ? { family: l, given: "" } : { family: l.slice(0, i).trim(), given: l.slice(i + 1).trim() };
    })
    .filter((n) => n.family);
}

export const namesText = (names: CiteName[]) => names.map((n) => (n.given ? `${n.family}, ${n.given}` : n.family)).join("\n");

/** "Chen", "Chen and Ruiz", "Chen et al.", as a reading of the source gives them. */
export function namesFromLabel(label: string | null | undefined): { authors: CiteName[]; etAl: boolean } {
  const s = (label ?? "").trim();
  if (!s) return { authors: [], etAl: false };
  const etAl = /\bet al\.?$/i.test(s);
  const authors = s
    .replace(/,?\s*et al\.?$/i, "")
    .split(/\s*,\s*(?:and|&)\s+|\s+(?:and|&)\s+|\s*,\s*/)
    .map((family) => ({ family: family.trim(), given: "" }))
    .filter((n) => n.family);
  return { authors, etAl };
}

const SUFFIX = /,?\s+(Jr\.?|Sr\.?|I{2,3}|IV)$/;

/** "Li Wei" → "L. W."; "Jean-Paul" → "J.-P."; a suffix goes last. */
export function initials(given: string): string {
  const suffix = SUFFIX.exec(given)?.[1] ?? "";
  const main = given.replace(SUFFIX, "");
  const out = main
    .split(/\s+/)
    .filter(Boolean)
    .map((w) =>
      w
        .split("-")
        .map((p) => (p.match(/\p{L}/u)?.[0].toUpperCase() ?? "") + ".")
        .filter((p) => p !== ".")
        .join("-"),
    )
    .filter(Boolean)
    .join(" ");
  return suffix ? `${out}, ${suffix}` : out;
}

const lastFirst = (n: CiteName) => (n.given ? `${n.family}, ${n.given}` : n.family);
const firstLast = (n: CiteName) => {
  const suffix = SUFFIX.exec(n.given)?.[1];
  const given = n.given.replace(SUFFIX, "");
  return [given, n.family].filter(Boolean).join(" ") + (suffix ? ` ${suffix}` : "");
};
const lastInitials = (n: CiteName) => (n.given ? `${n.family}, ${initials(n.given)}` : n.family);
const initialsLast = (n: CiteName) => (n.given ? `${initials(n.given)} ${n.family}` : n.family);

const andList = (names: string[], word = "and") =>
  names.length <= 1 ? (names[0] ?? "") : names.length === 2 ? `${names[0]} ${word} ${names[1]}` : `${names.slice(0, -1).join(", ")}, ${word} ${names.at(-1)}`;

/** The authors as the list of works has them, without the closing period. */
function listAuthors(d: CiteDetails, style: CiteStyle): string {
  const a = d.authors;
  if (!a.length) return "";
  if (style === "mla") {
    if (d.etAl || a.length > 2) return `${lastFirst(a[0])}, et al`;
    return a.length === 2 ? `${lastFirst(a[0])}, and ${firstLast(a[1])}` : lastFirst(a[0]);
  }
  if (style === "apa") {
    const names = a.map(lastInitials);
    if (d.etAl) return `${names.join(", ")}, et al`;
    if (names.length > 20) return `${names.slice(0, 19).join(", ")}, . . . ${names.at(-1)}`;
    return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")}, & ${names.at(-1)}`;
  }
  const names = a.map((n, i) => (i ? firstLast(n) : lastFirst(n)));
  if (d.etAl) return `${names.join(", ")}, et al`;
  if (names.length > 6) return `${names.slice(0, 3).join(", ")}, et al`;
  return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")}, and ${names.at(-1)}`;
}

// ---------------------------------------------------------------- small parts

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** MLA shortens every month but May, June and July. */
const MLA_MONTHS = ["Jan.", "Feb.", "Mar.", "Apr.", "May", "June", "July", "Aug.", "Sept.", "Oct.", "Nov.", "Dec."];
const monthIndex = (m: string) => {
  const n = Number(m);
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n - 1 : -1;
};

/** "12-14" with an en dash. */
const dash = (s: string) => s.trim().replace(/(\d)\s*(?:-|–|—|--)\s*(\d)/g, "$1–$2");
const isRange = (s: string) => /[–,]/.test(s);

/** The address a reader can follow: the DOI if there is one. */
export function linkOf(d: Pick<CiteDetails, "doi" | "url">): string {
  const doi = d.doi.trim().replace(/^(?:https?:\/\/)?(?:dx\.)?doi\.org\//i, "").replace(/^doi:\s*/i, "");
  if (doi) return `https://doi.org/${doi}`;
  return d.url.trim();
}

/** Ends with a period, unless it already ends a sentence. */
const stop = (s: string) => (/[.?!]["”’]?$/.test(s) ? s : `${s}.`);
/** A quoted title, with the period inside the quotes. */
const quoted = (t: string, end = ".") => `“${/[?!]$/.test(t) ? t : t.replace(/\.$/, "") + end}”`;

/** The first few words of a title, for citing a work with no author. */
export function shortTitle(title: string): string {
  const main = title.split(/:|\s[–—-]\s|\?/)[0].trim() || title.trim();
  const words = main.replace(/^(?:a|an|the)\s+/i, "").split(/\s+/);
  const cut = words.slice(0, words.length > 5 ? 4 : 5);
  while (cut.length > 1 && /^(?:a|an|the|of|and|in|on|to|for|with|from|at|by|or)$/i.test(cut.at(-1)!)) cut.pop();
  const s = cut.join(" ").replace(/[,;.]+$/, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Books, reports (and web pages, in APA) are whole works: their titles are in italics. */
const isWhole = (d: CiteDetails, style: CiteStyle) => d.kind === "book" || d.kind === "report" || (style === "apa" && d.kind === "web");

const sortKey = (d: CiteDetails) =>
  (d.authors.length ? d.authors.map((n) => `${n.family} ${n.given}`).join(" ") : d.title.replace(/^(?:a|an|the)\s+/i, ""))
    .normalize("NFD")
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .toLowerCase();

const authorKey = (d: CiteDetails) => (d.authors.length ? `${namesText(d.authors)}${d.etAl ? "+" : ""}`.toLowerCase() : "");
/** What readers see of the authors in the text: two works alike here need telling apart. */
const seenKey = (d: CiteDetails) => (d.authors.length ? `${authorFirst(d)}|${inTextAuthors(d, "apa", false)}`.toLowerCase() : "");

/** The works in the order the list has them. */
export function sortWorks(works: Work[]): Work[] {
  return [...works].sort(
    (a, b) =>
      sortKey(a.details).localeCompare(sortKey(b.details)) ||
      a.details.year.localeCompare(b.details.year) ||
      a.details.title.localeCompare(b.details.title),
  );
}

/** "a", "b"… for works by the same authors in the same year (APA and Chicago). */
function yearLetters(works: Work[]): Map<string, string> {
  const groups = new Map<string, Work[]>();
  for (const w of sortWorks(works)) {
    const who = seenKey(w.details);
    if (!who) continue;
    const k = `${who}|${w.details.year.trim()}`;
    groups.set(k, [...(groups.get(k) ?? []), w]);
  }
  const out = new Map<string, string>();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    [...g].sort((a, b) => a.details.title.localeCompare(b.details.title)).forEach((w, i) => out.set(w.id, String.fromCharCode(97 + (i % 26))));
  }
  return out;
}

const yearText = (d: CiteDetails, letter = "") => {
  const y = d.year.trim();
  return y ? y + letter : letter ? `n.d.-${letter}` : "n.d.";
};

// ---------------------------------------------------------------- in the text

function inTextAuthors(d: CiteDetails, style: CiteStyle, withInitials: boolean): string {
  const a = d.authors;
  const name = (n: CiteName, i: number) => (withInitials && i === 0 ? initialsLast(n) : n.family);
  if (!a.length) return "";
  if (d.etAl || a.length > 2) return `${name(a[0], 0)} et al.`;
  return a.map(name).join(style === "apa" ? " & " : " and ");
}

/** "12" is a page; anything else ("par. 4", "ch. 2") is used as typed. */
function locator(page: string, style: CiteStyle): { text: string; isPage: boolean } | null {
  const p = page.trim().replace(/^pp?\.?\s*(?=[\divxlc])/i, "");
  if (!p) return null;
  const isPage = /^(?:\d|[ivxlc]+$)/i.test(p);
  const t = dash(p);
  if (!isPage) return { text: t, isPage };
  return { text: style === "apa" ? `${isRange(t) ? "pp." : "p."} ${t}` : t, isPage };
}

/**
 * An in-text citation, brackets included. `works` is every work the paper
 * cites, so two that would look the same are told apart. `authorNamed`: the
 * sentence already names the author, so the citation leaves the name out.
 */
export function inText(items: CiteItem[], works: Work[], style: CiteStyle, authorNamed = false): CiteRun[] {
  const letters = style === "mla" ? new Map<string, string>() : yearLetters(works);
  const cited = items.map((it) => ({ it, w: works.find((w) => w.id === it.id) })).filter((x): x is { it: CiteItem; w: Work } => !!x.w);
  if (style === "apa") {
    // APA lists several works alphabetically, as the reference list does.
    const order = new Map(sortWorks(works).map((w, i) => [w.id, i]));
    cited.sort((a, b) => order.get(a.w.id)! - order.get(b.w.id)!);
  }
  const runs: CiteRun[] = [{ text: "(" }];
  cited.forEach(({ it, w }, i) => {
    if (i) runs.push({ text: "; " });
    const d = w.details;
    const loc = locator(it.page, style);
    const others = works.filter((o) => o.id !== w.id);
    // Another first author with the same surname: add initials.
    const sameSurname = others.some(
      (o) => o.details.authors[0] && d.authors[0] && o.details.authors[0].family.toLowerCase() === d.authors[0].family.toLowerCase() && authorFirst(o.details) !== authorFirst(d),
    );
    const who = inTextAuthors(d, style, sameSurname && !!d.authors[0]?.given);
    const title: CiteRun = isWhole(d, style)
      ? { text: shortTitle(d.title), italic: true }
      : { text: `“${shortTitle(d.title)}${style === "apa" ? "," : ""}”` };
    const drop = authorNamed && items.length === 1 && !!who;

    if (style === "mla") {
      const needsTitle = !!who && others.some((o) => seenKey(o.details) === seenKey(d));
      if (drop && !needsTitle && loc) return void runs.push({ text: loc.text });
      if (who && !drop) runs.push({ text: who });
      if (!who || needsTitle) {
        if (who && !drop) runs.push({ text: ", " });
        runs.push(title);
      } else if (drop) runs.push({ text: who });
      if (loc) runs.push({ text: `${loc.isPage ? " " : ", "}${loc.text}` });
      return;
    }
    const year = yearText(d, letters.get(w.id));
    if (!drop) {
      if (who) runs.push({ text: style === "apa" ? `${who}, ` : `${who} ` });
      else runs.push(title, { text: style === "apa" && title.italic ? ", " : " " });
    }
    runs.push({ text: loc ? `${year}, ${loc.text}` : year });
  });
  runs.push({ text: ")" });
  return merge(runs);
}

const authorFirst = (d: CiteDetails) => (d.authors[0] ? `${d.authors[0].family}|${d.authors[0].given}`.toLowerCase() : "");

/** Joins neighbours with the same style and drops empty pieces. */
function merge(runs: CiteRun[]): CiteRun[] {
  const out: CiteRun[] = [];
  for (const r of runs) {
    if (!r.text) continue;
    const last = out.at(-1);
    if (last && !!last.italic === !!r.italic) last.text += r.text;
    else out.push(r.italic ? { text: r.text, italic: true } : { text: r.text });
  }
  return out;
}

// ---------------------------------------------------------------- the list at the end

/** The list of works, sorted, one entry each. */
export function worksList(works: Work[], style: CiteStyle): WorkEntry[] {
  const letters = style === "mla" ? new Map<string, string>() : yearLetters(works);
  let previous = "";
  return sortWorks(works).map((w) => {
    const who = authorKey(w.details);
    const repeat = style === "mla" && !!who && who === previous;
    previous = who;
    return { id: w.id, runs: entry(w.details, style, { letter: letters.get(w.id), repeat }) };
  });
}

function entry(d: CiteDetails, style: CiteStyle, opts: { letter?: string; repeat?: boolean }): CiteRun[] {
  const out: CiteRun[] = [];
  const add = (text: string, italic = false) => text && out.push({ text, italic });
  const title = d.title.trim() || "Untitled";
  const who = opts.repeat ? "---" : listAuthors(d, style);
  const link = linkOf(d);
  const pages = dash(d.pages);
  const m = monthIndex(d.month);
  const day = d.day.trim();
  const year = d.year.trim();
  const container = d.container.trim();
  const publisher = d.publisher.trim();
  const editors = d.editors;
  const whole = d.kind === "book" || d.kind === "report";

  if (style === "mla") {
    if (who) add(`${stop(who)} `);
    if (whole) add(title, true), add(/[.?!]$/.test(title) ? " " : ". ");
    else add(`${quoted(title)} `);
    // Then one container: its parts are separated by commas and end in a period.
    const parts: CiteRun[][] = [];
    if (!whole && container) parts.push([{ text: container, italic: true }]);
    if (editors.length) parts.push([{ text: `edited by ${editors.length > 2 ? `${firstLast(editors[0])} et al.` : andList(editors.map(firstLast))}` }]);
    if (d.volume.trim()) parts.push([{ text: `vol. ${d.volume.trim()}` }]);
    if (d.issue.trim()) parts.push([{ text: `no. ${d.issue.trim()}` }]);
    if (publisher && publisher.toLowerCase() !== container.toLowerCase() && d.kind !== "article") parts.push([{ text: publisher }]);
    const date = [m >= 0 && day ? day : "", m >= 0 ? MLA_MONTHS[m] : "", year].filter(Boolean).join(" ");
    if (date) parts.push([{ text: date }]);
    if (pages && !whole) parts.push([{ text: `${isRange(pages) ? "pp." : "p."} ${pages}` }]);
    if (link) parts.push([{ text: link }]);
    parts.forEach((p, i) => {
      if (i) add(", ");
      out.push(...p);
    });
    if (parts.length) add(/\.$/.test(plain(out)) ? "" : ".");
    return tidy(out);
  }

  if (style === "apa") {
    const full = yearText(d, opts.letter) + (year && m >= 0 && (d.kind === "web" || (d.kind === "article" && !!day)) ? `, ${MONTHS[m]}${day ? ` ${day}` : ""}` : "");
    const italicTitle = isWhole(d, "apa");
    if (who) add(`${stop(who)} (${full}). `);
    add(title, italicTitle);
    add(/[.?!]$/.test(title) ? " " : ". ");
    if (!who) add(`(${full}). `);
    if (d.kind === "article") {
      if (container) {
        add(container, true);
        if (d.volume.trim()) add(", "), add(d.volume.trim(), true);
        if (d.issue.trim()) add(`${d.volume.trim() ? "" : ", "}(${d.issue.trim()})`);
        if (pages) add(`, ${pages}`);
        add(". ");
      }
    } else if (d.kind === "chapter") {
      if (container) {
        add("In ");
        if (editors.length) add(`${andList(editors.map(initialsLast), "&")} (${editors.length > 1 ? "Eds." : "Ed."}), `);
        add(container, true);
        add(pages ? ` (${isRange(pages) ? "pp." : "p."} ${pages}). ` : ". ");
      }
      if (publisher) add(`${stop(publisher)} `);
    } else if (d.kind === "web") {
      const site = container || publisher;
      if (site && !sameName(site, d.authors)) add(`${stop(site)} `);
    } else if (publisher && !sameName(publisher, d.authors)) add(`${stop(publisher)} `);
    add(link);
    return tidy(out);
  }

  // Chicago, author-date.
  const yr = yearText(d, opts.letter);
  if (who) add(`${stop(who)} ${stop(yr)} `);
  if (whole) add(title, true), add(/[.?!]$/.test(title) ? " " : ". ");
  else add(`${quoted(title)} `);
  if (!who) add(`${stop(yr)} `);
  if (d.kind === "article") {
    if (container) {
      add(container, true);
      if (d.volume.trim()) add(` ${d.volume.trim()}`);
      if (d.issue.trim()) add(d.volume.trim() ? ` (${d.issue.trim()})` : `, no. ${d.issue.trim()}`);
      else if (!d.volume.trim() && m >= 0) add(`, ${MONTHS[m]}${day ? ` ${day}` : ""}`);
      if (pages) add(`${d.volume.trim() ? ": " : ", "}${pages}`);
      add(". ");
    }
  } else if (d.kind === "chapter") {
    if (container) {
      add("In ");
      add(container, true);
      if (editors.length) add(`, edited by ${andList(editors.map(firstLast))}`);
      if (pages) add(`, ${pages}`);
      add(". ");
    }
    if (publisher) add(`${stop(publisher)} `);
  } else if (d.kind === "web") {
    const site = container || publisher;
    if (site) add(`${stop(site)} `);
    if (year && m >= 0) add(`${MONTHS[m]}${day ? ` ${day}` : ""}, ${year}. `);
  } else if (publisher) add(`${stop(publisher)} `);
  if (link) add(`${link}.`);
  return tidy(out);
}

const sameName = (s: string, names: CiteName[]) => names.length === 1 && !names[0].given && names[0].family.toLowerCase() === s.toLowerCase();

function tidy(runs: CiteRun[]): CiteRun[] {
  const out = merge(runs);
  const last = out.at(-1);
  if (last) last.text = last.text.trimEnd();
  return out.filter((r) => r.text);
}

/** What the style asks for that this source doesn't have yet, in plain words. */
export function missingDetails(d: CiteDetails): string[] {
  const out: string[] = [];
  if (!d.title.trim()) out.push("title");
  if (!d.authors.length) out.push("author");
  else if (d.authors.some((n) => !n.given && !/\s/.test(n.family))) out.push("first names");
  if (!d.year.trim()) out.push("year");
  if (d.kind === "article" && !d.container.trim()) out.push("journal or newspaper");
  if (d.kind === "chapter" && !d.container.trim()) out.push("book title");
  if ((d.kind === "book" || d.kind === "chapter") && !d.publisher.trim()) out.push("publisher");
  if (d.kind === "web" && !linkOf(d)) out.push("web address");
  return out;
}

// ---------------------------------------------------------------- details from a reading

/**
 * A source's details from what was read in it. `text` (letters and digits
 * only) is the source itself: a detail that isn't printed there is dropped, so
 * a citation never carries something made up.
 */
export function checkFound(raw: unknown, inSource: ((s: string) => boolean) | null): FoundDetails | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const o = raw as Record<string, unknown>;
  const str = (v: unknown, max = 200): string | null => {
    if (typeof v !== "string") return null;
    const s = v.replace(/\s+/g, " ").trim();
    return s && s.length <= max && (!inSource || inSource(s)) ? s : null;
  };
  const names = (v: unknown): CiteName[] =>
    (Array.isArray(v) ? v : []).slice(0, 30).flatMap((n) => {
      const family = str((n as CiteName)?.family, 120);
      if (!family) return [];
      return [{ family, given: str((n as CiteName)?.given, 80) ?? "" }];
    });
  const num = (v: unknown, max: number) => {
    const n = Number(v);
    return v != null && v !== "" && Number.isInteger(n) && n >= 1 && n <= max ? String(n) : null;
  };
  return {
    kind: CITE_KINDS.some((k) => k.id === o.kind) ? (o.kind as CiteKind) : null,
    authors: names(o.authors),
    container: str(o.container),
    editors: names(o.editors),
    publisher: str(o.publisher),
    month: num(o.month, 12),
    day: num(o.day, 31),
    volume: str(o.volume, 20),
    issue: str(o.issue, 20),
    pages: str(o.pages, 30),
    doi: str(o.doi, 120),
    url: str(o.url, 400),
  };
}

/** Details to start from: what the reading found, over its title, authors and year. */
export function detailsFrom(d: { title: string; author: string | null; year: string | null }, found?: FoundDetails | null): CiteDetails {
  const label = namesFromLabel(d.author);
  const full = found?.authors.length ? found.authors : null;
  const kind: CiteKind = found?.kind ?? (found?.url && !found.container && !found.volume ? "web" : "article");
  return {
    ...blankDetails(),
    kind,
    authors: full ?? label.authors,
    etAl: full ? undefined : label.etAl || undefined,
    title: d.title,
    year: d.year ?? "",
    container: found?.container ?? "",
    editors: found?.editors ?? [],
    publisher: found?.publisher ?? "",
    month: found?.month ?? "",
    day: found?.day ?? "",
    volume: found?.volume ?? "",
    issue: found?.issue ?? "",
    pages: found?.pages ?? "",
    doi: found?.doi ?? "",
    url: found?.url ?? "",
  };
}

// ---------------------------------------------------------------- BibTeX and RIS

/** Reads one reference as Zotero, Google Scholar and journals export it; null if it isn't one. */
export function parseReference(text: string): CiteDetails | null {
  return parseRis(text) ?? parseBibtex(text);
}

function parseRis(text: string): CiteDetails | null {
  if (!/^\s*TY\s{2}-/m.test(text)) return null;
  const all = new Map<string, string[]>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Z][A-Z0-9])\s{2}-\s?(.*)$/.exec(line);
    if (!m) continue;
    if (m[1] === "ER") break;
    if (m[2].trim()) all.set(m[1], [...(all.get(m[1]) ?? []), m[2].trim()]);
  }
  const get = (...keys: string[]) => keys.map((k) => all.get(k)?.[0]).find(Boolean) ?? "";
  const type = get("TY");
  const kind: CiteKind = type === "BOOK" ? "book" : type === "CHAP" ? "chapter" : type === "RPRT" ? "report" : type === "ELEC" || type === "WEB" ? "web" : "article";
  const [year, month, day] = get("PY", "Y1", "DA").split(/[/-]/);
  const [, dm, dd] = get("DA").split(/[/-]/);
  const sp = get("SP");
  const ep = get("EP");
  return {
    ...blankDetails(),
    kind,
    authors: parseNames([...(all.get("AU") ?? []), ...(all.get("A1") ?? [])].join("\n")),
    title: get("TI", "T1"),
    container: kind === "book" || kind === "report" ? "" : get("T2", "JO", "JF", "BT"),
    editors: parseNames((all.get("ED") ?? all.get("A2") ?? []).join("\n")),
    publisher: get("PB"),
    year: /\d{4}/.exec(year ?? "")?.[0] ?? "",
    month: String(Number(month || dm) || ""),
    day: String(Number(day || dd) || ""),
    volume: get("VL"),
    issue: get("IS"),
    pages: ep && ep !== sp ? `${sp}-${ep}` : sp,
    doi: get("DO"),
    url: get("UR"),
  };
}

function parseBibtex(text: string): CiteDetails | null {
  const head = /@(\w+)\s*\{\s*[^,\s]*\s*,/.exec(text);
  if (!head) return null;
  const fields = new Map<string, string>();
  let i = head.index + head[0].length;
  // key = {value} | "value" | bare, with braces nested inside.
  while (i < text.length) {
    const m = /^[\s,]*([\w-]+)\s*=\s*/.exec(text.slice(i));
    if (!m) break;
    i += m[0].length;
    let value = "";
    const open = text[i];
    if (open === "{" || open === '"') {
      let depth = 0;
      const start = i + 1;
      for (i = start; i < text.length; i++) {
        if (text[i] === "\\") i++;
        else if (text[i] === "{") depth++;
        else if (text[i] === "}" && (depth > 0 || open === "{")) {
          if (depth === 0) break;
          depth--;
        } else if (text[i] === '"' && open === '"' && depth === 0) break;
      }
      value = text.slice(start, i);
      i++;
    } else {
      const bare = /^[^,}\s]+/.exec(text.slice(i))?.[0] ?? "";
      value = bare;
      i += bare.length || 1;
    }
    fields.set(m[1].toLowerCase(), untex(value));
  }
  if (!fields.size) return null;
  const get = (k: string) => fields.get(k) ?? "";
  const people = (s: string): CiteName[] =>
    s
      .split(/\s+and\s+/)
      .map((n) => n.trim())
      .filter((n) => n && n.toLowerCase() !== "others")
      .map((n) => {
        if (n.includes(",")) return parseNames(n)[0];
        const w = n.split(/\s+/);
        return w.length > 1 && w.length < 5 ? { family: w.at(-1)!, given: w.slice(0, -1).join(" ") } : { family: n, given: "" };
      });
  const type = head[1].toLowerCase();
  const kind: CiteKind =
    type === "book" ? "book" : type === "incollection" || type === "inbook" ? "chapter" : type === "techreport" || type === "report" ? "report" : type === "online" || type === "misc" ? "web" : "article";
  const mon = get("month").toLowerCase().slice(0, 3);
  const mi = MONTHS.findIndex((x) => x.toLowerCase().startsWith(mon) && mon.length === 3);
  return {
    ...blankDetails(),
    kind,
    authors: people(get("author")),
    etAl: /\band\s+others\b/i.test(get("author")) || undefined,
    title: get("title"),
    container: get("journal") || get("booktitle") || get("journaltitle"),
    editors: people(get("editor")),
    publisher: get("publisher") || get("institution"),
    year: /\d{4}/.exec(get("year") || get("date"))?.[0] ?? "",
    month: mi >= 0 ? String(mi + 1) : String(Number(get("month")) || ""),
    volume: get("volume"),
    issue: get("number"),
    pages: get("pages").replace(/-{2,}/g, "-"),
    doi: get("doi"),
    url: get("url"),
  };
}

const ACCENTS: Record<string, string> = { "'": "\u0301", "`": "\u0300", "^": "\u0302", '"': "\u0308", "~": "\u0303", c: "\u0327", v: "\u030c" };
/** Plain text from TeX: accents, escaped signs, and the braces that keep capitals. */
const untex = (s: string) =>
  s
    .replace(/\\(['`^"~])\s*\{?\\?(\p{L})\}?/gu, (_, a: string, l: string) => (l + ACCENTS[a]).normalize("NFC"))
    .replace(/\\([cv])\s*\{(\p{L})\}/gu, (_, a: string, l: string) => (l + ACCENTS[a]).normalize("NFC"))
    .replace(/\\([&%$#_{}])/g, "$1")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();
