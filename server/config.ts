// The API key and the model for each task, as set on the Settings page.
// Saved in a file in the user's home folder (never in the project, so it
// can't be committed, and it survives downloading a new version). The key
// in .env / ANTHROPIC_API_KEY is used when none is saved.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { DEFAULT_MODELS, TASKS, type AiTask } from "../shared/api";

export const CONFIG_FILE = process.env.PAPER_EDITOR_CONFIG || path.join(homedir(), ".paper-editor", "settings.json");

type Stored = { apiKey?: string; models?: Partial<Record<AiTask, string>> };

let stored: Stored = load();

function load(): Stored {
  try {
    const raw = JSON.parse(readFileSync(CONFIG_FILE, "utf8")) as Stored;
    const models: Partial<Record<AiTask, string>> = {};
    for (const t of TASKS) {
      const m = raw.models?.[t.id];
      if (typeof m === "string" && m.trim()) models[t.id] = m.trim();
    }
    return { apiKey: typeof raw.apiKey === "string" && raw.apiKey.trim() ? raw.apiKey.trim() : undefined, models };
  } catch {
    return {};
  }
}

function save() {
  mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
  // Owner-only where the system supports it (not Windows, which uses ACLs).
  writeFileSync(CONFIG_FILE, JSON.stringify(stored, null, 2), { mode: 0o600 });
}

/** The env models, for older .env files that set MODEL_FAST / MODEL_SMART. */
function envDefault(task: AiTask): string {
  const fast = process.env.MODEL_FAST;
  const smart = process.env.MODEL_SMART;
  const isFast = DEFAULT_MODELS[task] === DEFAULT_MODELS.synonym;
  return (isFast ? fast : smart) || DEFAULT_MODELS[task];
}

export function modelFor(task: AiTask): string {
  return stored.models?.[task] || envDefault(task);
}

export function allModels(): Record<AiTask, string> {
  return Object.fromEntries(TASKS.map((t) => [t.id, modelFor(t.id)])) as Record<AiTask, string>;
}

export function apiKey(): string | undefined {
  return stored.apiKey || process.env.ANTHROPIC_API_KEY?.trim() || undefined;
}

export function keySource(): "saved" | "env" | "none" {
  return stored.apiKey ? "saved" : process.env.ANTHROPIC_API_KEY?.trim() ? "env" : "none";
}

/** The end of the key, so the writer can tell which one is in use. Never the key. */
export function keyHint(): string | null {
  const k = apiKey();
  return k ? `…${k.slice(-4)}` : null;
}

export function setApiKey(key: string | null) {
  stored = { ...stored, apiKey: key?.trim() || undefined };
  save();
}

/** A blank or default value clears the choice, so the default is used. */
export function setModels(models: Partial<Record<AiTask, string>>) {
  const next = { ...stored.models };
  for (const t of TASKS) {
    if (!(t.id in models)) continue;
    const m = models[t.id]?.trim();
    if (!m || m === DEFAULT_MODELS[t.id]) delete next[t.id];
    else next[t.id] = m;
  }
  stored = { ...stored, models: next };
  save();
}

export function reloadConfig() {
  stored = load();
}
