// The one place that talks to a model provider. Swap the provider here.

import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import type { z } from "zod";
import type { AiTask } from "../shared/api";
import { apiKey, allModels, modelFor } from "./config";

/**
 * Each task has its own model, chosen on the Settings page (server/config.ts).
 * Defaults: Haiku for synonyms (a 2 s limit), Sonnet for everything that
 * needs judgment. Measured: Sonnet 5.5 answers next in ~2 s, openers in ~1 s,
 * setup and coverage in ~2 s, and reads a 240k-character source in ~9 s.
 */
export { modelFor };

/**
 * The request field that turns thinking off differs by model: Haiku 5.5 takes
 * "disabled"; Sonnet 5.5 and Opus 5.5 reject that (400) and take
 * "between_tools" at effort high or below; Fable and Mythos always think.
 */
function thinkingOff(model: string): { type: string } | undefined {
  if (/fable|mythos/.test(model)) return undefined;
  if (/haiku/.test(model)) return { type: "disabled" };
  return { type: "between_tools" };
}

let client: Anthropic | null = null;
let clientKey: string | undefined;
/** The API client for the key in use; made again when the key changes. */
export function getClient(): Anthropic {
  const key = apiKey();
  if (!client || key !== clientKey) {
    // No retries and no 10-minute default: each endpoint has its own time limit.
    client = new Anthropic({ apiKey: key ?? "", maxRetries: 0 });
    clientKey = key;
  }
  return client;
}

export class LlmError extends Error {
  constructor(
    readonly kind: "timeout" | "aborted" | "refusal" | "invalid" | "api",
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
  for (const m of new Set(Object.values(allModels()))) {
    getClient()
      .models.retrieve(m)
      .catch(() => {});
  }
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
  const model = modelFor(opts.task);
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  opts.signal?.addEventListener("abort", onAbort);
  const structured = opts.structured ?? true;
  const off = opts.think ? undefined : thinkingOff(model);
  const params = {
    model,
    max_tokens: opts.maxTokens ?? 600,
    // The SDK's types predate "between_tools"; the API accepts it.
    ...(off ? { thinking: off as unknown as Anthropic.ThinkingConfigParam } : {}),
    system: structured ? opts.system : opts.system + PLAIN_JSON_RULE,
    messages: [{ role: "user" as const, content: opts.user }],
  };
  const reqOpts = { timeout: opts.timeoutMs, signal: ctrl.signal };
  try {
    if (!structured) {
      const res = await getClient().messages.create({ ...params, output_config: { effort } }, reqOpts);
      if (res.stop_reason === "refusal") throw new LlmError("refusal");
      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
      return parseJson(opts.schema, text);
    }
    const res = await getClient().messages.parse(
      { ...params, output_config: { effort, format: zodOutputFormat(opts.schema) } },
      reqOpts,
    );
    if (res.stop_reason === "refusal") throw new LlmError("refusal");
    if (res.parsed_output == null) throw new LlmError("invalid", `stop_reason=${res.stop_reason}`);
    return res.parsed_output as z.infer<S>;
  } catch (err) {
    if (err instanceof LlmError) throw err;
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
