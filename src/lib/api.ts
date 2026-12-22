// Client side of the five endpoints. Every call gives up silently at its time
// limit and can be cancelled. A failure resolves to { ok: false }, never throws.

import {
  GIVE_UP_MS,
  type ChatCall,
  type ChatEvent,
  type ChatRequest,
  type InkyRequest,
  type CoverageRequest,
  type CoverageResponse,
  type Endpoint,
  type HealthResponse,
  type NextRequest,
  type NextResponse,
  type OpenerRequest,
  type OpenerResponse,
  type ProofreadRequest,
  type ProofreadResponse,
  type WordsRequest,
  type WordsResponse,
  type SetupRequest,
  type SetupResponse,
  type PlanRequest,
  type PlanResponse,
  type SourceRequest,
  type SourceResponse,
  type SourcePoolRequest,
  type SourcePoolResponse,
  type SourceRankRequest,
  type SourceRankResponse,
  type SynonymRequest,
  type SynonymResponse,
  type RephraseRequest,
  type RephraseResponse,
  type AiSettings,
  type AiSettingsUpdate,
  type AiCheck,
} from "../../shared/api";

export type ApiResult<T> = { ok: true; data: T } | { ok: false; reason: "timeout" | "error" | "aborted" | "pdf" };

async function post<T>(endpoint: Endpoint, body: unknown, signal?: AbortSignal): Promise<ApiResult<T>> {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, GIVE_UP_MS[endpoint]);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const res = await fetch(`/api/${endpoint}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    if (!res.ok || res.status === 204) return { ok: false, reason: res.status === 504 ? "timeout" : res.status === 415 ? "pdf" : "error" };
    return { ok: true, data: (await res.json()) as T };
  } catch {
    if (timedOut) return { ok: false, reason: "timeout" };
    if (signal?.aborted) return { ok: false, reason: "aborted" };
    return { ok: false, reason: "error" };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

const synonymCache = new Map<string, string[]>();

export async function synonyms(req: SynonymRequest, signal?: AbortSignal): Promise<ApiResult<SynonymResponse>> {
  const key = JSON.stringify([req.target.toLowerCase(), req.sentence, req.relation, req.intensity]);
  const hit = synonymCache.get(key);
  if (hit) return { ok: true, data: { options: hit } };
  const r = await post<SynonymResponse>("synonym", req, signal);
  if (r.ok && r.data.options.length) synonymCache.set(key, r.data.options);
  return r;
}

const rephraseCache = new Map<string, string[]>();

export async function rephrase(req: RephraseRequest, signal?: AbortSignal): Promise<ApiResult<RephraseResponse>> {
  const key = JSON.stringify([req.target, req.sentence, req.intensity, req.paragraphPlan?.goal ?? ""]);
  const hit = rephraseCache.get(key);
  if (hit) return { ok: true, data: { options: hit } };
  const r = await post<RephraseResponse>("rephrase", req, signal);
  if (r.ok && r.data.options.length) rephraseCache.set(key, r.data.options);
  return r;
}

export const opener = (req: OpenerRequest, signal?: AbortSignal) => post<OpenerResponse>("opener", req, signal);
export const next = (req: NextRequest, signal?: AbortSignal) => post<NextResponse>("next", req, signal);
export const coverage = (req: CoverageRequest, signal?: AbortSignal) => post<CoverageResponse>("coverage", req, signal);
/** Mistakes in finished paragraphs, when the writer has turned AI proofreading on. */
export const words = (req: WordsRequest, signal?: AbortSignal) => post<WordsResponse>("words", req, signal);
export const proofread = (req: ProofreadRequest, signal?: AbortSignal) => post<ProofreadResponse>("proofread", req, signal);
export const setup = (req: SetupRequest, signal?: AbortSignal) => post<SetupResponse>("setup", req, signal);
/** Sorts a plan in any form into the paper's fields. */
export const plan = (req: PlanRequest, signal?: AbortSignal) => post<PlanResponse>("plan", req, signal);
export const source = (req: SourceRequest, signal?: AbortSignal) => post<SourceResponse>("source", req, signal);
/** Reading, stage one: the whole source, once. */
export const sourcePool = (req: SourcePoolRequest, signal?: AbortSignal) => post<SourcePoolResponse>("source-pool", req, signal);
/** Reading, stage two: the pool's best passages for this thesis. */
export const sourceRank = (req: SourceRankRequest, signal?: AbortSignal) => post<SourceRankResponse>("source-rank", req, signal);

// ---- chat (streams the reply, one event a line)

export type ChatOutcome =
  | { kind: "done" }
  | { kind: "aborted" }
  /** `why` is for the writer. */
  | { kind: "error"; why: string }
  | { kind: "calls"; content: unknown[]; calls: ChatCall[] };

const NO_SERVER =
  import.meta.env.MODE === "site"
    ? "Couldn't reach the model. Check your connection, then try again."
    : "Couldn't reach the model. Check that Inkling's server is running, then try again.";

/** Sends the conversation and passes on the reply as it arrives. Never throws. */
export async function chat(req: ChatRequest | InkyRequest, on: { text(piece: string): void; tool(name: string): void }, signal: AbortSignal, to: "chat" | "inky" = "chat"): Promise<ChatOutcome> {
  let outcome: ChatOutcome = { kind: "done" };
  const take = (line: string) => {
    if (!line.trim()) return;
    const e = JSON.parse(line) as ChatEvent;
    if (e.t === "text") on.text(e.v);
    else if (e.t === "tool") on.tool(e.name);
    else if (e.t === "calls") outcome = { kind: "calls", content: e.content, calls: e.calls };
    else outcome = { kind: "error", why: e.v };
  };
  try {
    const res = await fetch(`/api/${to}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(req),
      signal,
    });
    if (!res.ok || !res.body) return { kind: "error", why: NO_SERVER };
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let rest = "";
    for (;;) {
      const { done, value } = await reader.read();
      rest += dec.decode(value, { stream: !done });
      const lines = rest.split("\n");
      rest = lines.pop()!;
      lines.forEach(take);
      if (done) break;
    }
    take(rest);
    return outcome;
  } catch {
    return signal.aborted ? { kind: "aborted" } : { kind: "error", why: NO_SERVER };
  }
}

// ---- sources folder (local disk, through the app's own server)

export type FolderFile = { name: string; size: number; mtimeMs: number };

async function folderPost(route: string, body: unknown): Promise<Response | null> {
  try {
    return await fetch(`/api/folder/${route}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(route === "file" ? 60_000 : 5_000),
    });
  } catch {
    return null;
  }
}

/** Where new papers' folders go by default, or null if the server is down. */
export async function folderRoot(): Promise<string | null> {
  const r = await folderPost("default", {});
  return r?.ok ? ((await r.json()) as { root: string }).root : null;
}

/** `create` makes the folder if it's missing; otherwise a missing folder is an error. */
export async function listFolder(path: string, create = false): Promise<{ files: FolderFile[] } | { error: string }> {
  const r = await folderPost("list", { path, create });
  if (!r) return { error: "The app's server isn't running." };
  const data = await r.json().catch(() => ({ error: "The folder couldn't be listed." }));
  // A reply cut short (the page reloading) has no files in it: not an empty folder.
  return r.ok && Array.isArray(data.files) ? { files: data.files as FolderFile[] } : { error: String(data.error) };
}

export async function folderFile(path: string, f: FolderFile): Promise<File | null> {
  const r = await folderPost("file", { path, name: f.name });
  if (!r?.ok) return null;
  return new File([await r.blob()], f.name, { lastModified: f.mtimeMs });
}

export async function openFolder(path: string): Promise<boolean> {
  return !!(await folderPost("open", { path }))?.ok;
}

export async function health(): Promise<HealthResponse | null> {
  try {
    const res = await fetch("/api/health", { signal: AbortSignal.timeout(2000) });
    return res.ok ? ((await res.json()) as HealthResponse) : null;
  } catch {
    return null;
  }
}

// ---- AI settings (the key and the model for each task) ----

async function settingsCall<T>(what: "get" | "set" | "check", body: unknown = {}): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  try {
    const res = await fetch(`/api/settings/${what}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(what === "check" ? 45_000 : 8000),
    });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) return { ok: false, error: data.error ?? `The server said ${res.status}.` };
    return { ok: true, data };
  } catch {
    return { ok: false, error: "The app's server isn't running. Start it again and reload this page." };
  }
}
export const getAiSettings = () => settingsCall<AiSettings>("get");
export const setAiSettings = (u: AiSettingsUpdate) => settingsCall<AiSettings>("set", u);
export const checkAiSettings = () => settingsCall<AiCheck>("check");
