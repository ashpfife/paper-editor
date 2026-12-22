// The AI's settings and its quick endpoints, the same on your own computer
// (server/index.ts) and on the website (web/worker.ts).

import type { Context, Hono } from "hono";
import type { AiCheck, AiSettings, AiSettingsUpdate } from "../shared/api";
import { TASKS } from "../shared/api";
import { isProvider, PROVIDER_BY_ID } from "../shared/providers";
import * as config from "./config";
import * as H from "./handlers";
import { getClient, LlmError, modelFor } from "./llm";
import { HttpError, listModels } from "./wire";

export type AiOptions = {
  mode: () => H.Mode;
  forcedDemo: boolean;
  /** Where the settings are kept, to show; empty on the website. */
  configFile: string;
  /** The website: a server on your own computer can't be reached from it. */
  noCustom?: boolean;
  /** The website: the code word's allowance. */
  shared?: (c: Context<any>) => Promise<AiSettings["shared"]>;
  onSaved?: () => void;
};

export function aiRoutes(app: Hono<any>, o: AiOptions) {
  const { mode } = o;
  // ---- AI settings: the key and the model for each task (localhost only) ----
  const aiSettings = async (c: Context<any>): Promise<AiSettings> => ({
    mode: mode(),
    provider: config.provider(),
    withKeys: config.withKeys(),
    baseUrl: config.baseUrl(),
    keySource: config.keySource(),
    keyHint: config.keyHint(),
    forcedDemo: o.forcedDemo,
    models: config.allModels(),
    configFile: o.configFile,
    ...(o.shared ? { shared: await o.shared(c) } : {}),
  });
  app.post("/api/settings/get", async (c) => c.json(await aiSettings(c)));
  app.post("/api/settings/set", async (c) => {
    let body: AiSettingsUpdate;
    try {
      body = (await c.req.json()) as AiSettingsUpdate;
    } catch {
      return c.json({ error: "bad json" }, 400);
    }
    if (body.provider !== undefined) {
      if (!isProvider(body.provider) || (body.provider === "custom" && o.noCustom)) return c.json({ error: "Inkling doesn't know that provider." }, 400);
      config.setProvider(body.provider);
    }
    if (body.baseUrl !== undefined && config.provider() === "custom") {
      const url = body.baseUrl.trim() ? config.cleanBase(body.baseUrl) : "";
      if (url === null) return c.json({ error: "That isn't a web address. It should look like http://localhost:11434/v1" }, 400);
      config.setBaseUrl(url);
    }
    if (body.apiKey !== undefined) {
      const key = body.apiKey?.trim() ?? null;
      if (key && ((key.length < 20 && config.provider() !== "custom") || /\s/.test(key))) return c.json({ error: "That doesn't look like an API key." }, 400);
      config.setApiKey(key);
    }
    if (body.models) config.setModels(body.models);
    o.onSaved?.();
    console.log(`${new Date().toISOString()} settings saved (key: ${config.keySource()})`);
    return c.json(await aiSettings(c));
  });
  /** Checks the key, and that every chosen model exists, with free model lookups. */
  app.post("/api/settings/check", async (c) => {
    const p = PROVIDER_BY_ID[config.provider()];
    if (p.id === "custom" && !config.baseUrl()) return c.json<AiCheck>({ ok: false, message: "No address yet." });
    if (p.id !== "custom" && !config.apiKey()) return c.json<AiCheck>({ ok: false, message: "No API key yet." });
    if (p.wire !== "anthropic") return c.json<AiCheck>(await checkOther());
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
        const status = err instanceof LlmError && err.kind === "timeout" ? 504 : err instanceof LlmError && err.kind === "pdf" ? 415 : err instanceof LlmError && err.kind === "limit" ? 429 : err instanceof H.NoResult ? 204 : 502;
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
  route("plan", H.plan);
  // The one-request reading; the app now reads in two stages (below). Kept for
  // scripts/bench-sources.ts, which compares the two.
  route("source", H.source);
  route("source-pool", H.sourcePool);
  route("source-rank", H.sourceRank);
}

type Handler<Req, Res> = (req: Req, mode: H.Mode, signal: AbortSignal) => Promise<Res>;

/** The other providers: their list of models proves the key, and shows whether the chosen ones are there. */
async function checkOther(): Promise<AiCheck> {
  const p = PROVIDER_BY_ID[config.provider()];
  const who = p.id === "custom" ? "That address" : p.id === "openrouter" ? "OpenRouter" : p.company;
  const chosen = [...new Set(TASKS.map((t) => modelFor(t.id)))].filter(Boolean);
  if (!chosen.length) return { ok: false, message: "Now give the name of the model to use." };
  try {
    const all = await listModels({ provider: p, base: config.baseUrl(), key: config.apiKey() }, AbortSignal.timeout(10_000));
    const missing = all?.length ? chosen.filter((m) => !all.includes(m)) : [];
    if (missing.length) return { ok: false, message: `The key works, but ${who} doesn't list ${missing.map((m) => `"${m}"`).join(" or ")}. Pick another model, or check the name.` };
    return { ok: true, message: p.id === "custom" ? "Connected, and the model is there." : `The key works, and ${chosen.length === 1 ? "the model is" : `all ${chosen.length} models are`} available.` };
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 0;
    if (status === 401 || status === 403) return { ok: false, message: "The API key was refused. Check it was copied whole, and that it hasn't been deleted." };
    if (status === 402) return { ok: false, message: "The key works, but the account is out of credit." };
    if (status === 429) return { ok: false, message: "The account has reached its limit for now. Try again in a minute." };
    if (p.id === "custom") return { ok: false, message: status ? `That address answered with an error (${status}). It usually ends in /v1.` : "Nothing answered at that address. Is the server running?" };
    return { ok: false, message: status ? `${who} answered with an error (${status}). Try again in a minute.` : `Couldn't reach ${who}. Check your internet connection.` };
  }
}
