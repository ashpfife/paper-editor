// The five endpoints: call the model (or the mock), enforce the no-prose rules
// in code, retry once on an invalid answer, and give up silently in time.

import type { z } from "zod";
import {
  GIVE_UP_MS,
  type CoverageRequest,
  type CoverageResponse,
  type NextRequest,
  type NextResponse,
  type OpenerRequest,
  type OpenerResponse,
  type SetupRequest,
  type SetupResponse,
  type SourceRequest,
  type SourceResponse,
  type SynonymRequest,
  type SynonymResponse,
  type RephraseRequest,
  type RephraseResponse,
  type SourcePoolRequest,
  type SourcePoolResponse,
  type SourceRankRequest,
  type SourceRankResponse,
} from "../shared/api";
import { cleanOption, filterRephrase, filterSynonyms, trimDraft, validDirection, validOpener } from "../shared/rules";
import {
  MAX_PASSAGES,
  MAX_SCANNED_BYTES,
  MAX_SOURCE_CHARS,
  digestFromPool,
  digestWithoutThesis,
  processDigest,
  processPool,
} from "../shared/sources";
import { SOURCE_IMAGE_TYPES, type SourceMedia } from "../shared/api";
import { callJson, LlmError } from "./llm";
import type { AiTask } from "../shared/api";
import * as P from "./prompts";
import * as M from "./mock";
import { CoverageOut, NextOut, OpenerOut, PoolOut, RankOut, SetupOut, SourceOut, SynonymOut } from "./schemas";

export type Mode = "live" | "mock";

/** Server-side deadline: a little under the client's, so the client sees an answer or a clean failure. */
const deadline = (ms: number) => ms - 150;

class NoResult extends Error {}

/**
 * Calls the model, post-processes, and retries once when the processed result
 * is unusable. Throws NoResult when there's nothing worth sending.
 */
async function withRetry<S extends z.ZodType, T>(opts: {
  schema: S;
  system: string;
  user: Parameters<typeof callJson>[0]["user"];
  giveUpMs: number;
  maxTokens?: number;
  signal: AbortSignal;
  /** false: JSON asked for in the prompt (faster); see callJson. */
  structured?: boolean;
  effort?: "low" | "medium" | "high";
  /** Which job this is; picks the model. */
  task: AiTask;
  think?: boolean;
  process: (raw: z.infer<S>) => T | null;
}): Promise<T> {
  const end = Date.now() + deadline(opts.giveUpMs);
  for (let attempt = 0; attempt < 2; attempt++) {
    const left = end - Date.now();
    if (left < 250) break;
    try {
      const raw = await callJson({
        schema: opts.schema,
        system: opts.system,
        user: opts.user,
        maxTokens: opts.maxTokens,
        timeoutMs: left,
        signal: opts.signal,
        structured: opts.structured,
        effort: opts.effort,
        task: opts.task,
        think: opts.think,
      });
      const out = opts.process(raw);
      if (out != null) return out;
      console.log(`  attempt ${attempt + 1}: nothing usable after filtering`);
    } catch (err) {
      // Retry only an invalid answer; a timeout, abort or API error ends here.
      if (!(err instanceof LlmError) || err.kind !== "invalid") throw err;
      console.log(`  attempt ${attempt + 1}: invalid reply (${err.message})`);
    }
  }
  throw new NoResult();
}

export async function synonym(req: SynonymRequest, mode: Mode, signal: AbortSignal): Promise<SynonymResponse> {
  const process = (raw: { options: string[] }) => {
    const options = filterSynonyms(raw.options, req.target, req.paragraph);
    return options.length ? { options } : null;
  };
  if (mode === "mock") return process(M.mockSynonym(req)) ?? { options: [] };
  return withRetry({
    schema: SynonymOut,
    system: P.SYNONYM_SYSTEM,
    user: P.synonymUser(req),
    giveUpMs: GIVE_UP_MS.synonym,
    task: "synonym",
    maxTokens: 200,
    signal,
    structured: false,
    process,
  });
}

export async function rephrase(req: RephraseRequest, mode: Mode, signal: AbortSignal): Promise<RephraseResponse> {
  const process = (raw: { options: string[] }) => {
    const options = filterRephrase(raw.options, req.target);
    return options.length ? { options } : null;
  };
  if (mode === "mock") return process(M.mockRephrase(req)) ?? { options: [] };
  return withRetry({
    schema: SynonymOut,
    system: P.REPHRASE_SYSTEM,
    user: P.rephraseUser(req),
    giveUpMs: GIVE_UP_MS.rephrase,
    maxTokens: 400,
    task: "rephrase",
    // Measured: medium keeps options grammatical in the slot at about the same speed as low (~1.5 s).
    effort: "medium",
    signal,
    structured: false,
    process,
  });
}

export async function opener(req: OpenerRequest, mode: Mode, signal: AbortSignal): Promise<OpenerResponse> {
  req = { ...req, draft: trimDraft(req.draft) };
  const process = (raw: { openers: string[] }) => {
    const openers = raw.openers.map(cleanOption).filter(validOpener).slice(0, 3);
    return openers.length === 3 ? { openers } : null;
  };
  if (mode === "mock") return process(M.mockOpener(req)) ?? { openers: [] };
  return withRetry({
    schema: OpenerOut,
    system: P.OPENER_SYSTEM,
    user: P.openerUser(req),
    giveUpMs: GIVE_UP_MS.opener,
    maxTokens: 250,
    task: "opener",
    signal,
    structured: false,
    process,
  });
}

export async function next(req: NextRequest, mode: Mode, signal: AbortSignal): Promise<NextResponse> {
  req = { ...req, draft: trimDraft(req.draft) };
  const process = (raw: NextResponse) => {
    const directions = raw.directions
      .map((d) => ({ ...d, text: cleanOption(d.text) }))
      .filter((d) => validDirection(d.text))
      .slice(0, 3);
    return directions.length === 3 ? { directions } : null;
  };
  if (mode === "mock") return process(M.mockNext(req)) ?? { directions: [] };
  return withRetry({
    schema: NextOut,
    system: P.NEXT_SYSTEM,
    user: P.nextUser(req),
    giveUpMs: GIVE_UP_MS.next,
    maxTokens: 350,
    task: "next",
    signal,
    process,
  });
}

export async function coverage(req: CoverageRequest, mode: Mode, signal: AbortSignal): Promise<CoverageResponse> {
  req = { ...req, draft: trimDraft(req.draft) };
  const ids = new Set(req.requirements.map((r) => r.id));
  const n = req.skeleton.points.length;
  const idx = (i: number | null) => (i != null && i >= 0 && i < n ? i : null);
  const process = (raw: CoverageResponse): CoverageResponse => ({
    requirements: raw.requirements.filter((r) => ids.has(r.id)),
    currentPoint: idx(raw.currentPoint),
    nextPoint: idx(raw.nextPoint),
  });
  if (mode === "mock") return process(M.mockCoverage(req));
  return withRetry({
    schema: CoverageOut,
    system: P.COVERAGE_SYSTEM,
    user: P.coverageUser(req),
    giveUpMs: GIVE_UP_MS.coverage,
    maxTokens: 800,
    task: "coverage",
    signal,
    process,
  });
}

export async function setup(req: SetupRequest, mode: Mode, signal: AbortSignal): Promise<SetupResponse> {
  const process = (raw: SetupResponse): SetupResponse => ({
    requirements: raw.requirements.map(cleanOption).filter(Boolean).slice(0, 8),
    wordTarget: raw.wordTarget != null && raw.wordTarget > 0 ? Math.round(raw.wordTarget) : null,
  });
  if (mode === "mock") return process(M.mockSetup(req));
  return withRetry({
    schema: SetupOut,
    system: P.SETUP_SYSTEM,
    user: P.setupUser(req),
    giveUpMs: GIVE_UP_MS.setup,
    maxTokens: 600,
    task: "setup",
    signal,
    process,
  });
}

/**
 * Reads one whole source and returns its most useful points for this essay.
 * Every point's quote must be found in the text, or the point is dropped.
 */
/** An image or scanned PDF the model can take, or null. */
function mediaOf(m: SourceMedia | undefined): SourceMedia | null {
  if (!m || typeof m.data !== "string" || !m.data) return null;
  const okType = m.type === "application/pdf" || (SOURCE_IMAGE_TYPES as readonly string[]).includes(m.type);
  if (!okType || (m.data.length * 3) / 4 > MAX_SCANNED_BYTES) return null;
  return m;
}

export async function source(req: SourceRequest, mode: Mode, signal: AbortSignal): Promise<SourceResponse> {
  const media = mediaOf(req.media);
  const text = String(req.text ?? "").slice(0, MAX_SOURCE_CHARS);
  if (!media && !text.trim()) throw new NoResult();
  const pointCount = req.setup?.points?.length ?? 0;
  // A picture has no text to check the quotes against (see processDigest).
  const process = (raw: SourceResponse) => processDigest(raw, media ? null : text, pointCount);
  if (mode === "mock") {
    const out = process(M.mockSource({ ...req, text, media: media ?? undefined }));
    if (!out) throw new NoResult();
    return out;
  }
  return withRetry({
    schema: SourceOut,
    system: P.SOURCE_SYSTEM,
    user: media ? P.sourceMediaUser({ ...req, media }) : P.sourceUser({ ...req, text }),
    giveUpMs: GIVE_UP_MS.source,
    // Room for thinking plus the answer.
    maxTokens: 16000,
    task: "source",
    think: true,
    effort: "medium",
    signal,
    process,
  });
}

/**
 * Stage one: reads one whole source, without the thesis, and returns its pool
 * of quotable passages. Done once per source (again only if the file changes).
 */
export async function sourcePool(req: SourcePoolRequest, mode: Mode, signal: AbortSignal): Promise<SourcePoolResponse> {
  const media = mediaOf(req.media);
  const text = String(req.text ?? "").slice(0, MAX_SOURCE_CHARS);
  if (!media && !text.trim()) throw new NoResult();
  const clean = { name: String(req.name ?? ""), assignment: String(req.assignment ?? ""), text };
  const process = (raw: SourcePoolResponse) => processPool(raw, media ? null : text);
  if (mode === "mock") {
    const out = process(M.mockPool({ ...clean, media: media ?? undefined }));
    if (!out) throw new NoResult();
    return out;
  }
  return withRetry({
    schema: PoolOut,
    system: P.POOL_SYSTEM,
    user: media ? P.poolMediaUser({ ...clean, media }) : P.poolUser(clean),
    giveUpMs: GIVE_UP_MS["source-pool"],
    // Room for thinking plus up to 30 passages.
    maxTokens: 20000,
    task: "source",
    think: true,
    effort: "medium",
    signal,
    process,
  });
}

/**
 * Stage two: picks the pool's passages that serve this thesis and outline.
 * The model answers with passage numbers only, so every quote in the result
 * is one that stage one already checked against the source.
 */
export async function sourceRank(req: SourceRankRequest, mode: Mode, signal: AbortSignal): Promise<SourceRankResponse> {
  const raw = req.pool;
  if (!raw || !Array.isArray(raw.passages) || !raw.passages.length) throw new NoResult();
  const pool = { ...raw, passages: raw.passages.slice(0, MAX_PASSAGES) };
  const setup = {
    assignment: String(req.setup?.assignment ?? ""),
    thesis: String(req.setup?.thesis ?? ""),
    points: (req.setup?.points ?? []).map(String),
  };
  // Nothing to rank against: the pool's own order, and no model call.
  if (!setup.thesis.trim() && !setup.points.some((p) => p.trim())) {
    const out = digestWithoutThesis(pool);
    if (!out) throw new NoResult();
    return out;
  }
  const process = (r: { picks: Parameters<typeof digestFromPool>[1] }) => digestFromPool(pool, r.picks, setup.points.length);
  if (mode === "mock") {
    const out = process(M.mockRank({ pool, setup }));
    if (!out) throw new NoResult();
    return out;
  }
  return withRetry({
    schema: RankOut,
    system: P.RANK_SYSTEM,
    user: P.rankUser({ pool, setup }),
    giveUpMs: GIVE_UP_MS["source-rank"],
    maxTokens: 700,
    task: "source",
    signal,
    process,
  });
}

export { NoResult };
