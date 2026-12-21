// Client side of the five endpoints. Every call gives up silently at its time
// limit and can be cancelled. A failure resolves to { ok: false }, never throws.

import {
  GIVE_UP_MS,
  type ChatRequest,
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

export type ApiResult<T> = { ok: true; data: T } | { ok: false; reason: "timeout" | "error" | "aborted" };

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
    if (!res.ok || res.status === 204) return { ok: false, reason: res.status === 504 ? "timeout" : "error" };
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
export const source = (req: SourceRequest, signal?: AbortSignal) => post<SourceResponse>("source", req, signal);
/** Reading, stage one: the whole source, once. */
export const sourcePool = (req: SourcePoolRequest, signal?: AbortSignal) => post<SourcePoolResponse>("source-pool", req, signal);
/** Reading, stage two: the pool's best passages for this thesis. */
export const sourceRank = (req: SourceRankRequest, signal?: AbortSignal) => post<SourceRankResponse>("source-rank", req, signal);

// ---- chat (streams the reply as plain text)

/**
 * Sends the conversation and calls `onText` with each piece of the reply as it
 * arrives. Resolves when the reply ends; never throws.
 */
export async function chat(
  req: ChatRequest,
  onText: (piece: string) => void,
  signal: AbortSignal,
): Promise<"done" | "error" | "aborted"> {
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(req),
      signal,
    });
    if (!res.ok || !res.body) return "error";
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      onText(dec.decode(value, { stream: true }));
    }
    return "done";
  } catch {
    return signal.aborted ? "aborted" : "error";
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
  return r.ok ? { files: data.files as FolderFile[] } : { error: String(data.error) };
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
