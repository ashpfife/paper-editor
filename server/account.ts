// Signing in to the website from the desktop app, so papers are in both. The
// app's own page only ever talks to this server; this passes its account and
// paper requests on, with the token that stands for being signed in. The token
// is kept in a file next to the AI settings. Nothing here runs unless you sign in.

import type { Context, Hono } from "hono";
import path from "node:path";
import type { AccountInfo } from "../shared/account";
import { CONFIG_FILE, readJson, writeJson } from "./configFile";
import type { usageBook, Way } from "./usage";

const SITE = (process.env.INKLING_SITE || "https://inkling.asherpfeifer.com").replace(/\/+$/, "");
const FILE = path.join(path.dirname(CONFIG_FILE), "account.json");

type Saved = { token?: string; account?: AccountInfo };
let saved = readJson(FILE) as Saved;
const keep = (s: Saved) => {
  saved = s;
  writeJson(FILE, s);
};

async function ask(where: string, body: BodyInit, token = saved.token): Promise<Response> {
  return fetch(SITE + where, {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body,
    redirect: "error",
    signal: AbortSignal.timeout(120_000),
  });
}
const offline = (c: Context) => c.json({ error: "Inkling couldn't reach inkling.asherpfeifer.com. Check your connection.", offline: true }, 502);

/** For what else goes to the account (server/usage.ts). */
export const way: Way = {
  account: () => (saved.token ? (saved.account?.id ?? null) : null),
  send: (where, body) => ask(where, JSON.stringify(body)),
};

export function accountRoutes(app: Hono, usage: ReturnType<typeof usageBook>) {
  app.post("/api/account/me", async (c) => {
    if (!saved.token) return c.json({ account: null });
    try {
      const res = await ask("/api/account/me", "{}");
      if (res.status === 401) return c.json({ account: null, was: saved.account ?? null });
      if (res.ok) keep({ ...saved, account: ((await res.json()) as { account: AccountInfo }).account });
    } catch {
      /* no connection: who it was last time */
    }
    return c.json({ account: saved.account ?? null });
  });

  app.post("/api/account/signin", async (c) => {
    const { email, proof } = (await c.req.json().catch(() => ({}))) as { email?: string; proof?: string };
    try {
      const res = await ask("/api/account/signin", JSON.stringify({ email, proof, app: true }), "");
      const out = (await res.json()) as { account?: AccountInfo; token?: string; error?: string };
      if (!res.ok || !out.token || !out.account) return c.json({ error: out.error ?? "That didn't work. Try again." }, 403);
      keep({ token: out.token, account: out.account });
      usage.signedIn(out.account.id);
      return c.json({ account: out.account });
    } catch {
      return offline(c);
    }
  });

  app.post("/api/account/name", async (c) => {
    if (!saved.token) return c.json({ error: "Sign in to go on.", signedOut: true }, 401);
    try {
      const res = await ask("/api/account/name", JSON.stringify({ name: ((await c.req.json().catch(() => ({}))) as { name?: unknown }).name }));
      const out = (await res.json()) as { account?: AccountInfo; error?: string };
      if (!res.ok || !out.account) return c.json({ error: out.error ?? "That didn't work. Try again." }, 400);
      keep({ ...saved, account: out.account });
      return c.json({ account: out.account });
    } catch {
      return offline(c);
    }
  });

  app.post("/api/account/signout", async (c) => {
    await usage.send();
    usage.signedOut();
    // Signed out here either way; the website forgets the token on its own in time.
    await ask("/api/account/signout", "{}").catch(() => null);
    keep({});
    return c.json({ ok: true });
  });

  for (const what of ["changes", "get", "put", "remove"])
    app.post(`/api/sync/${what}`, async (c) => {
      if (!saved.token) return c.json({ error: "Sign in to go on.", signedOut: true }, 401);
      try {
        const res = await ask(`/api/sync/${what}${new URL(c.req.url).search}`, await c.req.arrayBuffer());
        const headers: Record<string, string> = {};
        for (const h of ["content-type", "x-seq", "x-doc"]) if (res.headers.get(h)) headers[h] = res.headers.get(h)!;
        return new Response(res.status === 204 ? null : await res.arrayBuffer(), { status: res.status, headers });
      } catch {
        return offline(c);
      }
    });
}
