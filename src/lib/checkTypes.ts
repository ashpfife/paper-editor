// Shapes passed between the page and the checker's worker.

export type Fix = { kind: "replace" | "remove" | "insert"; text: string };

/** One problem in a piece of text; start and end count UTF-16 units, as JavaScript strings do. */
export type RawIssue = {
  start: number;
  end: number;
  /** Harper's kind: Spelling, Typo, Grammar, Agreement, Repetition… */
  kind: string;
  title: string;
  message: string;
  fixes: Fix[];
};

export type Dialect = "us" | "uk" | "au" | "ca" | "in";

export type CheckRequest =
  | { id: number; type: "init"; dialect: Dialect; words: string[] }
  | { id: number; type: "dialect"; dialect: Dialect }
  | { id: number; type: "words"; words: string[] }
  | { id: number; type: "lint"; text: string };

export type CheckResponse = { id: number; ok?: true; issues?: RawIssue[]; error?: string };
