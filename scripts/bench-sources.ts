// Compares the two ways of reading a source, on real files with the real
// model: the one-request reading (the whole source against each thesis) and
// the two-stage reading (the whole source once, then picks for each thesis).
// For each thesis it prints both sets of points, how many quotes they share,
// and the time each took. Spends roughly $0.05-0.50 per long file.
//
// Run: npx tsx scripts/bench-sources.ts [file.txt ...]
// Files are plain text (PDF text needs "[page N]" markers to give pages).
import "dotenv/config";
import { readFileSync } from "node:fs";
import path from "node:path";
import * as H from "../server/handlers";
import { normalizeForMatch } from "../shared/sources";

const files = process.argv.slice(2).length ? process.argv.slice(2) : ["tests/fixtures/chen-2023.txt"];
const assignment = "Write a 1,200-1,500 word essay on remote work. Cite three sources.";
const theses = [
  { thesis: "Remote work shifts hidden costs from employers to employees.", points: ["Office costs fall for employers", "Workers absorb hidden costs", "Training new hires gets harder"] },
  { thesis: "Remote work benefits employees more than it costs them.", points: ["Commuting time is saved", "Flexibility improves wellbeing"] },
  { thesis: "Hybrid schedules are the best compromise for firms and staff.", points: ["Costs fall without losing mentoring", "Full remote work has limits"] },
];

const signal = new AbortController().signal;
const timed = async <T>(f: () => Promise<T>): Promise<[T | null, number]> => {
  const t = performance.now();
  try {
    return [await f(), Math.round(performance.now() - t)];
  } catch (e) {
    console.log(`  failed: ${(e as Error).message || (e as Error).name}`);
    return [null, Math.round(performance.now() - t)];
  }
};

for (const file of files) {
  const name = path.basename(file);
  const text = readFileSync(file, "utf8");
  console.log(`\n=== ${name} (${text.length.toLocaleString()} characters)`);
  const [pool, poolMs] = await timed(() => H.sourcePool({ name, text, assignment }, "live", signal));
  console.log(`stage one: ${pool?.passages.length ?? 0} passages kept in ${poolMs} ms (${JSON.stringify(pool ?? {}).length.toLocaleString()} characters)`);
  for (const setup of theses) {
    console.log(`\n--- ${setup.thesis}`);
    const full = { ...setup, assignment };
    const [one, oneMs] = await timed(() => H.source({ name, text, setup: full }, "live", signal));
    const [two, twoMs] = pool ? await timed(() => H.sourceRank({ pool, setup: full }, "live", signal)) : [null, 0];
    const show = (label: string, d: typeof one, ms: number) => {
      console.log(`${label}: ${d?.points.length ?? 0} points, ${ms} ms`);
      for (const p of d?.points ?? []) console.log(`   [${p.stance}${p.supports != null ? ` ${p.supports}` : ""}] ${p.text}`);
    };
    show("one request", one, oneMs);
    show("two stages ", two, twoMs);
    // The same evidence, even if the quote was cut a little differently.
    const a = (one?.points ?? []).map((p) => normalizeForMatch(p.quote));
    const b = (two?.points ?? []).map((p) => normalizeForMatch(p.quote));
    const shared = a.filter((x) => b.some((y) => x.includes(y.slice(0, 40)) || y.includes(x.slice(0, 40)))).length;
    console.log(`shared evidence: ${shared} of ${a.length}`);
  }
}
