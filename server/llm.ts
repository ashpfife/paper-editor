// The one place that talks to a model provider: Anthropic through its SDK, the
// others through server/wire.ts. Which one is chosen in Settings (server/config.ts).

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import type { AiTask } from "../shared/api";
import { PROVIDER_BY_ID } from "../shared/providers";
import { apiKey, allModels, baseUrl, count, meterFor, modelFor, OverLimit, provider, type Tokens } from "./config";
import { askText, HttpError, streamReply, Unsupported, type StreamEnd, type Target } from "./wire";

/**
 * Each task has its own model, chosen on the Settings page (server/config.ts).
 * Defaults: Haiku for synonyms (a 2 s limit), Sonnet 5.5 for the other quick
 * ones, Sonnet 5.6 (which always thinks) for reading and chat. Measured: Sonnet 5.5 answers next in ~2 s, openers in ~1 s,
 * setup and coverage in ~2 s, and reads a 240k-character source in ~9 s.
 */
export { modelFor };

/**
 * The request field that turns thinking off differs by model. Only Sonnet 5.5
 * takes "between_tools" (at effort high or below); Haiku and the models before
 * the 5.5 family take "disabled". Everything else always thinks (Opus 5.5 and
 * 5.6, Sonnet 5.6, Fable, Mythos) and answers 400 to either, so a model that
 * isn't known here is sent nothing, which every model accepts.
 */
export function thinkingOff(model: string): { type: string } | undefined {
  if (/sonnet-5-5/.test(model)) return { type: "between_tools" };
  if (/haiku/.test(model) || /(opus|sonnet)-(5|4-\d)$/.test(model)) return { type: "disabled" };
  return undefined;
}

/**
 * Room added to a short answer's limit when the model thinks anyway: thinking
 * counts toward max_tokens, and running out would cut the answer off.
 */
const THINKING_ROOM = 2048;

let client: Anthropic | null = null;
let clientKey: string | undefined;
/** The API client for the key in use; made again when the key changes. */
export function getClient(): Anthropic {
  const key = apiKey("anthropic");
  if (!client || key !== clientKey) {
    // No retries and no 10-minute default: each endpoint has its own time limit.
    client = new Anthropic({ apiKey: key ?? "", maxRetries: 0 });
    clientKey = key;
  }
  return client;
}

export class LlmError extends Error {
  constructor(
    readonly kind: "timeout" | "aborted" | "refusal" | "invalid" | "api" | "pdf" | "limit",
    message?: string,
  ) {
    super(message ?? kind);
  }
}

/**
 * Opens the connection to the API before the first real call, so the writer's
 * first command doesn't pay for DNS and TLS (about 0.8 s, measured). Free: no tokens.
 */
export function warmUp(): void {
  if (provider() !== "anthropic") return;
  for (const m of new Set(Object.values(allModels()))) {
    getClient()
      .models.retrieve(m)
      .catch(() => {});
  }
}

/** Roughly how many tokens a request is, for setting its cost aside before it's sent. */
function guessTokens(...parts: unknown[]): number {
  let n = 0;
  const add = (v: unknown) => {
    if (typeof v === "string") n += v.length / 3;
    else if (Array.isArray(v)) v.forEach(add);
    else if (v && typeof v === "object") {
      const b = v as { type?: string; source?: { data?: string } };
      if (b.type === "image") n += 2500;
      else if (b.type === "document") n += Math.max(5000, (b.source?.data?.length ?? 0) / 40);
      else Object.values(v).forEach(add);
    }
  };
  parts.forEach(add);
  return Math.ceil(n);
}
const tokensOf = (u: Anthropic.Usage): Tokens => ({
  input: u.input_tokens,
  cacheWrite: u.cache_creation_input_tokens ?? 0,
  cacheRead: u.cache_read_input_tokens ?? 0,
  output: u.output_tokens,
});

const NOTHING: Tokens = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
/** Turned away before the model ran, so it cost nothing. */
const turnedAway = (err: unknown) => err instanceof Anthropic.APIError && !!err.status;

/** The provider in use, for a task; null when it's Anthropic, which has its own client. */
function targetFor(task: AiTask): Target | null {
  const p = PROVIDER_BY_ID[provider()];
  return p.wire === "anthropic" ? null : { provider: p, base: baseUrl(), key: apiKey(), model: modelFor(task) };
}

const PLAIN_JSON_RULE = "\n\nReply with only the JSON object: no other text, no code fence.";

/**
 * One model call that must return JSON matching `schema`.
 * By default thinking is off and effort is low: most outputs are tiny and
 * latency-bound. Neither model takes a non-default `temperature`, so none is sent.
 *
 * `structured: false` asks for JSON in the prompt instead of using structured
 * outputs, then checks it against the same schema. Measured on Haiku 5.5 that
 * saves about 0.5 s per call (median 0.94 s vs 1.4 s), which the 2 s synonym
 * limit needs. A reply that doesn't parse counts as "invalid", so the caller's
 * one retry covers it.
 */
export async function callJson<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  /** Text, or content blocks (an image or PDF plus text). */
  user: string | Anthropic.ContentBlockParam[];
  maxTokens?: number;
  timeoutMs: number;
  signal?: AbortSignal;
  structured?: boolean;
  /** Default "low". Reading a whole source uses more. */
  effort?: "low" | "medium" | "high";
  /** Which job this is; picks the model. */
  task: AiTask;
  /** Let the model think first (adaptive). Default off: these are short answers. */
  think?: boolean;
}): Promise<z.infer<S>> {
  const effort = opts.effort ?? "low";
  const target = targetFor(opts.task);
  if (target) return askJson(target, opts);
  const model = modelFor(opts.task);
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  opts.signal?.addEventListener("abort", onAbort);
  const structured = opts.structured ?? true;
  const off = opts.think ? undefined : thinkingOff(model);
  const params = {
    model,
    max_tokens: (opts.maxTokens ?? 600) + (opts.think || off ? 0 : THINKING_ROOM),
    // The SDK's types predate "between_tools"; the API accepts it.
    ...(off ? { thinking: off as unknown as Anthropic.ThinkingConfigParam } : {}),
    system: structured ? opts.system : opts.system + PLAIN_JSON_RULE,
    messages: [{ role: "user" as const, content: opts.user }],
  };
  const reqOpts = { timeout: opts.timeoutMs, signal: ctrl.signal };
  let tab: { close(used: Tokens): void } | undefined;
  try {
    // If it's stopped, what was set aside stays spent: it may have cost that.
    tab = await meterFor()?.open(model, guessTokens(params.system, opts.user), params.max_tokens);
    if (!structured) {
      const res = await getClient().messages.create({ ...params, output_config: { effort } }, reqOpts);
      tab?.close(tokensOf(res.usage));
      count(opts.task, tokensOf(res.usage));
      if (res.stop_reason === "refusal") throw new LlmError("refusal");
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      return parseJson(opts.schema, text);
    }
    const res = await getClient().messages.parse(
      { ...params, output_config: { effort, format: zodOutputFormat(opts.schema) } },
      reqOpts,
    );
    tab?.close(tokensOf(res.usage));
    count(opts.task, tokensOf(res.usage));
    if (res.stop_reason === "refusal") throw new LlmError("refusal");
    if (res.parsed_output == null) throw new LlmError("invalid", `stop_reason=${res.stop_reason}`);
    return res.parsed_output as z.infer<S>;
  } catch (err) {
    if (turnedAway(err)) tab?.close(NOTHING);
    if (err instanceof LlmError) throw err;
    if (err instanceof OverLimit) throw new LlmError("limit");
    if (opts.signal?.aborted) throw new LlmError("aborted");
    if (err instanceof Anthropic.APIConnectionTimeoutError) throw new LlmError("timeout");
    if (err instanceof Anthropic.APIUserAbortError) throw new LlmError("aborted");
    if (err instanceof Anthropic.APIError) throw new LlmError("api", `${err.status ?? ""} ${err.name}`);
    // Zod / JSON parse failures from the helper.
    throw new LlmError("invalid", err instanceof Error ? err.name : "unknown");
  } finally {
    opts.signal?.removeEventListener("abort", onAbort);
  }
}

/** The same call to another provider: the shape goes in the prompt too, since not all of them can enforce it. */
async function askJson<S extends z.ZodType>(t: Target, opts: Parameters<typeof callJson<S>>[0]): Promise<z.infer<S>> {
  const { $schema: _, ...schema } = z.toJSONSchema(opts.schema) as Record<string, unknown>;
  const late = AbortSignal.timeout(opts.timeoutMs);
  try {
    const { text, stop, used } = await askText(t, {
      system: `${opts.system}${PLAIN_JSON_RULE}\nIts shape, as a JSON Schema:\n${JSON.stringify(schema)}`,
      messages: [{ role: "user", content: opts.user }],
      effort: opts.think ? (opts.effort ?? "low") : "off",
      maxTokens: opts.maxTokens ?? 600,
      schema: (opts.structured ?? true) ? schema : undefined,
      signal: opts.signal ? AbortSignal.any([opts.signal, late]) : late,
    });
    count(opts.task, used);
    if (stop === "refusal") throw new LlmError("refusal");
    return parseJson(opts.schema, text);
  } catch (err) {
    if (err instanceof LlmError) throw err;
    if (opts.signal?.aborted) throw new LlmError("aborted");
    if (late.aborted) throw new LlmError("timeout");
    if (err instanceof Unsupported) throw new LlmError("pdf");
    throw new LlmError("api", err instanceof HttpError ? `${t.provider.id} ${err.status}` : `${t.provider.id} unreachable`);
  }
}

// ---------------------------------------------------------------- replies with changes in them

/**
 * One streamed reply, from whichever provider is in use. It may ask for changes:
 * `calls` are those, not checked yet, and `content` goes back unchanged with
 * their results.
 */
export async function streamChat(
  a: { task: AiTask; system: string; tools: Anthropic.Tool[]; messages: Anthropic.MessageParam[]; maxTokens: number; effort: "low" | "medium"; signal: AbortSignal },
  on: { text(s: string): Promise<unknown>; tool(name: string): Promise<unknown> },
): Promise<StreamEnd> {
  const target = targetFor(a.task);
  if (target) {
    const end = await streamReply(target, { ...a, signal: AbortSignal.any([a.signal, AbortSignal.timeout(300_000)]) }, on);
    count(a.task, end.used);
    return end;
  }
  const model = modelFor(a.task);
  const tab = await meterFor()?.open(model, guessTokens(a.system, a.tools, a.messages), a.maxTokens);
  const s = getClient().messages.stream(
    { model, max_tokens: a.maxTokens, system: a.system, tools: a.tools, output_config: { effort: a.effort }, messages: a.messages },
    { signal: a.signal, timeout: 300_000 },
  );
  let asked: Tokens | null = null;
  let written = 0;
  try {
    for await (const ev of s) {
      if (ev.type === "message_start") asked = tokensOf(ev.message.usage);
      else if (ev.type === "content_block_delta") written += JSON.stringify(ev.delta).length / 3;
      if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") await on.text(ev.delta.text);
      else if (ev.type === "content_block_start" && ev.content_block.type === "tool_use") await on.tool(ev.content_block.name);
    }
  } catch (err) {
    // Stopped part way: what it had written, and room for thinking that isn't shown.
    if (!asked && turnedAway(err)) tab?.close(NOTHING);
    if (asked) {
      tab?.close({ ...asked, output: Math.min(a.maxTokens, Math.ceil(written) + 3000) });
      count(a.task, { ...asked, output: Math.ceil(written) });
    }
    throw err;
  }
  const final = await s.finalMessage();
  const { usage: u, stop_reason: why } = final;
  tab?.close(tokensOf(u));
  count(a.task, tokensOf(u));
  return {
    used: tokensOf(u),
    stop: why === "refusal" ? "refusal" : why === "max_tokens" ? "length" : why === "tool_use" ? "tools" : "done",
    content: final.content,
    calls: final.content.flatMap((b) => (b.type === "tool_use" ? [{ id: b.id, name: b.name, input: b.input }] : [])),
    note: `in=${u.input_tokens} cached=${u.cache_read_input_tokens ?? 0} wrote=${u.cache_creation_input_tokens ?? 0} out=${u.output_tokens}`,
  };
}

/** What went wrong with a reply, for the student. */
export function failure(err: unknown): string {
  const slow = "The reply took too long. Try again, or ask for less at once.";
  if (err instanceof Anthropic.APIConnectionTimeoutError || (err as Error)?.name === "TimeoutError") return slow;
  if (err instanceof Unsupported) return `${PROVIDER_BY_ID[provider()].company} can't open one of your sources, a scanned PDF. Remove it, or add photos of its pages instead.`;
  if (err instanceof OverLimit) return "That's all the AI your code word gives you this month. It starts again on the 1st, or add your own key in Settings, under AI.";
  const status = err instanceof Anthropic.APIError || err instanceof HttpError ? err.status : undefined;
  if (meterFor() && (status === 401 || status === 403 || status === 402)) return "The key your code word opens isn't working. Tell the person who gave you the word.";
  if (status === 401 || status === 403) return "Your API key wasn't accepted. Check it in Settings, under AI.";
  if (status === 402) return "Your API account is out of credit. Add some with your provider, then try again.";
  if (status === 429) return "Your API account has reached its limit for now. Wait a minute and try again.";
  if (status === 400 || status === 404 || status === 422)
    return "This model didn't take the request. Your account may not have it, or may be out of credit: check the key and models in Settings, under AI.";
  return "The model couldn't be reached. Try again.";
}

/** The outermost {...} in the reply, checked against the schema. */
function parseJson<S extends z.ZodType>(schema: S, text: string): z.infer<S> {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) throw new LlmError("invalid", "no json");
  let value: unknown;
  try {
    value = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new LlmError("invalid", "bad json");
  }
  const result = schema.safeParse(value);
  if (!result.success) throw new LlmError("invalid", "schema");
  return result.data;
}
