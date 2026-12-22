// The other providers, against a stand-in that answers the way their documentation says.

import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { PROVIDER_BY_ID, type ProviderId } from "../shared/providers";
import { askText, forgetRefusals, HttpError, listModels, streamReply, Unsupported, type Target } from "./wire";

type Seen = { url: string; auth?: string; body: any };
let seen: Seen[] = [];
let answer: (s: Seen) => { status?: number; json?: unknown; sse?: unknown[]; chop?: number };
let server: Server;
let base = "";

beforeAll(async () => {
  server = createServer((req: IncomingMessage, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", async () => {
      const s = { url: req.url!, auth: req.headers.authorization, body: raw ? JSON.parse(raw) : null };
      seen.push(s);
      const a = answer(s);
      if (!a.sse) return res.writeHead(a.status ?? 200, { "content-type": "application/json" }).end(JSON.stringify(a.json));
      res.writeHead(200, { "content-type": "text/event-stream" });
      const all = Buffer.from(a.sse.map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join(""));
      // In small pieces, so events and letters are split across them.
      for (let i = 0; i < all.length; i += 7) {
        res.write(all.subarray(i, i + 7));
        if (i % 70 === 0) await new Promise((r) => setTimeout(r, 0));
      }
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});
afterAll(() => void server.close());
beforeEach(() => {
  seen = [];
  forgetRefusals();
});

const target = (id: ProviderId, model: string): Target => ({ provider: PROVIDER_BY_ID[id], base, key: "test-key", model });
const signal = () => AbortSignal.timeout(5000);
const tools = [{ name: "page_look", description: "Look", input_schema: { type: "object" as const, properties: {} } }];
const chunk = (delta: unknown, finish: string | null = null) => ({ choices: [{ index: 0, delta, finish_reason: finish }] });
async function run(t: Target, messages: Parameters<typeof streamReply>[1]["messages"]) {
  let text = "";
  const started: string[] = [];
  const end = await streamReply(t, { system: "sys", messages, tools, effort: "medium", maxTokens: 1000, signal: signal() }, { text: (s) => void (text += s), tool: (n) => void started.push(n) });
  return { text, started, end };
}

it("Chat Completions: a streamed reply with a change, sent back as it came", async () => {
  answer = () => ({
    sse: [
      chunk({ role: "assistant", content: "" }),
      chunk({ content: "Sure — " }),
      chunk({ content: "é done." }),
      chunk({ tool_calls: [{ index: 0, id: "c1", type: "function", function: { name: "page_look", arguments: '{"font":' }, extra_content: { google: { thought_signature: "SIG" } } }] }),
      chunk({ tool_calls: [{ index: 0, function: { arguments: '"times"}' } }] }),
      chunk({}, "tool_calls"),
      { choices: [], usage: { prompt_tokens: 5, completion_tokens: 6 } },
      "[DONE]",
    ],
  });
  const t = target("gemini", "gemini-3.8-flash");
  const { text, started, end } = await run(t, [{ role: "user", content: "hi" }]);
  expect(text).toBe("Sure — é done.");
  expect(started).toEqual(["page_look"]);
  expect(end).toMatchObject({ stop: "tools", calls: [{ id: "c1", name: "page_look", input: { font: "times" } }] });
  expect(seen[0]).toMatchObject({ url: "/v1/chat/completions", auth: "Bearer test-key", body: { reasoning_effort: "medium", stream: true, messages: [{ role: "system" }, { role: "user", content: "hi" }] } });

  await run(t, [
    { role: "user", content: "hi" },
    { role: "assistant", content: end.content as never },
    { role: "user", content: [{ type: "tool_result", tool_use_id: "c1", content: "Done." }] },
  ]);
  const [, , reply, result] = seen[1].body.messages;
  expect(reply.tool_calls[0]).toMatchObject({ id: "c1", function: { name: "page_look", arguments: '{"font":"times"}' }, extra_content: { google: { thought_signature: "SIG" } } });
  expect(result).toEqual({ role: "tool", tool_call_id: "c1", content: "Done." });
});

it("Chat Completions: keeps what the model thought, in every form it comes", async () => {
  const last = chunk({ tool_calls: [{ index: 0, id: "c", function: { name: "page_look", arguments: "{}" } }] }, "tool_calls");
  answer = () => ({ sse: [chunk({ reasoning_content: "I " }), chunk({ reasoning_content: "think" }), chunk({ reasoning_details: [{ type: "reasoning.text", index: 0, text: "a" }] }), chunk({ reasoning_details: [{ type: "reasoning.text", index: 0, text: "b", signature: "S" }] }), last] });
  const a = (await run(target("deepseek", "deepseek-flash"), [{ role: "user", content: "x" }])).end.content[0] as any;
  expect(a.message).toMatchObject({ reasoning_content: "I think", reasoning_details: [{ text: "ab", signature: "S" }], content: null });
  // Mistral's thinking comes as parts of the message.
  answer = () => ({ sse: [chunk({ content: [{ type: "thinking", thinking: [{ type: "text", text: "hm" }] }] }), chunk({ content: [{ type: "text", text: "He" }] }), chunk({ content: "llo" }), last] });
  const b = await run(target("mistral", "mistral-large-latest"), [{ role: "user", content: "x" }]);
  expect(b.text).toBe("Hello");
  expect((b.end.content[0] as any).message.content).toEqual([{ type: "thinking", thinking: [{ type: "text", text: "hm" }] }, { type: "text", text: "Hello" }]);
});

it("Responses: streams, asks for a change, and sends every item back", async () => {
  const items = [
    { type: "reasoning", id: "r", encrypted_content: "XYZ" },
    { type: "message", role: "assistant", content: [{ type: "output_text", text: "Hello" }] },
    { type: "function_call", call_id: "c9", name: "page_look", arguments: '{"font":"sans"}' },
  ];
  answer = () => ({
    sse: [
      { type: "response.output_text.delta", delta: "Hello" },
      { type: "response.output_item.added", item: { type: "function_call", name: "page_look" } },
      ...items.map((item) => ({ type: "response.output_item.done", item })),
      { type: "response.completed", response: { status: "completed", output: [], usage: { input_tokens: 1, output_tokens: 2 } } },
    ],
  });
  const t = target("openai", "gpt-6.2-sol");
  const { text, started, end } = await run(t, [{ role: "user", content: "hi" }]);
  expect([text, started, end.stop, end.calls]).toEqual(["Hello", ["page_look"], "tools", [{ id: "c9", name: "page_look", input: { font: "sans" } }]]);
  expect(seen[0]).toMatchObject({ url: "/v1/responses", body: { store: false, instructions: "sys", reasoning: { effort: "medium" }, tools: [{ type: "function", name: "page_look", strict: false }] } });
  await run(t, [{ role: "user", content: "hi" }, { role: "assistant", content: end.content as never }, { role: "user", content: [{ type: "tool_result", tool_use_id: "c9", content: "Done." }] }]);
  expect(seen[1].body.input).toEqual([{ role: "user", content: "hi" }, ...items, { type: "function_call_output", call_id: "c9", output: "Done." }]);
});

it("a reply that breaks off or runs out of room is not taken as finished", async () => {
  answer = () => ({ sse: [chunk({ content: "Half" })] });
  await expect(run(target("mistral", "mistral-small-latest"), [{ role: "user", content: "x" }])).rejects.toThrow(HttpError);
  answer = () => ({ sse: [chunk({ tool_calls: [{ index: 0, id: "c", function: { name: "page_look", arguments: '{"fo' } }] }), chunk({}, "length")] });
  const { end } = await run(target("mistral", "mistral-small-latest"), [{ role: "user", content: "x" }]);
  expect(end.stop).toBe("length");
  expect(end.calls[0].bad).toBe(true);
});

const ask = (t: Target, content: any = "q") => askText(t, { system: "s", messages: [{ role: "user", content }], effort: "off", maxTokens: 100, schema: { type: "object" }, signal: signal() });

it("asks again without the extras when a model doesn't know them, and remembers", async () => {
  answer = (s) => (s.body.response_format || s.body.reasoning_effort ? { status: 400, json: { error: { message: "Unknown field" } } } : { json: { choices: [{ message: { content: '{"a":1}' }, finish_reason: "stop" }] } });
  const t = target("mistral", "mistral-small-latest");
  expect(await ask(t)).toMatchObject({ text: '{"a":1}', stop: "done" });
  expect(seen).toHaveLength(2);
  await ask(t);
  expect(seen).toHaveLength(3);
});

it("errors keep their status, and Google's 400 for a wrong key is a wrong key", async () => {
  answer = () => ({ status: 429, json: { error: { message: "slow down" } } });
  await expect(ask(target("openai", "gpt-6-luna"))).rejects.toMatchObject({ status: 429, message: "slow down" });
  answer = () => ({ status: 400, json: [{ error: { message: "API key not valid. Please pass a valid API key." } }] });
  await expect(ask(target("gemini", "gemini-3.8-flash"))).rejects.toMatchObject({ status: 401 });
});

it("pictures go in each provider's form; a PDF only to those that take it", async () => {
  answer = () => ({ json: { choices: [{ message: { content: "{}" }, finish_reason: "stop" }], output: [], status: "completed" } });
  const image = { type: "image", source: { type: "base64", media_type: "image/png", data: "AAA" } };
  const pdf = { type: "document", source: { type: "base64", media_type: "application/pdf", data: "BBB" } };
  await ask(target("gemini", "gemini-3.8-flash"), [image, { type: "text", text: "read" }]);
  expect(seen[0].body.messages[1].content[0]).toEqual({ type: "image_url", image_url: { url: "data:image/png;base64,AAA" } });
  await ask(target("openai", "gpt-6-luna"), [pdf, image]);
  expect(seen[1].body.input[0].content).toMatchObject([{ type: "input_file", file_data: "data:application/pdf;base64,BBB" }, { type: "input_image", image_url: "data:image/png;base64,AAA" }]);
  await expect(ask(target("deepseek", "deepseek-flash"), [pdf])).rejects.toThrow(Unsupported);
});

it("checks an OpenRouter key by itself, since its models are public", async () => {
  answer = (s) => (s.url === "/v1/key" ? { status: 401, json: { error: { message: "no" } } } : { json: { data: [{ id: "a" }] } });
  await expect(listModels({ provider: PROVIDER_BY_ID.openrouter, base, key: "x" }, signal())).rejects.toMatchObject({ status: 401 });
  answer = () => ({ json: { data: [{ id: "models/gemini-3.8-flash" }] } });
  expect(await listModels({ provider: PROVIDER_BY_ID.gemini, base, key: "x" }, signal())).toEqual(["gemini-3.8-flash"]);
});
