// The AI provider in use, its key, and the model for each task, as set on the
// Settings page. Each provider keeps its own key and models, so switching back
// brings them back. A key in .env is used when none is saved.
//
// Where it's all kept is a Store. On your own computer there's one, a file
// (server/configFile.ts). On the website each request has its own: the account
// it came from (web/ai.ts).

import { AsyncLocalStorage } from "node:async_hooks";
import { TASKS, type AiTask } from "../shared/api";
import type { Tokens } from "../shared/usage";
import { defaultModel, isProvider, PROVIDER_BY_ID, PROVIDERS, type ProviderId } from "../shared/providers";

type Models = Partial<Record<AiTask, string>>;
type Account = { apiKey?: string; models?: Models; baseUrl?: string };
/** Anthropic's key and models sit at the top, where versions before 0.5 kept them. */
export type Stored = Account & { provider?: ProviderId; others?: Partial<Record<ProviderId, Account>> };

export type { Tokens };
/** Counts what a shared key spends (web/spend.ts). */
export type Meter = {
  /** Sets the most this request could cost aside, or throws OverLimit. */
  open(model: string, input: number, output: number): Promise<{ close(used: Tokens): void }>;
  /** The models it can price, so the only ones it allows. */
  allows(model: string): boolean;
};
/** The shared key has no more to spend this month. */
export class OverLimit extends Error {}

export type Store = {
  data: Stored;
  save(data: Stored): void;
  /** A key from outside the settings: .env, or on the website the one a code word opens. */
  env(name: string): string | undefined;
  /** Set when `env` gives out a key that belongs to someone else. */
  meter?: Meter;
  /** Adds one call to the token counts. */
  count?(feature: AiTask, used: Tokens): void;
};
const perRequest = new AsyncLocalStorage<Store>();
let own: Store = { data: {}, save: () => {}, env: () => undefined };
const at = () => perRequest.getStore() ?? own;
/** The one store of a server that serves one person. */
export const useStore = (s: Store) => void (own = s);
/** Runs `fn`, and everything it starts, with one person's settings. */
export const withStore = <T>(s: Store, fn: () => T): T => perRequest.run(s, fn);

const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

function account(raw: Account | undefined): Account {
  const models: Models = {};
  for (const t of TASKS) {
    const m = text(raw?.models?.[t.id]);
    if (m) models[t.id] = m;
  }
  return { apiKey: text(raw?.apiKey), models, ...(text(raw?.baseUrl) ? { baseUrl: text(raw?.baseUrl) } : {}) };
}

/** Settings read back from wherever they were kept; nothing in them is trusted. */
export function clean(value: unknown): Stored {
  try {
    const raw = value as Stored;
    const others: Stored["others"] = {};
    for (const p of PROVIDERS) if (p.id !== "anthropic" && raw.others?.[p.id]) others[p.id] = account(raw.others[p.id]);
    return { ...account(raw), ...(isProvider(raw.provider) ? { provider: raw.provider } : {}), others };
  } catch {
    return {};
  }
}

const save = () => at().save(at().data);

export const provider = (): ProviderId => at().data.provider ?? "anthropic";
const accountOf = (p: ProviderId): Account => (p === "anthropic" ? at().data : (at().data.others?.[p] ?? {}));
function patch(p: ProviderId, a: Partial<Account>) {
  const s = at();
  if (p === "anthropic") s.data = { ...s.data, ...a };
  else s.data = { ...s.data, others: { ...s.data.others, [p]: { ...accountOf(p), ...a } } };
}

export function setProvider(p: ProviderId) {
  at().data = { ...at().data, provider: p };
  save();
}

/** The env models, for older .env files that set MODEL_FAST / MODEL_SMART (Anthropic only). */
function preset(p: ProviderId, task: AiTask): string {
  const usual = defaultModel(p, task);
  if (p !== "anthropic") return usual;
  return (usual === defaultModel(p, "synonym") ? at().env("MODEL_FAST") : at().env("MODEL_SMART")) || usual;
}

export function modelFor(task: AiTask, p = provider()): string {
  const chosen = accountOf(p).models?.[task];
  // Someone else's key only runs what it can be counted for.
  const meter = meterFor(p);
  return (chosen && (!meter || meter.allows(chosen)) && chosen) || preset(p, task);
}

export function allModels(): Record<AiTask, string> {
  return Object.fromEntries(TASKS.map((t) => [t.id, modelFor(t.id)])) as Record<AiTask, string>;
}

const envKey = (p: ProviderId) => {
  const name = PROVIDER_BY_ID[p].env;
  return name ? text(at().env(name)) : undefined;
};
/** Counts a call the model answered, whoever's key it was. */
export const count = (feature: AiTask, used: Tokens) => at().count?.(feature, used);
/** The meter, when the key in use is a shared one. */
export const meterFor = (p = provider()): Meter | undefined => (!accountOf(p).apiKey && envKey(p) ? at().meter : undefined);
export function apiKey(p = provider()): string | undefined {
  return accountOf(p).apiKey || envKey(p);
}

/** The provider's address; for "custom", the one the writer gave. */
export function baseUrl(p = provider()): string {
  return p === "custom" ? (accountOf(p).baseUrl ?? "") : PROVIDER_BY_ID[p].base;
}

/** Enough is set to ask a model: a key, or for a server of your own its address and a model. */
export function ready(): boolean {
  return provider() === "custom" ? !!baseUrl() && !!modelFor("chat") : !!apiKey();
}

export function keySource(): "saved" | "env" | "shared" | "none" {
  return accountOf(provider()).apiKey ? "saved" : envKey(provider()) ? (at().meter ? "shared" : "env") : "none";
}

/** The end of the key, so the writer can tell which one is in use. Never the key. */
export function keyHint(): string | null {
  const k = apiKey();
  return k && !meterFor() ? `…${k.slice(-4)}` : null;
}

/** The providers with a key (or an address) saved. */
export const withKeys = (): ProviderId[] => PROVIDERS.filter((p) => apiKey(p.id) || (p.id === "custom" && baseUrl("custom"))).map((p) => p.id);

export function setApiKey(key: string | null) {
  patch(provider(), { apiKey: key?.trim() || undefined });
  save();
}

/** http(s) addresses only; an ending slash, or the endpoint pasted with it, is dropped. Null: not an address. */
export function cleanBase(raw: string): string | null {
  try {
    const u = new URL(raw.trim());
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    return `${u.origin}${u.pathname.replace(/\/(chat\/completions|models)\/?$/, "").replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}
export function setBaseUrl(url: string | null) {
  patch("custom", { baseUrl: url || undefined });
  save();
}

/** A blank or default value clears the choice, so the default is used. */
export function setModels(models: Models) {
  const p = provider();
  const next = { ...accountOf(p).models };
  for (const t of TASKS) {
    if (!(t.id in models)) continue;
    const m = models[t.id]?.trim();
    if (!m || m === defaultModel(p, t.id)) delete next[t.id];
    else next[t.id] = m;
  }
  patch(p, { models: next });
  save();
}
