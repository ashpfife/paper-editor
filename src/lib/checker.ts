// The page's side of the spelling and grammar checker: starts the worker the
// first time it's needed, remembers results per paragraph (so only what you
// change is checked again) and keeps your dictionary.

import type { CheckRequest, CheckResponse, Dialect, RawIssue } from "./checkTypes";

const DICT_KEY = "inkling.dictionary";
/** Which of the dictionary's words the AI put there, and which the writer took out (never put back for them). */
const AI_KEY = "inkling.dictionary-ai";
const OUT_KEY = "inkling.dictionary-out";
const CACHE_MAX = 2000;

export type CheckStatus = "off" | "loading" | "ready" | "failed";

export function loadDictionary(key = DICT_KEY): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(v) ? v.filter((w): w is string => typeof w === "string") : [];
  } catch {
    return [];
  }
}

type Pending = { resolve: (r: CheckResponse) => void };
type Req = CheckRequest extends infer R ? (R extends { id: number } ? Omit<R, "id"> : never) : never;

class Checker {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, Pending>();
  private ready: Promise<boolean> | null = null;
  private cache = new Map<string, RawIssue[]>();
  private listeners = new Set<() => void>();
  status: CheckStatus = "off";
  dialect: Dialect = "us";
  words: string[] = loadDictionary();
  aiWords = new Set(loadDictionary(AI_KEY));
  private out = new Set(loadDictionary(OUT_KEY));

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  private emit() {
    this.listeners.forEach((f) => f());
  }
  private setStatus(s: CheckStatus) {
    this.status = s;
    this.emit();
  }

  private send(req: Req): Promise<CheckResponse> {
    const id = ++this.seq;
    return new Promise((resolve) => {
      this.pending.set(id, { resolve });
      this.worker!.postMessage({ ...req, id } as CheckRequest);
    });
  }

  /** Starts the checker (once). Resolves false if it can't run here. */
  start(dialect: Dialect): Promise<boolean> {
    if (this.ready) {
      if (dialect !== this.dialect) void this.setDialect(dialect);
      return this.ready;
    }
    this.dialect = dialect;
    this.setStatus("loading");
    this.ready = (async () => {
      try {
        this.worker = new Worker(new URL("./checkWorker.ts", import.meta.url), { type: "module", name: "inkling-check" });
        this.worker.onmessage = (e: MessageEvent<CheckResponse>) => {
          const p = this.pending.get(e.data.id);
          if (!p) return;
          this.pending.delete(e.data.id);
          p.resolve(e.data);
        };
        this.worker.onerror = () => this.fail();
        const r = await this.send({ type: "init", dialect, words: this.words });
        if (r.error) throw new Error(r.error);
        this.setStatus("ready");
        return true;
      } catch {
        this.fail();
        return false;
      }
    })();
    return this.ready;
  }

  private fail() {
    this.pending.forEach((p, id) => p.resolve({ id, error: "stopped" }));
    this.pending.clear();
    this.worker?.terminate();
    this.worker = null;
    this.setStatus("failed");
  }

  async setDialect(d: Dialect) {
    if (d === this.dialect) return;
    this.dialect = d;
    this.cache.clear();
    if (this.status !== "ready") return;
    await this.send({ type: "dialect", dialect: d });
    this.emit();
  }

  /** The problems in one paragraph's text. */
  async lint(text: string): Promise<RawIssue[]> {
    if (!text.trim()) return [];
    const hit = this.cache.get(text);
    if (hit) return hit;
    if (this.status !== "ready") return [];
    const r = await this.send({ type: "lint", text });
    const issues = r.issues ?? [];
    if (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(text, issues);
    return issues;
  }

  /** A cached answer, without asking the worker (null if not checked yet). */
  peek(text: string): RawIssue[] | null {
    if (!text.trim()) return [];
    return this.cache.get(text) ?? null;
  }

  async setWords(words: string[]) {
    this.words = [...new Set(words.map((w) => w.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    localStorage.setItem(DICT_KEY, JSON.stringify(this.words));
    this.cache.clear();
    if (this.status === "ready") await this.send({ type: "words", words: this.words });
    this.emit();
  }

  private saveMarks() {
    localStorage.setItem(AI_KEY, JSON.stringify([...this.aiWords]));
    localStorage.setItem(OUT_KEY, JSON.stringify([...this.out].slice(-2000)));
  }

  /** In your dictionary, as it stands or without a sentence's first capital. */
  has(word: string) {
    return this.words.includes(word) || this.words.includes(word.toLowerCase());
  }

  addWord(word: string) {
    this.aiWords.delete(word);
    this.out.delete(word.toLowerCase());
    this.saveMarks();
    return this.setWords([...this.words, word]);
  }
  /** Words the AI vouches for. Returns the ones that were new. */
  addFound(words: string[]): string[] {
    const add = words.filter((w) => !this.has(w) && !this.wasRemoved(w));
    if (!add.length) return [];
    add.forEach((w) => this.aiWords.add(w));
    this.saveMarks();
    void this.setWords([...this.words, ...add]);
    return add;
  }
  wasRemoved(word: string) {
    return this.out.has(word.toLowerCase());
  }
  removeWords(words: string[]) {
    words.forEach((w) => {
      this.aiWords.delete(w);
      this.out.add(w.toLowerCase());
    });
    this.saveMarks();
    return this.setWords(this.words.filter((w) => !words.includes(w)));
  }
}

export const checker = new Checker();
