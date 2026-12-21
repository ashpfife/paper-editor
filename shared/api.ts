// Request and response shapes for the five endpoints. Shared by client and server.

import type { FoundDetails } from "./cite";
import type { WritingMode } from "./modes";

export type Relation = "synonym" | "antonym";
export type Intensity = "stronger" | "weaker" | null;

export type SynonymRequest = {
  target: string;
  sentence: string;
  previousSentence: string;
  /** The whole paragraph, so words already used there can be left out. */
  paragraph: string;
  relation: Relation;
  intensity: Intensity;
};
export type SynonymResponse = { options: string[] };

/**
 * A highlighted phrase (two words or more) to reword: same job in the
 * sentence, cleaner or a better fit for the essay. Goes to the smart model.
 */
export type RephraseRequest = {
  mode?: WritingMode;
  target: string;
  sentence: string;
  previousSentence: string;
  paragraph: string;
  /** "stronger": more forceful; "weaker": more measured or hedged. */
  intensity: Intensity;
  assignment: string;
  thesis: string;
  /** The writer's plan for this paragraph, if any (type, idea, goal; info left out). */
  paragraphPlan?: CurrentPlan | null;
};
export type RephraseResponse = { options: string[] };

/** What kind of paragraph it is, as the writer picks it in the plan. */
export const PARAGRAPH_TYPES = [
  { id: "intro", label: "Introduction" },
  { id: "body", label: "Body" },
  { id: "background", label: "Background" },
  { id: "counter", label: "Counterargument" },
  { id: "rebuttal", label: "Rebuttal" },
  { id: "transition", label: "Transition" },
  { id: "conclusion", label: "Conclusion" },
  { id: "abstract", label: "Abstract" },
  { id: "literature", label: "Literature review" },
  { id: "methods", label: "Methods" },
  { id: "results", label: "Results" },
  { id: "discussion", label: "Discussion" },
  { id: "limitations", label: "Limitations" },
  { id: "opening", label: "Opening" },
  { id: "scene", label: "Scene" },
  { id: "rising", label: "Rising action" },
  { id: "turn", label: "Turning point" },
  { id: "climax", label: "Climax" },
  { id: "ending", label: "Ending" },
  { id: "flashback", label: "Flashback" },
  { id: "description", label: "Description" },
  { id: "dialogue", label: "Dialogue" },
  { id: "moment", label: "Moment" },
  { id: "reflection", label: "Reflection" },
  { id: "question", label: "Question" },
  { id: "other", label: "Other" },
] as const;
export type ParagraphType = (typeof PARAGRAPH_TYPES)[number]["id"];
export const paragraphTypeLabel = (t: string) => PARAGRAPH_TYPES.find((p) => p.id === t)?.label ?? "Body";

/** A titled part of the paper, and what it's for. */
export type PlanSection = { title: string; role: ParagraphType };

/** The writer's plan for one paragraph of the paper. */
export type ParagraphPlan = {
  type: ParagraphType;
  /** The paragraph's main idea, in the writer's words. */
  idea: string;
  /** What the paragraph has to achieve. */
  goal: string;
  /** The material for it: evidence, quotes, figures, notes (free text, can be long). */
  info: string;
  /** Set on the first paragraph of a titled section, which runs to the next one. */
  section?: PlanSection;
};

/** The plan for the paragraph the cursor is in (1-based), when there is one. */
export type CurrentPlan = {
  paragraph: number;
  of: number;
  /** The section it's in, and which of its paragraphs it is. */
  section?: PlanSection & { paragraph: number; of: number };
} & Omit<ParagraphPlan, "section">;

export type SetupPayload = {
  assignment: string;
  thesis: string;
  points: string[];
  requirements: { id: string; text: string }[];
};

// ---------------------------------------------------------------- sources

export type SourceStance = "supports" | "challenges" | "context";

/** One useful point the model found in a source, backed by a verified quote. */
export type SourcePoint = {
  /** The point in the model's words, at most ~25 words. */
  text: string;
  /** Copied word for word from the source; checked on the server. */
  quote: string;
  page: number | null;
  /** 0-based index of the outline point it helps most, or null. */
  supports: number | null;
  stance: SourceStance;
};

export type SourceDigest = {
  title: string;
  /** As for an in-text citation: "Chen", "Chen and Ruiz", "Chen et al.". */
  author: string | null;
  year: string | null;
  summary: string;
  points: SourcePoint[];
  /**
   * Read from a picture (a photo or a scanned PDF): the quotes are what the
   * model read off the page and could not be checked against text.
   */
  unchecked?: boolean;
};

export const SOURCE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export type SourceMedia = {
  type: (typeof SOURCE_IMAGE_TYPES)[number] | "application/pdf";
  /** Base64, no data: prefix. */
  data: string;
  /** Pages, for a scanned PDF. */
  pages?: number;
};

export type SourceRequest = {
  /** File name, or the name given to pasted text. */
  name: string;
  /** Extracted text; PDFs carry "[page N]" markers. Empty when `media` is sent. */
  text: string;
  /** An image or scanned PDF, read by the model directly. */
  media?: SourceMedia;
  setup: { assignment: string; thesis: string; points: string[] };
};
export type SourceResponse = SourceDigest;

/**
 * Reading in two stages. Stage one reads the whole source once, without the
 * thesis, and keeps a pool of its quotable passages. Stage two picks from the
 * pool against the thesis: a small request, so a thesis change costs little.
 */
export type SourcePassage = {
  /** The passage's point in the model's words, at most ~25 words. */
  text: string;
  /** Copied word for word from the source; checked on the server. */
  quote: string;
  page: number | null;
};
export type SourcePool = {
  title: string;
  author: string | null;
  year: string | null;
  summary: string;
  /** For the list of works cited: only what the source itself says. */
  details?: FoundDetails;
  /** Most important first. */
  passages: SourcePassage[];
  /** Read from a picture: the quotes could not be checked against text. */
  unchecked?: boolean;
};
export type SourcePoolRequest = {
  name: string;
  text: string;
  media?: SourceMedia;
  /** The topic, so a long source is mined for what the paper is about. */
  assignment: string;
};
export type SourcePoolResponse = SourcePool;
export type SourceRankRequest = {
  pool: SourcePool;
  setup: { assignment: string; thesis: string; points: string[] };
};
export type SourceRankResponse = SourceDigest;

/** A digested source as the other endpoints see it: compact, no full text. */
export type SourceBrief = {
  /** "S1", "S2"… */
  label: string;
  /** How the draft would cite it: "Chen (2023)", or the title. */
  cite: string;
  summary: string;
  points: { text: string; page: number | null; supports: number | null; stance: SourceStance }[];
};

export type OpenerRequest = {
  mode?: WritingMode;
  setup: SetupPayload;
  /** The writer's sources, most relevant points only. */
  sources?: SourceBrief[];
  draft: string;
  /** Text of the current paragraph up to the cursor. */
  beforeCursor: string;
  activeDirection: string | null;
  nextPoint: string | null;
  paragraphPlan?: CurrentPlan | null;
};
export type OpenerResponse = { openers: string[] };

export type DirectionKind = "claim" | "point" | "requirement" | "source";
export type NextRequest = {
  mode?: WritingMode;
  setup: SetupPayload;
  sources?: SourceBrief[];
  coverage: {
    uncoveredRequirements: string[];
    untouchedPoints: string[];
  };
  draft: string;
  currentParagraph: string;
  paragraphPlan?: CurrentPlan | null;
};
export type NextResponse = { directions: { text: string; kind: DirectionKind }[] };

export type CoverageStatus = "not_started" | "in_progress" | "covered";
export type CoverageRequest = {
  mode?: WritingMode;
  requirements: { id: string; text: string }[];
  skeleton: { thesis: string; points: string[] };
  /** What the writer has read, so citation requirements can be judged. */
  sources?: { label: string; cite: string; title: string }[];
  draft: string;
};
export type CoverageResponse = {
  requirements: { id: string; status: CoverageStatus }[];
  /** 0-based index into skeleton.points, or null. */
  currentPoint: number | null;
  nextPoint: number | null;
};

export type SetupRequest = { assignment: string };
export type SetupResponse = { requirements: string[]; wordTarget: number | null };

/** AI proofreading: paragraphs the writer has finished with, checked for mistakes. */
export type ProofreadRequest = {
  mode?: WritingMode;
  dialect: "us" | "uk" | "au" | "ca" | "in";
  paragraphs: string[];
};
export type ProofreadIssue = {
  /** 0-based index into `paragraphs`. */
  paragraph: number;
  /** Where in it, in UTF-16 units. */
  start: number;
  end: number;
  /** What to put there. */
  fix: string;
  /** Why, in a few words. */
  why: string;
  /** Plainly a mistake (safe to fix without asking), not a judgement call. */
  sure: boolean;
};
export type ProofreadResponse = { issues: ProofreadIssue[] };

/** Words the spelling check doesn't know: which are real? */
export type WordsRequest = {
  mode?: WritingMode;
  dialect: ProofreadRequest["dialect"];
  /** Each with a few of the words around it. */
  words: { word: string; near: string }[];
};
/** The real ones, as a dictionary would print them. */
export type WordsResponse = { real: string[] };

export type HealthResponse = {
  ok: true;
  mode: "live" | "mock";
  model: string;
  /** Set when the server also serves the built app (npm start). */
  app?: { pid: number; startedAt: number };
};

// ---------------------------------------------------------------- AI settings

/** Each job the model does; each can use its own model (Settings → AI). */
export const TASKS = [
  { id: "synonym", label: "Synonyms and antonyms", hint: "One word; has 2 s, so a fast model" },
  { id: "rephrase", label: "Rewording a phrase", hint: "Has 6 s" },
  { id: "opener", label: "Sentence openers", hint: "Has 3 s" },
  { id: "next", label: "What next", hint: "Has 4 s" },
  { id: "proofread", label: "Proofreading", hint: "In the background, when you turn it on" },
  { id: "coverage", label: "Requirement checking", hint: "In the background" },
  { id: "setup", label: "Reading the assignment", hint: "In the background" },
  { id: "source", label: "Reading sources", hint: "In the background; long documents" },
  { id: "chat", label: "Chat", hint: "Streams; reads every source" },
] as const;
export type AiTask = (typeof TASKS)[number]["id"];

export const DEFAULT_MODELS: Record<AiTask, string> = {
  synonym: "claude-haiku-5-5",
  rephrase: "claude-sonnet-5-5",
  opener: "claude-sonnet-5-5",
  next: "claude-sonnet-5-5",
  proofread: "claude-sonnet-5-5",
  coverage: "claude-sonnet-5-5",
  setup: "claude-sonnet-5-5",
  source: "claude-sonnet-5-5",
  chat: "claude-sonnet-5-5",
};

/** The models offered in the list; any other model id can be typed in. */
export const MODEL_CHOICES = [
  { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", note: "fastest, cheapest" },
  { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", note: "fast and smart" },
  { id: "claude-opus-5-5", label: "Claude Opus 5.5", note: "smartest, slower, costs more" },
  { id: "claude-fable-5-2", label: "Claude Fable 5.2", note: "always thinks first: slow" },
] as const;

export type AiSettings = {
  mode: "live" | "mock";
  /** Where the key in use came from. */
  keySource: "saved" | "env" | "none";
  /** The last 4 characters, e.g. "…a1B2". Never the key itself. */
  keyHint: string | null;
  /** AI_MODE=mock in the environment: no model is called even with a key. */
  forcedDemo: boolean;
  models: Record<AiTask, string>;
  configFile: string;
};
export type AiSettingsUpdate = {
  /** A new key; null removes the saved key. Left out: unchanged. */
  apiKey?: string | null;
  models?: Partial<Record<AiTask, string>>;
};
/** Result of checking a key (and the models) against the API. */
export type AiCheck = { ok: boolean; message: string };

/** Client give-up times, in milliseconds. The server stops slightly sooner. */
// ---------------------------------------------------------------- chat

/** One of the writer's sources, as the chat gets it: everything that was uploaded. */
export type ChatSource = {
  /** "S1", "S2"… in the order added, as elsewhere. */
  label: string;
  name: string;
  /** "Chen (2023)" once read; otherwise the file name. */
  cite: string;
  /** Full extracted text (empty for pictures). */
  text: string;
  media?: SourceMedia;
  digest?: SourceDigest;
};

export type ChatMessage = { role: "user" | "assistant"; content: string };

export type ChatRequest = {
  mode?: WritingMode;
  setup: { assignment: string; thesis: string; points: string[]; requirements: string[] };
  /** The paragraph-by-paragraph plan, in order. */
  plan?: ParagraphPlan[];
  /** Which paragraph (1-based) the cursor is in. */
  cursorParagraph?: number;
  /** Which paragraph of the plan (1-based) that is, when it's a different one. */
  cursorPlanned?: number;
  /** The whole draft as it is now. */
  draft: string;
  sources: ChatSource[];
  /** The conversation so far, ending with the writer's new message. */
  messages: ChatMessage[];
};

export const GIVE_UP_MS = {
  synonym: 2000,
  /** Sonnet rewording a phrase in context: a little slower than a word lookup. */
  rephrase: 6000,
  opener: 3000,
  next: 4000,
  proofread: 15000,
  words: 15000,
  coverage: 8000,
  setup: 8000,
  /** Reading a whole source runs in the background, so it gets much longer. */
  source: 120000,
  /** Stage one: the whole source, once. */
  "source-pool": 120000,
  /** Stage two: picks from the pool; a few thousand tokens. */
  "source-rank": 20000,
} as const;
export type Endpoint = keyof typeof GIVE_UP_MS;
