import type { CoverageStatus, SourceDigest, SourceMedia, SourcePool } from "../shared/api";

export type CommandId =
  | "synonym"
  | "antonym"
  | "next"
  | "opener"
  | "panel"
  | "documents"
  | "sources"
  | "chat"
  | "plan"
  | "setup"
  | "settings";

/** A source the writer added to one document. Stored apart from the doc. */
export type Source = {
  id: string;
  docId: string;
  /** File name, or the name given to pasted text. */
  name: string;
  kind: "pdf" | "docx" | "text" | "paste" | "image";
  /** Empty for images and scanned PDFs, which are read from `media`. */
  text: string;
  /** An image, or a scanned PDF, sent to the model as it is. */
  media?: SourceMedia;
  /** The text was cut at MAX_SOURCE_CHARS. */
  truncated: boolean;
  addedAt: number;
  status: "queued" | "reading" | "ready" | "failed";
  error?: string;
  /**
   * Everything quotable in the source, from the one full reading. The digest
   * is picked from it, so a new thesis doesn't need the source read again.
   */
  pool?: SourcePool;
  digest?: SourceDigest;
  /** The thesis and points the digest was ranked against (see digestKeyOf). */
  digestKey?: string;
  /** Set when the source came from the paper's sources folder. */
  folder?: { name: string; size: number; mtimeMs: number };
};

export type Status = CoverageStatus;

export type Doc = {
  id: string;
  title: string; // first line of the draft, or "Untitled"
  createdAt: number;
  updatedAt: number;
  setup: {
    assignment: string;
    thesis: string;
    points: string[];
    requirements: { id: string; text: string }[];
    wordTarget?: number;
  };
  content: unknown; // editor JSON
  coverage: {
    requirements: Record<string, Status>;
    currentPoint: number | null;
    nextPoint: number | null;
    /** Set once a coverage call has returned for this doc. */
    checkedAt?: number;
  };
  activeDirection: string | null;
  /** Cursor position, restored when the doc is reopened. */
  cursor?: { anchor: number; head: number };
  /** Folder on this computer whose files are this paper's sources. */
  sourceFolder?: string;
  /** The writer's plan, one entry per paragraph of the paper, in order. */
  plan?: PlanEntry[];
};

export type Settings = {
  trigger: string; // default "|"
  keys: Record<CommandId, string>;
  panelOpen: boolean;
};

export type Modifier = ">" | "<";

export type LogEvent = {
  ts: number;
  docId: string;
  command: CommandId;
  modifier?: Modifier;
  latencyMs: number;
  outcome: "accepted" | "dismissed" | "timeout" | "error";
  pickedIndex?: number;
};

/** One paragraph's plan. `points` is one per line, as typed. */
export type PlanEntry = {
  id: string;
  type: import("../shared/api").ParagraphType;
  idea: string;
  goal: string;
  info: string;
};
