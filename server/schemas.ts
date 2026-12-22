import { z } from "zod";
import { PARAGRAPH_TYPES, type ParagraphType } from "../shared/api";

// What the model must return for each endpoint. Length rules that a schema
// can't express are enforced in handlers.ts with shared/rules.ts.

export const SynonymOut = z.object({
  options: z.array(z.string()).describe("Up to 5 replacements, best first."),
});

export const OpenerOut = z.object({
  openers: z.array(z.string()).describe("Exactly 3 sentence openers of 4 to 8 words, no end punctuation."),
});

export const NextOut = z.object({
  directions: z
    .array(
      z.object({
        text: z.string().describe("An instruction or question of at most 14 words."),
        kind: z.enum(["claim", "point", "requirement", "source"]),
      }),
    )
    .describe("Exactly 3 directions."),
});

export const ProofreadOut = z.object({
  issues: z
    .array(
      z.object({
        p: z.number().int().describe("The paragraph's number."),
        wrong: z.string().describe("The exact words to replace, copied from the paragraph."),
        before: z.string().describe('The few words just before them, copied exactly, or "".'),
        fix: z.string(),
        why: z.string().describe("At most 10 plain words."),
        sure: z.boolean(),
      }),
    )
    .describe("Mistakes only, in order. Empty when there are none."),
});

export const WordsOut = z.object({
  real: z.array(z.string()).describe("The words that are spelled right. Leave out any you doubt."),
});

export const CoverageOut = z.object({
  requirements: z.array(
    z.object({
      id: z.string(),
      status: z.enum(["not_started", "in_progress", "covered"]),
    }),
  ),
  currentPoint: z.number().int().nullable().describe("0-based index of the point the latest paragraph develops, or null."),
  nextPoint: z.number().int().nullable().describe("0-based index of the first point not yet developed, or null if all are."),
});

export const SourceOut = z.object({
  title: z.string().describe("The work's own title if the text states it, else the file name without its extension."),
  author: z.string().nullable().describe('Surname(s) as for an in-text citation: "Chen", "Chen and Ruiz", "Chen et al.". Null if not stated.'),
  year: z.string().nullable().describe("Publication year if stated, else null."),
  summary: z.string().describe("What the source argues or reports: one or two sentences, at most 40 words."),
  points: z
    .array(
      z.object({
        text: z.string().describe("The point in your own words, at most 25 words, keeping exact figures."),
        quote: z.string().describe("A passage of at most 30 words copied word for word from the source that backs the point."),
        page: z.number().int().nullable().describe("Page from the nearest preceding [page N] marker, or null."),
        supports: z.number().int().nullable().describe("0-based index of the outline point this helps most, or null."),
        stance: z.enum(["supports", "challenges", "context"]),
      }),
    )
    .describe("Up to 8 points, most useful first."),
});

export const SetupOut = z.object({
  requirements: z.array(z.string()).describe("Up to 8 short requirements, each under 15 words."),
  wordTarget: z.number().int().nullable().describe("The word count the assignment asks for, or null if none is stated."),
});

/** A rough plan sorted into the paper's fields. */
export const PlanOut = z.object({
  assignment: z.string().describe("The assignment, word for word, or empty."),
  thesis: z.string().describe("The thesis (or premise, question, subject) in the writer's words, or empty."),
  points: z.array(z.string()).describe("The main points or events, in order; empty if there are none."),
  paragraphs: z.array(
    z.object({
      type: z.enum(PARAGRAPH_TYPES.map((t) => t.id) as [ParagraphType, ...ParagraphType[]]),
      idea: z.string().describe("The main thing in it, in one line, or empty."),
      goal: z.string().describe("What it has to do, only if the plan says; otherwise empty."),
      info: z.string().describe("Evidence, quotes, figures and notes, one per line, or empty."),
      section: z.string().describe("The title of the section this paragraph is the first in; empty for every other paragraph."),
    }),
  ),
});

/** Stage one of reading a source: a pool of passages, read without the thesis. */
export const PoolOut = z.object({
  title: z.string().describe("The work's own title if the text states it, else the file name without its extension."),
  author: z.string().nullable().describe('Surname(s) as for an in-text citation: "Chen", "Chen and Ruiz", "Chen et al.". Null if not stated.'),
  year: z.string().nullable().describe("Publication year if stated, else null."),
  summary: z.string().describe("What the source argues or reports: one or two sentences, at most 40 words."),
  // Empty strings rather than nulls: structured outputs limit how many fields can be nullable.
  details: z
    .object({
      kind: z.enum(["article", "book", "chapter", "web", "report"]),
      authors: z.array(z.object({ family: z.string(), given: z.string().describe('Given names as printed, or "".') })).describe("Every author, in order; an organisation goes in family."),
      container: z.string().describe('The journal, newspaper, website, or the book a chapter is in; "" if not printed.'),
      editors: z.array(z.object({ family: z.string(), given: z.string() })),
      publisher: z.string(),
      month: z.string().describe('1 to 12, or "".'),
      day: z.string(),
      volume: z.string(),
      issue: z.string(),
      pages: z.string().describe('The pages the whole article or chapter runs over, as "45-67", or "".'),
      doi: z.string(),
      url: z.string(),
    })
    .describe('Bibliographic details printed in the source. Use "" for anything it does not state.'),
  passages: z
    .array(
      z.object({
        text: z.string().describe("The point in your own words, at most 25 words, keeping exact figures."),
        quote: z.string().describe("A passage of at most 30 words copied word for word from the source that backs the point."),
        page: z.number().int().nullable().describe("Page from the nearest preceding [page N] marker, or null."),
      }),
    )
    .describe("Up to 30 passages, most important first."),
});

/** Stage two: which passages serve this thesis, by number. */
export const RankOut = z.object({
  picks: z
    .array(
      z.object({
        id: z.number().int().describe("The passage's number, as listed (P1 is 1)."),
        supports: z.number().int().nullable().describe("0-based index of the outline point this helps most, or null."),
        stance: z.enum(["supports", "challenges", "context"]),
      }),
    )
    .describe("Up to 8 picks, most useful first."),
});
