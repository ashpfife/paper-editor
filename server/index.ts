// Minimal JSON server. Holds the API key, stores nothing, logs no draft text.
// With SERVE_CLIENT=1 (npm start) it also serves the built app from dist/, so
// the whole thing runs on one port.

import "dotenv/config";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { Hono, type Context } from "hono";
import type { AiCheck, AiSettings, AiSettingsUpdate, HealthResponse } from "../shared/api";
import { TASKS } from "../shared/api";
import * as H from "./handlers";
import { getClient, LlmError, modelFor, warmUp } from "./llm";
import { folderRoutes, localOnly } from "./folders";
import { chatRoutes } from "./chat";
import * as config from "./config";

const forcedDemo = process.env.AI_MODE === "mock";
/** Demo mode when there's no key (or AI_MODE=mock). A key saved in Settings applies at once. */
const mode = (): H.Mode => (forcedDemo || !config.apiKey() ? "mock" : "live");
const port = Number(process.env.API_PORT ?? 8787);

const app = new Hono();

const startedAt = Date.now();
app.get("/api/health", (c) =>
  c.json<HealthResponse>({
    ok: true,
    mode: mode(),
    model: `${modelFor("synonym")} + ${modelFor("next")}`,
    // For the launcher: which copy this is, so an out-of-date one can be replaced.
    ...(serveClient ? { app: { pid: process.pid, startedAt } } : {}),
  }),
);

// ---- AI settings: the key and the model for each task (localhost only) ----
const aiSettings = (): AiSettings => ({
  mode: mode(),
  keySource: config.keySource(),
  keyHint: config.keyHint(),
  forcedDemo,
  models: config.allModels(),
  configFile: config.CONFIG_FILE,
});
app.use("/api/settings/*", localOnly);
app.post("/api/settings/get", (c) => c.json(aiSettings()));
app.post("/api/settings/set", async (c) => {
  let body: AiSettingsUpdate;
  try {
    body = (await c.req.json()) as AiSettingsUpdate;
  } catch {
    return c.json({ error: "bad json" }, 400);
  }
  if (body.apiKey !== undefined) {
    const key = body.apiKey?.trim() ?? null;
    if (key && (key.length < 20 || /\s/.test(key))) return c.json({ error: "That doesn't look like an API key." }, 400);
    config.setApiKey(key);
  }
  if (body.models) config.setModels(body.models);
  if (mode() === "live") warmUp();
  console.log(`${new Date().toISOString()} settings saved (key: ${config.keySource()})`);
  return c.json(aiSettings());
});
/** Checks the key, and that every chosen model exists, with free model lookups. */
app.post("/api/settings/check", async (c) => {
  if (!config.apiKey()) return c.json<AiCheck>({ ok: false, message: "No API key yet." });
  const models = [...new Set(TASKS.map((t) => modelFor(t.id)))];
  for (const m of models) {
    try {
      await getClient().models.retrieve(m, {}, { timeout: 10_000 });
    } catch (err) {
      const status = (err as { status?: number }).status;
      const message =
        status === 401
          ? "The API key was refused. Check it was copied whole, and that it hasn't been deleted."
          : status === 404
            ? `The model "${m}" wasn't found. Check its name, or pick one from the list.`
            : status === 403
              ? `This key can't use "${m}".`
              : "Couldn't reach Anthropic. Check your internet connection.";
      return c.json<AiCheck>({ ok: false, message });
    }
  }
  return c.json<AiCheck>({ ok: true, message: `The key works, and all ${models.length} model${models.length === 1 ? "" : "s"} are available.` });
});

type Handler<Req, Res> = (req: Req, mode: H.Mode, signal: AbortSignal) => Promise<Res>;

function route<Req, Res>(name: string, handler: Handler<Req, Res>) {
  app.post(`/api/${name}`, async (c: Context) => {
    const started = Date.now();
    let body: Req;
    try {
      body = (await c.req.json()) as Req;
    } catch {
      return c.json({ error: "bad json" }, 400);
    }
    // Cancelled by the client (typing, timeout) -> stop the model call too.
    const signal = c.req.raw.signal;
    try {
      const out = await handler(body, mode(), signal);
      log(name, 200, started);
      return c.json(out as object);
    } catch (err) {
      const status = err instanceof LlmError && err.kind === "timeout" ? 504 : err instanceof H.NoResult ? 204 : 502;
      const kind = err instanceof LlmError ? err.kind : err instanceof H.NoResult ? "no-result" : "error";
      log(name, status, started, `${kind}${err instanceof LlmError && err.kind === "api" ? ` ${err.message}` : ""}`);
      // Failures are silent for the writer: no body, no detail.
      return status === 204 ? c.body(null, 204) : c.json({ error: kind }, status);
    }
  });
}

/** Metadata only: endpoint, status and time. Never the request or the result. */
function log(name: string, status: number, started: number, note = "") {
  console.log(`${new Date().toISOString()} ${name} ${status} ${Date.now() - started}ms ${note}`.trim());
}

route("synonym", H.synonym);
route("rephrase", H.rephrase);
route("opener", H.opener);
route("next", H.next);
route("coverage", H.coverage);
route("proofread", H.proofread);
route("words", H.words);
route("setup", H.setup);
// The one-request reading; the app now reads in two stages (below). Kept for
// scripts/bench-sources.ts, which compares the two.
route("source", H.source);
route("source-pool", H.sourcePool);
route("source-rank", H.sourceRank);
folderRoutes(app);
chatRoutes(app, mode);

// ---- the built app (npm start) ----
const dist = process.env.PAPER_EDITOR_DIST || path.resolve(import.meta.dirname, "..", "dist");
const serveClient = process.env.SERVE_CLIENT === "1" && existsSync(path.join(dist, "index.html"));
if (serveClient) {
  // Files by their full path: the desktop app's dist/ (inside app.asar) can be
  // anywhere, not under the current folder.
  const types: Record<string, string> = {
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
    ".wasm": "application/wasm",
    ".map": "application/json",
    ".txt": "text/plain; charset=utf-8",
  };
  app.get("/*", async (c, next) => {
    let rel: string;
    try {
      rel = decodeURIComponent(c.req.path);
    } catch {
      return next();
    }
    const file = path.join(dist, rel);
    if (rel === "/" || !file.startsWith(dist + path.sep) || !existsSync(file) || !statSync(file).isFile()) return next();
    const type = types[path.extname(file).toLowerCase()] ?? "application/octet-stream";
    const cache = rel.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache";
    return c.body(readFileSync(file), 200, { "Content-Type": type, "Cache-Control": cache });
  });
  // Anything else is the app itself.
  const indexHtml = readFileSync(path.join(dist, "index.html"), "utf8");
  app.get("*", (c) => (c.req.path.startsWith("/api/") ? c.notFound() : c.html(indexHtml)));
}

serve({ fetch: app.fetch, port, hostname: "127.0.0.1" }, (info) => {
  const where = serveClient ? `Inkling is running at http://localhost:${info.port}` : `paper-editor server on http://127.0.0.1:${info.port}`;
  console.log(`${where}  mode=${mode()}`);
  if (mode() === "live") warmUp();
  else if (forcedDemo) console.log("AI_MODE=mock: results are canned, the model is not called.");
  else console.log("No API key yet: running in DEMO mode with canned results. Add your key in the app: | then , (Settings) → AI.");
});
