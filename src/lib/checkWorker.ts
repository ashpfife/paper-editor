// The spelling and grammar checker (Harper) in its own thread, so typing never
// waits for it. It runs on this computer: nothing you write is sent anywhere.
// Messages in: init (dialect, words), words (the dictionary), lint (text).

/// <reference lib="webworker" />
import { Dialect, LocalLinter } from "harper.js";
import { binary } from "harper.js/binary";
import type { CheckRequest, CheckResponse, RawIssue } from "./checkTypes";

const DIALECTS: Record<string, Dialect> = {
  us: Dialect.American,
  uk: Dialect.British,
  au: Dialect.Australian,
  ca: Dialect.Canadian,
  in: Dialect.Indian,
};

let linter: LocalLinter | null = null;

const post = (m: CheckResponse) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(m);

self.onmessage = async (e: MessageEvent<CheckRequest>) => {
  const msg = e.data;
  try {
    switch (msg.type) {
      case "init": {
        linter = new LocalLinter({ binary, dialect: DIALECTS[msg.dialect] ?? Dialect.American });
        await linter.setup();
        if (msg.words.length) await linter.importWords(msg.words);
        post({ id: msg.id, ok: true });
        break;
      }
      case "dialect":
        await linter!.setDialect(DIALECTS[msg.dialect] ?? Dialect.American);
        post({ id: msg.id, ok: true });
        break;
      case "words":
        await linter!.clearWords();
        if (msg.words.length) await linter!.importWords(msg.words);
        post({ id: msg.id, ok: true });
        break;
      case "lint": {
        const lints = await linter!.lint(msg.text, { language: "plaintext" });
        const issues: RawIssue[] = lints.map((l) => {
          const span = l.span();
          const out: RawIssue = {
            start: span.start,
            end: span.end,
            kind: l.lint_kind(),
            title: l.lint_kind_pretty(),
            message: l.message(),
            fixes: l.suggestions().map((s) => {
              const k = s.kind();
              return { kind: k === 1 ? "remove" : k === 2 ? "insert" : "replace", text: s.get_replacement_text() };
            }),
          };
          l.free();
          return out;
        });
        post({ id: msg.id, issues });
        break;
      }
    }
  } catch (err) {
    post({ id: msg.id, error: String((err as Error)?.message ?? err) });
  }
};
