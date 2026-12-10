// Times synonym and opener calls on both models, five each, with the app's
// real prompts and settings. Spends a few cents. Run: npx tsx scripts/bench-fast.ts
import "dotenv/config";
import { callJson, MODELS, type Tier } from "../server/llm";
import * as P from "../server/prompts";
import { OpenerOut, SynonymOut } from "../server/schemas";

const setup = {
  assignment: "Write a 1,200-1,500 word essay on remote work. Cite three sources.",
  thesis: "Remote work shifts costs from employers to employees.",
  points: ["Office costs fall for employers", "Workers absorb hidden costs", "Training new hires gets harder"],
  requirements: [],
};
const draft = "Remote work lowers office costs for employers. Some firms have closed whole floors.";
const jobs = {
  synonym: () =>
    ({
      schema: SynonymOut,
      system: P.SYNONYM_SYSTEM,
      user: P.synonymUser({ target: "lowers", sentence: draft.split(".")[0] + ".", previousSentence: "", paragraph: draft, relation: "synonym", intensity: null }),
      maxTokens: 200,
    }) as const,
  opener: () =>
    ({
      schema: OpenerOut,
      system: P.OPENER_SYSTEM,
      user: P.openerUser({ setup, draft, beforeCursor: "", activeDirection: null, nextPoint: setup.points[1] }),
      maxTokens: 250,
    }) as const,
};
for (const tier of ["smart", "fast"] as Tier[]) {
  for (const [name, job] of Object.entries(jobs)) {
    const times: number[] = [];
    let sample = "";
    for (let i = 0; i < 5; i++) {
      const t = performance.now();
      try {
        const out = await callJson({ ...job(), tier, timeoutMs: 15000, structured: false });
        sample = JSON.stringify(out);
      } catch (e) {
        sample = String(e);
      }
      times.push(Math.round(performance.now() - t));
    }
    times.sort((a, b) => a - b);
    console.log(`${MODELS[tier].padEnd(18)} ${name.padEnd(8)} median ${times[2]} ms, worst ${times[4]} ms   ${sample}`);
  }
}
