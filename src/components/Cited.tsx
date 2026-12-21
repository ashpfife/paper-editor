import type { CiteRun } from "../../shared/cite";

/** A citation or a works-cited entry, with its titles in italics. */
export function Cited({ runs }: { runs: CiteRun[] }) {
  return <>{runs.map((r, i) => (r.italic ? <em key={i}>{r.text}</em> : <span key={i}>{r.text}</span>))}</>;
}
