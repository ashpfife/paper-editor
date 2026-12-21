// The paper's sources as works to cite, and the quotes each one offers.

import type { Source } from "../types";
import { blankDetails, detailsFrom, inText, type CiteDetails, type CiteStyle, type Work } from "../../shared/cite";

/** A source's details: as the writer corrected them, else as the reading found them. */
export function detailsOf(s: Source): CiteDetails {
  if (s.details) return { ...blankDetails(), ...s.details };
  const read = s.digest ?? s.pool;
  if (read) return detailsFrom(read, s.pool?.details);
  return { ...blankDetails(), title: s.name.replace(/\.[a-z0-9]{1,5}$/i, "") };
}

export const worksOf = (sources: Source[]): Work[] => sources.map((s) => ({ id: s.id, details: detailsOf(s) }));

/** "Chen and Ruiz (2023)", for lists; the title when there's no author. */
export function sourceLabel(s: Source): string {
  const d = detailsOf(s);
  const name = d.authors.length ? inText([{ id: s.id, page: "" }], [{ id: s.id, details: d }], "mla").map((r) => r.text).join("").slice(1, -1) : "";
  return name ? (d.year ? `${name} (${d.year})` : name) : d.title || s.name;
}

export type SourceQuote = { quote: string; text: string; page: string; unchecked: boolean };

/** What can be quoted from a source: everything the reading kept, best points first. */
export function quotesOf(s: Source): SourceQuote[] {
  const seen = new Set<string>();
  const unchecked = !!(s.digest?.unchecked ?? s.pool?.unchecked);
  return [...(s.digest?.points ?? []), ...(s.pool?.passages ?? [])].flatMap((p) => {
    if (seen.has(p.quote)) return [];
    seen.add(p.quote);
    return [{ quote: p.quote, text: p.text, page: p.page ? String(p.page) : "", unchecked }];
  });
}

export const defaultStyle: CiteStyle = "mla";
