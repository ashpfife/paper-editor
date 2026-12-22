// Where the AI settings are kept on your own computer: a file in your home folder
// (never in the project, so it can't be committed, and it survives downloading a
// new version).

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { clean, type Stored, type Store } from "./config";

export const CONFIG_FILE = process.env.PAPER_EDITOR_CONFIG || path.join(homedir(), ".paper-editor", "settings.json");

export function readJson(file: string): unknown {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return {};
  }
}

export function writeJson(file: string, value: unknown) {
  mkdirSync(path.dirname(file), { recursive: true });
  // Owner-only where the system supports it (not Windows, which uses ACLs).
  writeFileSync(file, JSON.stringify(value, null, 2), { mode: 0o600 });
}

export const fileStore = (): Store => ({
  data: clean(readJson(CONFIG_FILE)),
  save: (data: Stored) => writeJson(CONFIG_FILE, data),
  env: (name) => process.env[name],
});
