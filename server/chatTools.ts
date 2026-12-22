// What the AI can do besides talk. A paper's chats change that paper: its setup,
// plan, sources, page and look. Inky, outside the papers, changes the app: its
// settings and keys, which paper is open, itself. The server only describes the
// tools and checks what the model asked for; the app carries them out
// (src/lib/chatEdits.ts, src/lib/inky.ts), shows each change and can undo it.

import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { PARAGRAPH_TYPES, type ParagraphType } from "../shared/api";

const role = z.enum(PARAGRAPH_TYPES.map((t) => t.id) as [ParagraphType, ...ParagraphType[]]);
const paragraph = {
  type: role.optional(),
  idea: z.string().optional().describe("The paragraph's main idea, one or two sentences."),
  goal: z.string().optional().describe("What the paragraph has to achieve."),
  info: z.string().optional().describe("Material for it: evidence, quotes, notes. Replaces what's there."),
  section: z
    .object({ title: z.string(), role: role.optional() })
    .nullable()
    .optional()
    .describe("Set on the first paragraph of a titled section. null takes the title away."),
};
const kind = z.enum(["essay", "report", "story", "free"]);
const panelPart = z.enum(["next", "words", "plan", "requirements", "thesis", "sources", "todo"]);

const TOOLS = {
  update_setup: {
    description:
      "Change the paper's setup: assignment, thesis (a story's premise), outline points, requirements, kind of writing, or which parts the paper uses. Send only what changes. points and requirements replace the whole list, so include the ones that stay, word for word.",
    schema: z.object({
      assignment: z.string().optional(),
      thesis: z.string().optional(),
      points: z.array(z.string()).max(40).optional(),
      requirements: z.array(z.string()).max(20).optional(),
      kind: kind.optional(),
      parts: z
        .object({ assignment: z.boolean(), thesis: z.boolean(), plan: z.boolean(), sources: z.boolean() })
        .partial()
        .optional()
        .describe("Turn parts of the app on or off for this paper."),
    }),
  },
  edit_plan: {
    description:
      "Change the paragraph plan. Either `changes`, where paragraph numbers are the ones in <paragraph_plan> before any of these changes (for add: the number the new paragraph gets; use one past the end to add at the end), or `replace_all` with the whole new plan.",
    schema: z.object({
      changes: z
        .array(z.object({ action: z.enum(["change", "add", "remove"]), paragraph: z.number().int().min(1).max(200), ...paragraph }))
        .max(80)
        .optional(),
      replace_all: z.array(z.object(paragraph)).max(80).optional(),
    }),
  },
  edit_source: {
    description:
      "Change what Inkling keeps from one source (see <source_notes>): its summary and its list of points. add_points need a quote copied word for word from the source; it is checked. remove_points are the point numbers in <source_notes>. look_for makes Inkling pick the source's points again with that focus. The source itself never changes.",
    schema: z.object({
      source: z.string().describe('Its label, e.g. "S1".'),
      summary: z.string().optional(),
      add_points: z
        .array(
          z.object({
            text: z.string().describe("The point in your words, at most 25 words."),
            quote: z.string(),
            page: z.number().int().nullable().optional(),
            stance: z.enum(["supports", "challenges", "context"]).optional(),
            outline_point: z.number().int().min(1).nullable().optional().describe("The outline point it helps."),
          }),
        )
        .max(8)
        .optional(),
      remove_points: z.array(z.number().int().min(1)).max(20).optional(),
      look_for: z.string().optional(),
    }),
  },
  write_in_page: {
    description:
      "Write in the paper itself. Only when the student asked for something to be written, added, replaced or removed in the page. `find` is text copied exactly from <current_draft>, long enough to appear once, within one paragraph (or whole paragraphs). replace: puts text in its place (empty text deletes it). before/after: new paragraphs next to the paragraph with `find`. end: at the end of the paper. cursor: where the cursor is. text is Markdown: a blank line between paragraphs, # ## ### headings, **bold**, *italic*, - and 1. lists, > quotes. Cite a source with [[S1]] or [[S1, 12]] for page 12; Inkling writes the citation in the paper's style and keeps the works cited list, so never type citations out or add a list of works.",
    schema: z.object({
      changes: z
        .array(
          z.object({
            where: z.enum(["replace", "before", "after", "end", "cursor"]),
            find: z.string().optional(),
            text: z.string(),
          }),
        )
        .min(1)
        .max(40),
    }),
  },
  format_page: {
    description:
      "Format text in the paper: the text in `find` (copied exactly from the draft), every heading, or all of it. For the font, size or spacing of the whole paper use page_look instead; for MLA, APA or Chicago layout use paper_format.",
    schema: z.object({
      where: z.enum(["find", "headings", "all"]),
      find: z.string().optional(),
      apply: z
        .array(
          z.enum([
            "bold", "not-bold", "italic", "not-italic", "underline", "not-underline", "strike", "not-strike", "superscript", "subscript",
            "heading-1", "heading-2", "heading-3", "normal-text", "bullet-list", "numbered-list", "checklist", "quote",
            "align-left", "align-center", "align-right", "align-justify", "indent", "outdent", "clear-formatting",
          ]),
        )
        .max(6)
        .optional(),
      font: z.string().optional(),
      size: z.number().min(4).max(200).optional().describe("In points; 12 is normal."),
      color: z.string().optional().describe('Hex, e.g. "#c62828", or "none".'),
      highlight: z.string().optional().describe('Hex, e.g. "#fff176", or "none".'),
    }),
  },
  paper_format: {
    description: "The paper's style and layout: citation style, the heading (MLA) or title page (APA, Chicago), page numbers, and the names on it.",
    schema: z.object({
      style: z.enum(["mla", "apa", "chicago"]).optional(),
      heading_or_title_page: z.boolean().optional(),
      page_numbers: z.boolean().optional(),
      author: z.string().optional(),
      instructor: z.string().optional(),
      course: z.string().optional(),
      school: z.string().optional(),
      date: z.string().optional(),
    }),
  },
  page_look: {
    description: "How the whole page looks: font, text size, line spacing and first-line indents. It applies to every paper unless only_this_kind is true. Send only what changes.",
    schema: z.object({
      font: z.enum(["book", "times", "georgia", "sans"]).optional(),
      text_size: z.number().int().min(13).max(32).optional().describe("On screen, in pixels."),
      line_spacing: z.enum(["single", "comfortable", "oneHalf", "double"]).optional(),
      indent_first_lines: z.boolean().optional(),
      only_this_kind: z.boolean().optional(),
    }),
  },
  ask_inky: {
    description: "Hand something outside this paper to the app's assistant, which opens and does it: the app's settings, theme, side panel or shortcuts, another paper, a new paper, a request for a new feature.",
    schema: z.object({ request: z.string().min(1).max(1000).describe("What the student wants, as they'd say it.") }),
  },
  change_settings: {
    description:
      "Change the app's settings, for every paper unless only_this_kind is true (then font, text_size, line_spacing, indent_first_lines, spell_check and ai_proofreading apply only to papers of this kind of writing). Send only what changes.",
    schema: z.object({
      theme: z.enum(["system", "light", "dark"]).optional(),
      font: z.enum(["book", "times", "georgia", "sans"]).optional().describe("The whole paper's font."),
      text_size: z.number().int().min(13).max(32).optional().describe("On screen, in pixels."),
      line_spacing: z.enum(["single", "comfortable", "oneHalf", "double"]).optional(),
      indent_first_lines: z.boolean().optional(),
      zoom: z.number().min(0.5).max(2).optional(),
      show_as_sheet: z.boolean().optional(),
      show_toolbar: z.boolean().optional(),
      show_side_panel: z.boolean().optional(),
      spell_check: z.boolean().optional(),
      ai_proofreading: z.enum(["off", "suggest", "fix"]).optional(),
      english: z.enum(["us", "uk", "au", "ca", "in"]).optional(),
      kind: kind.optional().describe("The kind of writing that only_this_kind and the side panel are for. Left out: the open paper's."),
      only_this_kind: z.boolean().optional(),
      side_panel_order: z.array(panelPart).max(7).optional().describe("Parts left out keep their order after these."),
      side_panel_hide: z.array(panelPart).max(7).optional(),
      side_panel_show: z.array(panelPart).max(7).optional(),
    }),
  },
  change_shortcut: {
    description:
      "Change the command key (the character typed to start a command) or a command's letter; see <app> for the ones now. Ctrl shortcuts can't be changed: say so if asked.",
    schema: z.object({
      command_key: z.string().min(1).max(1).optional(),
      command: z.enum(["synonym", "antonym", "next", "opener", "panel", "documents", "sources", "cite", "chat", "plan", "setup", "settings", "inky"]).optional(),
      letter: z.string().min(1).max(1).optional(),
    }),
  },
  run_command: {
    description: "Run one of the app's own commands, by its id in <app>, when the student asks for what it does or asks to be shown it. To tell them how to do it themselves, just answer.",
    schema: z.object({ id: z.string() }),
  },
  open_paper: {
    description: "Open one of the student's papers.",
    schema: z.object({ paper: z.string().describe('Its label in <papers>, e.g. "P2".') }),
  },
  new_paper: {
    description: "Start a new paper. Its setup screen opens with what you give filled in, for the student to check. Use only what they told you.",
    schema: z.object({ kind: kind.optional(), assignment: z.string().optional(), thesis: z.string().optional() }),
  },
  ask_paper_chat: {
    description:
      "Hand a request about what's in a paper (its text, thesis, plan or sources) to that paper's own chat, which can read it. This opens the paper and sends the request there. Use it when the student asks for something you can't see.",
    schema: z.object({
      paper: z.string().optional().describe("Its label in <papers>. Left out: the open one."),
      request: z.string().min(1).max(4000).describe("What the student wants, in their words."),
    }),
  },
  change_inky: {
    description: "Change yourself, when the student asks: your name, your ink, what you wear, your little animations, or whether you show in the corner.",
    schema: z.object({
      name: z.string().min(1).max(20).optional(),
      ink: z.enum(["blue", "violet", "green", "berry", "charcoal"]).optional(),
      wear: z.enum(["none", "glasses", "beret", "scarf", "bow"]).optional(),
      animations: z.boolean().optional(),
      show_in_corner: z.boolean().optional(),
    }),
  },
  request_feature: {
    description:
      "Write down a feature the student wishes Inkling had, or a problem they found, in their list of requests. It isn't sent anywhere: they look it over and post it themselves, in public. So never put in names, schools, or anything from a paper.",
    schema: z.object({
      title: z.string().min(3).max(100).describe("What they want, in a few words."),
      details: z.string().max(3000).describe("What it should do and why it would help, from what they told you. Plain sentences."),
    }),
  },
} as const;

export type ToolName = keyof typeof TOOLS;

/** Which tools a conversation has. */
export type ToolSet = readonly ToolName[];
/** A paper's own chats: that paper, and nothing outside it. */
export const PAPER_TOOLS: ToolSet = ["update_setup", "edit_plan", "edit_source", "write_in_page", "format_page", "paper_format", "page_look", "ask_inky"];
/** Inky: everything outside the papers, and nothing in them. */
export const INKY_TOOLS: ToolSet = ["change_settings", "change_shortcut", "run_command", "open_paper", "new_paper", "ask_paper_chat", "change_inky", "request_feature"];

/** The tools as the API takes them. Inputs stream as they're written, so a long one doesn't look like a stall. */
export const toolsOf = (set: ToolSet): Anthropic.Tool[] =>
  set.map((name) => {
    const { $schema: _, ...input_schema } = z.toJSONSchema(TOOLS[name].schema, { io: "input" }) as Record<string, unknown>;
    return { name, description: TOOLS[name].description, input_schema: input_schema as Anthropic.Tool.InputSchema, eager_input_streaming: true };
  });

/** What the model asked for, checked; or why it can't be done, for the model to put right. */
export function checkCall(name: string, input: unknown, set: ToolSet): { input: unknown } | { error: string } {
  const t = set.includes(name as ToolName) ? TOOLS[name as ToolName] : undefined;
  if (!t) return { error: `There is no tool called ${name}.` };
  const r = t.schema.safeParse(input);
  if (r.success) return { input: r.data };
  return { error: `Not done: ${r.error.issues.slice(0, 4).map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ")}` };
}
