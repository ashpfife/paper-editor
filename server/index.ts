// Minimal JSON server. Holds the API key, stores nothing, logs no draft text.
// With SERVE_CLIENT=1 (npm start) it also serves the built app from dist/, so
// the whole thing runs on one port.

import "dotenv/config";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import type { HealthResponse } from "../shared/api";
import type * as H from "./handlers";
import { modelFor, warmUp } from "./llm";
import { aiRoutes } from "./aiRoutes";
import { accountRoutes, way } from "./account";
import { usageBook } from "./usage";
import { inkyRoutes } from "./inky";
import { folderRoutes, localOnly } from "./folders";
import { chatRoutes } from "./chat";
import * as config from "./config";
import { CONFIG_FILE, fileStore } from "./configFile";

const usage = usageBook();
config.useStore({ ...fileStore(), count: usage.count });

const forcedDemo = process.env.AI_MODE === "mock";
/** Demo mode when there's no key (or AI_MODE=mock). A key saved in Settings applies at once. */
const mode = (): H.Mode => (forcedDemo || !config.ready() ? "mock" : "live");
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

app.use("/api/settings/*", localOnly);
app.use("/api/account/*", localOnly);
app.use("/api/sync/*", localOnly);
app.use("/api/usage/*", localOnly);
aiRoutes(app, { mode, forcedDemo, configFile: CONFIG_FILE, onSaved: () => mode() === "live" && warmUp() });
accountRoutes(app, usage);
usage.routes(app, way);
folderRoutes(app);
chatRoutes(app, mode);
inkyRoutes(app, mode);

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
