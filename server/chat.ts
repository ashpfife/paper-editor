// The chat beside the editor: a conversation about the paper with everything
// the writer has given the app (assignment, thesis, points, requirements, the
// draft, and every source in full). Replies stream back as plain text.
//
// The sources go first in the request and are cached, so the second and later
// messages in a conversation pay about a tenth for them. The draft changes
// between messages, so it rides on the newest message, after the cache point.

import type Anthropic from "@anthropic-ai/sdk";
import type { Hono } from "hono";
import { stream } from "hono/streaming";
import type { ChatRequest, ChatSource } from "../shared/api";
import { SOURCE_IMAGE_TYPES, paragraphTypeLabel } from "../shared/api";
import { citeOf } from "../shared/sources";
import { modeNote } from "../shared/modes";
import { getClient, modelFor } from "./llm";
import type { Mode } from "./handlers";

/** Source text sent in full, across all sources (~200k tokens). */
const SOURCE_CHAR_BUDGET = 800_000;
/** Rough characters per token, to count pictures against the budget. */
const CHARS_PER_TOKEN = 4;
const MAX_DRAFT_CHARS = 200_000;
const MAX_HISTORY = 40;
/** Info per planned paragraph. */
const MAX_PLAN_INFO = 20_000;

export const CHAT_SYSTEM = `You are a writing partner inside a student's essay editor. The student is writing a paper and talks to you while they write. You can see their assignment, their thesis and outline, the requirements, their paragraph-by-paragraph plan (each paragraph's type, idea, goal, and the info they collected for it), their current draft, and every source they have uploaded, in full. When they ask about "this paragraph", use their plan for the paragraph their cursor is in.

What you do:
- Help them think: test the thesis, find gaps in the argument, suggest what evidence would make a point land, raise counterarguments, help them organise.
- Answer questions about their sources accurately. Ground what you say in the sources: name the source by its citation (for example "Chen (2023)", with the page if you know it) and quote the exact words when it matters. If the sources don't cover something, say so plainly rather than filling the gap.
- Give honest feedback on the draft: what works, what's unclear, what's unsupported, how it measures against the requirements.
- Keep replies short and conversational: a few sentences or a short list. Go longer only when they ask for depth.

- Write example sentences when they ask, or when one would show a point better than describing it: a topic sentence, a way into a quote, a transition, a counterargument, a sharper version of a sentence from their draft. Give one to three options, put each on its own line, and keep their voice and their argument (work from their thesis and draft, not your own view). Any fact or figure in an example must come from their sources, with the citation in the sentence, e.g. "(Chen, 2023, p. 4)".

What you don't do:
- Don't write the paper for them: example sentences, not whole paragraphs or sections, and not a finished essay. If they ask for a whole paragraph, give the two or three key sentences it needs and say what the rest should do.
- Don't invent sources, quotes, page numbers or facts. Quotes must be copied exactly from the source text you were given. Sources marked "read from a picture" were read from an image; say so if you quote them.

Format: plain text. Use **bold** sparingly and "- " bullets for lists. No headings, no tables.`;

const tag = (name: string, body: string) => `<${name}>\n${body.trim() || "(empty)"}\n</${name}>`;

function digestText(s: ChatSource): string {
  const d = s.digest;
  if (!d) return "(not read yet)";
  return [
    `Summary: ${d.summary}`,
    ...d.points.map(
      (p) => `- ${p.text} [${p.stance}${p.page ? `, p. ${p.page}` : ""}] "${p.quote}"`,
    ),
  ].join("\n");
}

/** The sources, as content blocks; the last one carries the cache point. */
function sourceBlocks(req: ChatRequest): Anthropic.ContentBlockParam[] {
  const blocks: Anthropic.ContentBlockParam[] = [];
  let budget = SOURCE_CHAR_BUDGET;
  const sources = (req.sources ?? []).slice(0, 60);
  const intro = sources.length
    ? `The student has uploaded ${sources.length} source${sources.length === 1 ? "" : "s"}. Each is labelled S1, S2… in the order added.`
    : "The student has not uploaded any sources yet.";
  blocks.push({ type: "text", text: intro });
  for (const s of sources) {
    const cite = s.digest ? citeOf(s.digest) : s.cite || s.name;
    const head = `${s.label}: ${cite}${s.digest?.title ? ` — "${s.digest.title}"` : ""} (file: ${s.name})`;
    const media = s.media && validMedia(s.media) ? s.media : null;
    if (media) {
      const cost = (media.type === "application/pdf" ? (media.pages ?? 10) * 2500 : 1600) * CHARS_PER_TOKEN;
      if (cost <= budget) {
        budget -= cost;
        blocks.push({ type: "text", text: `${head}. Read from a picture; it follows.` });
        blocks.push(
          media.type === "application/pdf"
            ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: media.data } }
            : { type: "image", source: { type: "base64", media_type: media.type as "image/jpeg", data: media.data } },
        );
        continue;
      }
    }
    const text = String(s.text ?? "");
    if (text && text.length <= budget) {
      budget -= text.length;
      blocks.push({ type: "text", text: tag("source", `${head}\n\n${text}`) });
    } else {
      // Over the budget (or nothing else to send): the reading's key points.
      blocks.push({
        type: "text",
        text: tag("source", `${head}\n(Too long to include in full here; its key points:)\n${digestText(s)}`),
      });
    }
  }
  const last = blocks[blocks.length - 1] as { cache_control?: Anthropic.CacheControlEphemeral };
  last.cache_control = { type: "ephemeral" };
  return blocks;
}

function validMedia(m: NonNullable<ChatSource["media"]>): boolean {
  return (
    typeof m.data === "string" &&
    m.data.length > 0 &&
    (m.type === "application/pdf" || (SOURCE_IMAGE_TYPES as readonly string[]).includes(m.type))
  );
}

function setupText(req: ChatRequest): string {
  const s = req.setup;
  return [
    tag("assignment", s.assignment),
    tag("thesis", s.thesis),
    tag("outline_points", s.points.map((p, i) => `${i + 1}. ${p}`).join("\n")),
    tag("requirements", s.requirements.map((r) => `- ${r}`).join("\n")),
    tag(
      "paragraph_plan",
      (req.plan ?? [])
        .slice(0, 80)
        .map((p, i) =>
          [
            p.section && `SECTION: ${p.section.title || "(untitled)"} (${paragraphTypeLabel(p.section.role)})`,
            `Paragraph ${i + 1} (${paragraphTypeLabel(p.type)})`,
            p.idea && `  Idea: ${p.idea}`,
            p.goal && `  Goal: ${p.goal}`,
            p.info && `  Info:\n${String(p.info).slice(0, MAX_PLAN_INFO).replace(/^/gm, "    ")}`,
          ]
            .filter(Boolean)
            .join("\n"),
        )
        .join("\n\n"),
    ),
  ].join("\n");
}

/** The request's messages: context first, the draft on the newest message. */
export function buildMessages(req: ChatRequest): Anthropic.MessageParam[] {
  const history = (req.messages ?? [])
    .filter((m) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
    .slice(-MAX_HISTORY);
  while (history.length && history[0].role !== "user") history.shift();
  if (!history.length || history[history.length - 1].role !== "user") return [];

  const draft = String(req.draft ?? "").slice(0, MAX_DRAFT_CHARS);
  const out: Anthropic.MessageParam[] = history.map((m) => ({ role: m.role, content: m.content }));
  // The stable context (sources, then setup) leads the first message.
  out[0] = {
    role: "user",
    content: [
      ...sourceBlocks(req),
      { type: "text", text: setupText(req) },
      { type: "text", text: `${history.length > 1 ? "(First message)\n" : ""}${history[0].content}` },
    ],
  };
  const lastIndex = out.length - 1;
  const lastText = history[lastIndex].content;
  const where = req.cursorParagraph ? `\n(The student's cursor is in paragraph ${req.cursorParagraph} of the draft${req.cursorPlanned && req.cursorPlanned !== req.cursorParagraph ? `, which is paragraph ${req.cursorPlanned} of their plan` : ""}.)` : "";
  const draftNote = tag("current_draft", (draft || "(nothing written yet)") + where);
  if (lastIndex === 0) {
    (out[0].content as Anthropic.ContentBlockParam[]).splice(-1, 1, { type: "text", text: `${draftNote}\n\n${lastText}` });
  } else {
    out[lastIndex] = { role: "user", content: `${draftNote}\n\n${lastText}` };
  }
  return out;
}

function mockReply(req: ChatRequest): string {
  const n = req.sources?.length ?? 0;
  const words = String(req.draft ?? "").split(/\s+/).filter(Boolean).length;
  const last = req.messages?.[req.messages.length - 1]?.content ?? "";
  return [
    `Demo mode (no API key), so this is a canned reply to "${last.slice(0, 60)}".`,
    "",
    `I can see your thesis${req.setup?.thesis ? ` ("${req.setup.thesis.slice(0, 80)}")` : " (none yet)"}, ${req.setup?.points?.length ?? 0} outline points, ${n} source${n === 1 ? "" : "s"} and a draft of ${words} words.`,
    n ? `- Your first source is ${req.sources[0].cite}.` : "- Add sources with |r and I'll read them.",
    "- Add an API key in .env to get real answers.",
  ].join("\n");
}

export function chatRoutes(app: Hono, getMode: () => Mode) {
  app.post("/api/chat", async (c) => {
    const started = Date.now();
    let req: ChatRequest;
    try {
      req = (await c.req.json()) as ChatRequest;
    } catch {
      return c.json({ error: "bad json" }, 400);
    }
    const messages = buildMessages(req);
    if (!messages.length) return c.json({ error: "no message" }, 400);
    const signal = c.req.raw.signal;
    c.header("content-type", "text/plain; charset=utf-8");
    c.header("cache-control", "no-store");

    return stream(c, async (out) => {
      let note = "";
      try {
        if (getMode() === "mock") {
          for (const piece of mockReply(req).match(/.{1,12}/gs) ?? []) {
            if (signal.aborted) break;
            await out.write(piece);
            await new Promise((r) => setTimeout(r, 15));
          }
          return;
        }
        const s = getClient().messages.stream(
          {
            model: modelFor("chat"),
            max_tokens: 8000,
            system: CHAT_SYSTEM + modeNote(req.mode),
            output_config: { effort: "medium" },
            messages,
          },
          { signal, timeout: 180_000 },
        );
        for await (const ev of s) {
          if (ev.type === "content_block_delta" && ev.delta.type === "text_delta") await out.write(ev.delta.text);
        }
        const usage = (await s.finalMessage()).usage;
        note = `in=${usage.input_tokens} cached=${usage.cache_read_input_tokens ?? 0} wrote=${usage.cache_creation_input_tokens ?? 0} out=${usage.output_tokens}`;
      } catch (err) {
        note = signal.aborted ? "aborted" : `error ${(err as Error)?.name ?? ""}`;
        if (!signal.aborted) await out.write("\n\n(The reply stopped: the model couldn't be reached. Try again.)");
      } finally {
        // Metadata only, never the conversation.
        console.log(`${new Date().toISOString()} chat ${Date.now() - started}ms ${note}`.trim());
      }
    });
  });
}
