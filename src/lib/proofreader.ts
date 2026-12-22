// The page's side of AI proofreading: sends paragraphs to be read, and
// remembers each answer (by the paragraph's exact text, across restarts), so
// nothing is sent twice. Nothing is sent at all unless the writer turns it on.

import type { ProofreadIssue, ProofreadRequest, WordsRequest } from "../../shared/api";
import * as api from "./api";

export type AiCheck = "off" | "suggest" | "fix";
export const AI_CHECKS: { id: AiCheck; label: string }[] = [
  { id: "off", label: "Off" },
  { id: "suggest", label: "Suggest fixes" },
  { id: "fix", label: "Fix clear mistakes, suggest the rest" },
];

const KEY = "inkling.proofread";
const ASKED_KEY = "inkling.words-asked";
const MAX = 1500;
const RETRY_MS = 60_000;

export type ProofScope = Pick<ProofreadRequest, "mode" | "dialect"> & { ai: string };

/** A short name for a text (cyrb53). */
function hash(s: string): string {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

class Proofreader {
  private cache = new Map<string, ProofreadIssue[]>();
  /** Words that have been looked up, whatever the answer was. */
  private words = new Set<string>();
  private listeners = new Set<() => void>();
  private retryAt = 0;
  status: "idle" | "reading" | "failed" = "idle";

  constructor() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
      if (Array.isArray(v)) this.cache = new Map(v);
      const w = JSON.parse(localStorage.getItem(ASKED_KEY) ?? "[]");
      if (Array.isArray(w)) this.words = new Set(w);
    } catch {
      /* start afresh */
    }
  }

  subscribe(fn: () => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  private set(status: Proofreader["status"]) {
    if (status === this.status) return;
    this.status = status;
    this.listeners.forEach((f) => f());
  }
  private key = (text: string, s: ProofScope) => hash([s.ai, s.dialect, s.mode ?? "essay", text].join("\u0000"));

  /** What was found in a paragraph, or null if it hasn't been read. */
  peek(text: string, scope: ProofScope): ProofreadIssue[] | null {
    return this.cache.get(this.key(text, scope)) ?? null;
  }

  /** How long to leave it after a failure, in ms. */
  get wait() {
    return Math.max(0, this.retryAt - Date.now());
  }

  private wordKey = (word: string, s: ProofScope) => [s.ai, s.dialect, word].join(" ");
  /** Whether a word has been looked up already. */
  asked(word: string, scope: ProofScope): boolean {
    return this.words.has(this.wordKey(word, scope));
  }

  /** Which of the words the spelling check doesn't know are real; null if there was no answer. */
  async judge(words: WordsRequest["words"], scope: ProofScope, signal: AbortSignal): Promise<string[] | null> {
    this.set("reading");
    const r = await api.words({ mode: scope.mode, dialect: scope.dialect, words }, signal);
    if (!r.ok) {
      this.failed(r.reason);
      return null;
    }
    words.forEach((w) => this.words.add(this.wordKey(w.word, scope)));
    try {
      localStorage.setItem(ASKED_KEY, JSON.stringify([...this.words].slice(-3000)));
    } catch {
      /* full: remembered until the app closes */
    }
    this.retryAt = 0;
    this.set("idle");
    return r.data.real;
  }

  private failed(reason: "timeout" | "error" | "aborted" | "pdf") {
    if (reason === "aborted") return this.set("idle");
    this.retryAt = Date.now() + RETRY_MS;
    this.set("failed");
  }

  async read(paragraphs: string[], scope: ProofScope, signal: AbortSignal): Promise<boolean> {
    this.set("reading");
    const r = await api.proofread({ mode: scope.mode, dialect: scope.dialect, paragraphs }, signal);
    if (!r.ok) {
      this.failed(r.reason);
      return false;
    }
    paragraphs.forEach((t, i) => this.cache.set(this.key(t, scope), r.data.issues.filter((x) => x.paragraph === i)));
    while (this.cache.size > MAX) this.cache.delete(this.cache.keys().next().value!);
    try {
      localStorage.setItem(KEY, JSON.stringify([...this.cache]));
    } catch {
      /* full: it's still remembered until the app closes */
    }
    this.retryAt = 0;
    this.set("idle");
    return true;
  }
}

export const proofreader = new Proofreader();
