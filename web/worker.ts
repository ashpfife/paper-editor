// Inkling on the web: the same AI endpoints as the desktop app's own server,
// behind an account, plus the accounts and the papers kept with them. The app
// itself (dist-web/) is served by Cloudflare without coming through here.

import { Hono } from "hono";
import type { HealthResponse } from "../shared/api";
import { aiRoutes } from "../server/aiRoutes";
import { chatRoutes } from "../server/chat";
import * as config from "../server/config";
import { inkyRoutes } from "../server/inky";
import { accountRoutes, sameSite, signedIn, tidy, wordTag, type C, type Site } from "./accounts";
import { seal, unseal } from "./secret";
import { leftOf, meterOf } from "./spend";
import { syncRoutes } from "./sync";
import { countOf, usageRoutes } from "./usage";

const app = new Hono<Site>();
const mode = () => (config.ready() ? "live" : "mock") as "live" | "mock";

app.use("/api/*", async (c, next) => {
  await next();
  c.header("cache-control", "no-store");
  c.header("x-content-type-options", "nosniff");
});
app.use("/api/*", sameSite);
app.get("/api/site", (c) => c.json({ turnstile: c.env.TURNSTILE_SITE_KEY || null }));
accountRoutes(app);
syncRoutes(app);
usageRoutes(app);

// Everything below is the AI, with the settings of the account that asks.
app.use("/api/*", signedIn);
app.use("/api/*", async (c, next) => {
  const u = c.var.user;
  const env = c.env;
  const tag = await wordTag(env);
  const open = !!tag && u.word === tag;
  const kept = u.ai ? await unseal(env.SITE_SECRET, u.id, u.ai) : null;
  let changed = false;
  const store: config.Store = {
    data: config.clean(kept ? JSON.parse(kept) : {}),
    save: () => void (changed = true),
    env: (name) => (open && name === "ANTHROPIC_API_KEY" ? env.SHARED_ANTHROPIC_KEY : undefined),
    count: countOf(env.DB, c.executionCtx, u.id),
    ...(open ? { meter: meterOf(env, c.executionCtx, u.id) } : {}),
  };
  await config.withStore(store, next);
  if (changed) await env.DB.prepare("UPDATE users SET ai = ? WHERE id = ?").bind(await seal(env.SITE_SECRET, u.id, JSON.stringify(store.data)), u.id).run();
});

/** Whether a code word opens anything here, whether it's open for you, and what's left of your share. */
async function sharedFor(c: C) {
  const tag = await wordTag(c.env);
  const on = !!tag && c.var.user.word === tag;
  return { offered: !!tag, on, left: on ? await leftOf(c.env, c.var.user.id) : 0 };
}

app.get("/api/health", (c) => c.json<HealthResponse>({ ok: true, mode: mode(), model: "" }));
aiRoutes(app, { mode, forcedDemo: false, configFile: "", noCustom: true, shared: sharedFor });
chatRoutes(app, mode);
inkyRoutes(app, mode);
app.all("/api/*", (c) => c.json({ error: "not found" }, 404));

app.onError((err, c) => {
  console.error(JSON.stringify({ at: c.req.path, error: err.name, message: err.message }));
  return c.json({ error: "Something went wrong on Inkling's side. Try again in a minute." }, 500);
});

export default {
  fetch: app.fetch,
  scheduled: (_event, env, ctx) => ctx.waitUntil(tidy(env)),
} satisfies ExportedHandler<Env>;
