// Requests to the providers other than Anthropic, over plain HTTP. There are two
// ways of writing them: OpenAI's Responses (OpenAI, xAI) and Chat Completions
// (Google, Mistral, DeepSeek, OpenRouter, and most servers you run yourself).
// The rest of the server speaks Anthropic's message blocks; this turns them into
// what each provider takes, and the answers back.

import type Anthropic from "@anthropic-ai/sdk";
import { thinking, type Effort, type Provider } from "../shared/providers";
import { cleanUsed, type Tokens } from "../shared/usage";

export type Target = { provider: Provider; base: string; key?: string; model: string };

/** The provider answered, but not with a reply. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}
/** This provider can't take a kind of file. */
export class Unsupported extends Error {}

export type Call = { id: string; name: string; input: unknown; bad?: boolean };
export type StreamEnd = {
  used: Tokens;
  stop: "done" | "tools" | "length" | "refusal";
  /** The reply as it came, to send back unchanged with the results of its calls. */
  content: unknown[];
  calls: Call[];
  /** Tokens used, for the log. */
  note: string;
};

type Json = Record<string, any>;
type Msg = Anthropic.MessageParam;
type Block = Anthropic.ContentBlockParam;

/** Room for thinking, which counts toward the limit, on top of the answer itself. */
const THINKING_ROOM = 4096;

const dataUrl = (s: { media_type: string; data: string }) => `data:${s.media_type};base64,${s.data}`;
/** A reply kept from earlier in this turn. Only the provider that wrote it can read it. */
const NATIVE = "native";
const nativeOf = (m: Msg, provider: string): Json | null => {
  const b = Array.isArray(m.content) ? (m.content[0] as unknown as Json) : null;
  return b?.type === NATIVE && b.provider === provider ? b : null;
};
const resultText = (b: Anthropic.ToolResultBlockParam) => (typeof b.content === "string" ? b.content : JSON.stringify(b.content ?? ""));
const textOf = (m: Msg) => (typeof m.content === "string" ? m.content : m.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("\n\n"));

function parts(content: Block[], t: Target): Json[] {
  const responses = t.provider.wire === "responses";
  return content.flatMap((b): Json[] => {
    if (b.type === "text") return [{ type: responses ? "input_text" : "text", text: b.text }];
    if (b.type === "image" && b.source.type === "base64")
      return [responses ? { type: "input_image", image_url: dataUrl(b.source) } : { type: "image_url", image_url: { url: dataUrl(b.source) } }];
    if (b.type === "document" && b.source.type === "base64") {
      if (!t.provider.pdf) throw new Unsupported("pdf");
      const file = { filename: "source.pdf", file_data: dataUrl(b.source) };
      return [responses ? { type: "input_file", ...file } : { type: "file", file }];
    }
    return [];
  });
}

/** The conversation, as this provider takes it. */
export function toWire(messages: Msg[], t: Target): Json[] {
  const responses = t.provider.wire === "responses";
  return messages.flatMap((m): Json[] => {
    if (m.role === "assistant") {
      const kept = nativeOf(m, t.provider.id);
      if (kept) return responses ? kept.items : [kept.message];
      return [{ role: "assistant", content: textOf(m) }];
    }
    if (typeof m.content === "string") return [{ role: "user", content: m.content }];
    const results = m.content.flatMap((b) => (b.type === "tool_result" ? [b] : []));
    if (results.length)
      return results.map((r) =>
        responses ? { type: "function_call_output", call_id: r.tool_use_id, output: resultText(r) } : { role: "tool", tool_call_id: r.tool_use_id, content: resultText(r) },
      );
    // Plain text goes as plain text: some servers take nothing else.
    if (m.content.every((b) => b.type === "text")) return [{ role: "user", content: textOf(m) }];
    return [{ role: "user", content: parts(m.content, t) }];
  });
}

const toolsFor = (tools: Anthropic.Tool[], t: Target) =>
  tools.map((x) => {
    const fn = { name: x.name, description: x.description, parameters: x.input_schema };
    return t.provider.wire === "responses" ? { type: "function", ...fn, strict: false } : { type: "function", function: fn };
  });

type Ask = {
  system: string;
  messages: Msg[];
  effort: Effort;
  maxTokens: number;
  signal: AbortSignal;
  /** The answer must be JSON of this shape. */
  schema?: Json;
  tools?: Anthropic.Tool[];
  stream?: boolean;
};

/** Models that refused the optional fields: they're left out from then on. */
const plainOnly = new Set<string>();
export const forgetRefusals = () => plainOnly.clear();

export function bodyFor(t: Target, a: Ask, plain = false): Json {
  const responses = t.provider.wire === "responses";
  const think = plain ? { fields: {}, off: false } : thinking(t.provider.id, t.model, a.effort);
  const max = a.maxTokens + (think.off ? 0 : THINKING_ROOM);
  const tools = a.tools?.length ? { tools: toolsFor(a.tools, t) } : {};
  if (responses)
    return {
      model: t.model,
      instructions: a.system,
      input: toWire(a.messages, t),
      max_output_tokens: max,
      // Nothing is kept on their side; what the model thought comes back sealed, to be sent again within this reply.
      store: false,
      include: ["reasoning.encrypted_content"],
      ...think.fields,
      ...tools,
      ...(a.schema && !plain ? { text: { format: { type: "json_schema", name: "answer", schema: a.schema, strict: false } } } : {}),
      ...(a.stream ? { stream: true } : {}),
    };
  const format = !a.schema || plain ? {} : t.provider.id === "deepseek" ? { response_format: { type: "json_object" } } : { response_format: { type: "json_schema", json_schema: { name: "answer", schema: a.schema, strict: false } } };
  return {
    model: t.model,
    messages: [{ role: "system", content: a.system }, ...toWire(a.messages, t)],
    max_tokens: max,
    ...think.fields,
    ...tools,
    ...format,
    // Without asking, most leave the token counts out of a stream. Mistral always sends them.
    ...(a.stream ? { stream: true, ...(plain || t.provider.id === "mistral" ? {} : { stream_options: { include_usage: true } }) } : {}),
  };
}

async function errorOf(res: Response): Promise<HttpError> {
  const raw = await res.text().catch(() => "");
  let message = raw;
  try {
    const j = JSON.parse(raw);
    const e = (Array.isArray(j) ? j[0] : j) as Json;
    message = String(e.error?.message ?? e.message ?? (typeof e.error === "string" ? e.error : raw));
  } catch {
    /* not JSON: as it is */
  }
  // Google answers 400, not 401, to a key that's wrong.
  const status = res.status === 400 && /api.?key/i.test(message) ? 401 : res.status;
  return new HttpError(status, message.replace(/\s+/g, " ").slice(0, 300));
}

export const headers = (t: Pick<Target, "key">): Record<string, string> => ({ "content-type": "application/json", ...(t.key ? { authorization: `Bearer ${t.key}` } : {}) });

async function post(t: Target, a: Ask): Promise<Response> {
  const url = `${t.base}/${t.provider.wire === "responses" ? "responses" : "chat/completions"}`;
  const id = `${t.base} ${t.model}`;
  const go = (plain: boolean) => fetch(url, { method: "POST", headers: headers(t), body: JSON.stringify(bodyFor(t, a, plain)), signal: a.signal, redirect: "error" });
  let res = await go(plainOnly.has(id));
  if (res.ok) return res;
  const err = await errorOf(res);
  // A model that doesn't know the optional fields says 400 or 422: ask once more without them.
  if ((err.status === 400 || err.status === 422) && !plainOnly.has(id)) {
    res = await go(true);
    if (res.ok) {
      plainOnly.add(id);
      return res;
    }
  }
  throw err;
}

// ---------------------------------------------------------------- one answer

export async function askText(t: Target, a: Ask): Promise<{ text: string; stop: "done" | "length" | "refusal"; used: Tokens }> {
  const j = (await (await post(t, a)).json()) as Json;
  if (t.provider.wire === "responses") {
    const end = endOfResponse(j, t);
    return { text: end.text, stop: end.stop === "tools" ? "done" : end.stop, used: end.used };
  }
  const c = j.choices?.[0];
  if (!c) throw new HttpError(502, String(j.error?.message ?? "no answer"));
  return { used: usedOf(j.usage), text: contentText(c.message?.content), stop: c.message?.refusal || c.finish_reason === "content_filter" ? "refusal" : c.finish_reason === "length" ? "length" : "done" };
}

/** Tokens as each of them counts: the part read from their cache is inside the total sent, and Google leaves thinking out of what was written. */
export function usedOf(u: Json | undefined): Tokens {
  const sent = u?.input_tokens ?? u?.prompt_tokens ?? 0;
  const again = u?.input_tokens_details?.cached_tokens ?? u?.prompt_tokens_details?.cached_tokens ?? u?.prompt_cache_hit_tokens ?? 0;
  const written = Math.max(u?.output_tokens ?? u?.completion_tokens ?? 0, (u?.total_tokens ?? 0) - sent);
  const { calls: _, ...t } = cleanUsed({ input: sent - again, cacheRead: again, output: written });
  return t;
}

/** A message's words: a string, or a list where thinking and text are apart (Mistral). */
const contentText = (c: unknown): string => (typeof c === "string" ? c : Array.isArray(c) ? c.map((p: Json) => (p.type === "text" && typeof p.text === "string" ? p.text : "")).join("") : "");

function parseCall(id: string, name: string, args: string): Call {
  try {
    return { id, name, input: JSON.parse(args || "{}") };
  } catch {
    return { id, name, input: null, bad: true };
  }
}

function endOfResponse(r: Json, t: Target): StreamEnd & { text: string } {
  const items: Json[] = r.output ?? [];
  const calls = items.filter((i) => i.type === "function_call").map((i) => parseCall(i.call_id, i.name, i.arguments));
  const said: Json[] = items.flatMap((i) => (i.type === "message" && Array.isArray(i.content) ? i.content : []));
  const cut = r.status === "incomplete";
  const stop = said.some((p) => p.type === "refusal") || r.incomplete_details?.reason === "content_filter" ? "refusal" : cut ? "length" : calls.length ? "tools" : "done";
  const u = r.usage ?? {};
  return {
    used: usedOf(r.usage),
    stop,
    calls,
    content: [{ type: NATIVE, provider: t.provider.id, items }],
    text: said.map((p) => (p.type === "output_text" ? p.text : "")).join(""),
    note: `in=${u.input_tokens ?? "?"} cached=${u.input_tokens_details?.cached_tokens ?? 0} out=${u.output_tokens ?? "?"}`,
  };
}

// ---------------------------------------------------------------- a reply as it's written

/** The JSON events of a stream (server-sent events). */
export async function* events(body: ReadableStream<Uint8Array>): AsyncGenerator<Json> {
  const dec = new TextDecoder();
  let rest = "";
  let data: string[] = [];
  const reader = body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    rest += dec.decode(value, { stream: !done });
    const lines = rest.split(/\r\n|\n|\r(?!$)/);
    rest = done ? "" : lines.pop()!;
    if (done) lines.push("");
    for (const line of lines) {
      if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
      else if (!line && data.length) {
        const text = data.join("\n");
        data = [];
        if (text !== "[DONE]") yield JSON.parse(text) as Json;
      }
    }
    if (done) return;
  }
}

/** Adds one piece of a streamed value to what has come: words join up, anything else is replaced. */
function join(into: Json, piece: Json, joined: string[]) {
  for (const [k, v] of Object.entries(piece)) {
    if (v == null) continue;
    if (joined.includes(k) && typeof v === "string") into[k] = (into[k] ?? "") + v;
    else if (typeof v === "object" && !Array.isArray(v)) join((into[k] ??= {}), v as Json, joined);
    else into[k] = v;
  }
}

export async function streamReply(t: Target, a: Omit<Ask, "stream">, on: { text(s: string): void | Promise<unknown>; tool(name: string): void | Promise<unknown> }): Promise<StreamEnd> {
  const res = await post(t, { ...a, stream: true });
  if (!res.body) throw new HttpError(502, "no answer");
  return t.provider.wire === "responses" ? readResponses(res.body, t, on) : readChat(res.body, t, on);
}

type On = Parameters<typeof streamReply>[2];

async function readResponses(body: ReadableStream<Uint8Array>, t: Target, on: On): Promise<StreamEnd> {
  const finished: Json[] = [];
  for await (const e of events(body)) {
    if (e.type === "response.output_text.delta") await on.text(e.delta);
    else if (e.type === "response.output_item.added" && e.item?.type === "function_call") await on.tool(e.item.name);
    else if (e.type === "response.output_item.done") finished.push(e.item);
    else if (e.type === "response.completed" || e.type === "response.incomplete") return endOfResponse({ ...e.response, output: e.response.output?.length ? e.response.output : finished }, t);
    else if (e.type === "response.failed" || e.type === "error") throw new HttpError(502, String(e.response?.error?.message ?? e.message ?? e.error?.message ?? "failed"));
  }
  throw new HttpError(502, "the reply broke off");
}

async function readChat(body: ReadableStream<Uint8Array>, t: Target, on: On): Promise<StreamEnd> {
  const message: Json = { role: "assistant" };
  const calls: Json[] = [];
  const list: Json[] = [];
  let text = "";
  let finish = "";
  let usage: Json = {};
  const say = async (s: string) => {
    if (!s) return;
    text += s;
    await on.text(s);
  };
  for await (const e of events(body)) {
    if (e.error) throw new HttpError(502, String(e.error.message ?? "failed"));
    if (e.usage) usage = e.usage;
    const c = e.choices?.[0];
    if (!c) continue;
    if (c.finish_reason) finish = c.finish_reason;
    const { content, tool_calls, reasoning_details, role: _, ...rest } = (c.delta ?? {}) as Json;
    if (typeof content === "string") {
      if (list.length && content) {
        const last = list[list.length - 1];
        if (last.type === "text") last.text += content;
        else list.push({ type: "text", text: content });
      }
      await say(content);
    } else if (Array.isArray(content)) {
      for (const p of content as Json[]) {
        const last = list[list.length - 1];
        if (p.type === "thinking" && last?.type === "thinking") last.thinking = [...last.thinking, ...(p.thinking ?? [])];
        else if (p.type === "text" && last?.type === "text") last.text += p.text ?? "";
        else list.push(structuredClone(p));
        if (p.type === "text") await say(p.text ?? "");
      }
    }
    // What it thought goes back with the results of its calls, the way it came.
    join(message, rest, ["reasoning", "reasoning_content"]);
    for (const d of (reasoning_details ?? []) as Json[]) {
      const all: Json[] = (message.reasoning_details ??= []);
      const last = all[all.length - 1];
      if (last && last.type === d.type && last.index === d.index) join(last, d, ["text", "summary"]);
      else all.push({ ...d });
    }
    for (const d of (tool_calls ?? []) as Json[]) {
      // By its number; a server that sends none sends each call whole, or goes on with the last.
      let call = d.index === undefined ? (d.id ? undefined : calls[calls.length - 1]) : calls.find((x) => x.index === d.index);
      if (!call) calls.push((call = { index: d.index, type: "function", function: { name: "", arguments: "" } }));
      const named = !!call.function.name;
      const { function: fn, ...other } = d;
      join(call, other, []);
      if (fn?.name && !named) call.function.name = fn.name;
      if (fn?.arguments) call.function.arguments += typeof fn.arguments === "string" ? fn.arguments : JSON.stringify(fn.arguments);
      if (!named && call.function.name) await on.tool(call.function.name);
    }
  }
  if (!finish) throw new HttpError(502, "the reply broke off");
  const whole: Json[] = calls.map(({ index: _, ...c }, i) => ({ ...c, id: c.id || `call_${i}` }));
  message.content = list.some((p) => p.type !== "text") ? list : text || (whole.length ? null : "");
  if (whole.length) message.tool_calls = whole;
  return {
    used: usedOf(usage),
    stop: message.refusal || finish === "content_filter" ? "refusal" : finish === "length" ? "length" : whole.length ? "tools" : "done",
    calls: whole.map((c) => parseCall(c.id, c.function.name, c.function.arguments)),
    content: [{ type: NATIVE, provider: t.provider.id, message }],
    note: `in=${usage.prompt_tokens ?? "?"} out=${usage.completion_tokens ?? "?"}`,
  };
}

// ---------------------------------------------------------------- the key

/** Asks for the provider's list of models: free, and it proves the key. Null: it gives no list. */
export async function listModels(t: Omit<Target, "model">, signal: AbortSignal): Promise<string[] | null> {
  const get = async (path: string) => {
    const res = await fetch(`${t.base}/${path}`, { headers: headers(t), signal, redirect: "error" });
    if (!res.ok) throw await errorOf(res);
    return (await res.json()) as Json;
  };
  // OpenRouter shows its models to anyone, so the key is checked by itself.
  if (t.provider.id === "openrouter") await get("key");
  const j = await get("models");
  return Array.isArray(j.data) ? j.data.map((m: Json) => String(m.id).replace(/^models\//, "")) : null;
}
