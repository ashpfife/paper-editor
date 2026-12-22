import type { CoverageStatus, SourceDigest, SourceMedia, SourcePool } from "../shared/api";
import type { CiteDetails, CiteStyle } from "../shared/cite";
import type { Feature, WritingMode } from "../shared/modes";

export type CommandId =
  | "synonym"
  | "antonym"
  | "next"
  | "opener"
  | "panel"
  | "documents"
  | "sources"
  | "cite"
  | "chat"
  | "plan"
  | "setup"
  | "settings"
  | "inky";

/** A source the writer added to one document. Stored apart from the doc. */
export type Source = {
  id: string;
  docId: string;
  /** File name, or the name given to pasted text. */
  name: string;
  /** "manual": typed in by hand (a book on the desk), so there's nothing to read. */
  kind: "pdf" | "docx" | "text" | "paste" | "image" | "manual";
  /** Empty for images and scanned PDFs, which are read from `media`. */
  text: string;
  /** An image, or a scanned PDF, sent to the model as it is. */
  media?: SourceMedia;
  /**
   * Only what the AI took from it is here: whoever added it, on another
   * computer, chose not to put its full text online.
   */
  partial?: true;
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
  /** Changes the writer asked for to what was read. */
  edits?: import("../shared/sources").DigestEdits;
  /** For citations, as the writer corrected them; until then they come from the reading. */
  details?: CiteDetails;
  /** Set when the source came from the paper's sources folder. */
  folder?: { name: string; size: number; mtimeMs: number };
};

export type Status = CoverageStatus;

export type Doc = {
  id: string;
  title: string; // first line of the draft, or "Untitled"
  /** What kind of writing it is; an essay when not set. */
  mode?: WritingMode;
  /** Parts turned on or off by hand; the rest follow the mode. */
  features?: Partial<Record<Feature, boolean>>;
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
  /** How the paper is laid out and cited, once the writer has chosen. */
  format?: PaperFormat;
};

/** MLA, APA or Chicago: citations, page numbers and the first page. */
export type PaperFormat = {
  style: CiteStyle;
  /** The heading (MLA) or title page (APA, Chicago). */
  front: boolean;
  pageNumbers: boolean;
  author: string;
  instructor: string;
  course: string;
  school: string;
  date: string;
};

/** A saved state of a paper, to go back to. */
export type Version = {
  id: string;
  docId: string;
  at: number;
  /** "auto": saved as you wrote. "named": you asked. "before": just before a restore or a big cut. */
  reason: "auto" | "named" | "before";
  name?: string;
  words: number;
  /** Length of the content when saved, to keep the total in bounds. */
  size: number;
  content: unknown;
};

/** Something the chat changed, shown under its reply. */
export type ChatChange = {
  id: string;
  text: string;
  /** Where to look at it. */
  see?: import("./lib/actions").ActionId;
  undone?: boolean;
};
export type ThreadMessage = import("../shared/api").ChatMessage & {
  changes?: ChatChange[];
  /** Passed on by Inky, or by a paper's chat, rather than typed here. */
  via?: "inky" | "chat";
};
/** One conversation about a paper; a paper can have several. */
export type ChatThread = {
  id: string;
  /** As the writer named it; until then, its first message. */
  title?: string;
  messages: ThreadMessage[];
  /** When it was last added to. */
  at: number;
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

/** One paragraph's plan. `section` marks the first paragraph of a titled section. */
export type PlanEntry = {
  id: string;
  type: import("../shared/api").ParagraphType;
  idea: string;
  goal: string;
  info: string;
  section?: import("../shared/api").PlanSection;
};
