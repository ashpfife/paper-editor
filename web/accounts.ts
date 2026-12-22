// Accounts on the website: making one, signing in, getting back in with the
// recovery code, and deleting it all. The browser turns the password into a
// `proof` before sending it (600,000 rounds of PBKDF2, src/lib/account.ts), so
// the password itself never arrives, and the slow part doesn't run here.

import type { Context, Next } from "hono";
import { Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { cleanPerson, type AccountInfo } from "../shared/account";
import { keyed, newToken, same, sha256 } from "./secret";

export type User = { id: string; email: string; name: string; verifier: string; recovery: string; seq: number; bytes: number; ai: string | null; word: string | null; owner: number };
export type Site = { Bindings: Env; Variables: { user: User; session: string; app: boolean } };
export type C = Context<Site>;

const DAY = 86_400_000;
const SESSION_DAYS = 90;
const isHttps = (c: C) => new URL(c.req.url).protocol === "https:";
const cookieName = (c: C) => (isHttps(c) ? "__Host-inkling" : "inkling");

const EMAIL = /^[^\s@"<>]{1,64}@[^\s@"<>]+\.[^\s@"<>]{2,}$/;
const PROOF = /^[0-9a-f]{64}$/;
/** Lower case, no spaces: how it's kept, and how the browser salts the password with it. */
const emailOf = (v: unknown) => {
  const e = typeof v === "string" ? v.trim().toLowerCase() : "";
  return e.length <= 200 && EMAIL.test(e) ? e : null;
};
const proofOf = (v: unknown) => (typeof v === "string" && PROOF.test(v) ? v : null);
/** As typed, give or take dashes, capitals and the letters that look like numbers. */
const codeOf = (v: unknown) =>
  typeof v === "string"
    ? v
        .toUpperCase()
        .replace(/[^0-9A-Z]/g, "")
        .replace(/O/g, "0")
        .replace(/[IL]/g, "1")
    : "";

export async function bodyOf(c: C): Promise<Record<string, unknown>> {
  const b: unknown = await c.req.json().catch(() => null);
  return b && typeof b === "object" ? (b as Record<string, unknown>) : {};
}

/** Counts a try; false once there have been more than `most` in `minutes`. */
async function allow(c: C, what: string, most: number, minutes: number): Promise<boolean> {
  const slot = Math.floor(Date.now() / (minutes * 60_000));
  const n = await c.env.DB.prepare("INSERT INTO tries (what, slot, n) VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1 RETURNING n")
    .bind(await keyed(c.env.SITE_SECRET, "try", `${what} ${minutes}`), slot)
    .first<number>("n");
  return (n ?? 1) <= most;
}
const from = (c: C) => c.req.header("cf-connecting-ip") ?? "here";
const slow = (c: C) => c.json({ error: "That's a lot of tries. Wait 15 minutes, then try again." }, 429);

/** Old counts and sessions; run once a day. */
export async function tidy(env: Env) {
  // Days are numbered in the tens of thousands, and quarter hours in the millions.
  await env.DB.batch([
    env.DB.prepare("DELETE FROM tries WHERE (slot > 1000000 AND slot < ?) OR (slot <= 1000000 AND slot < ?)").bind(
      Math.floor(Date.now() / (15 * 60_000)) - 2,
      Math.floor(Date.now() / DAY) - 1,
    ),
    env.DB.prepare("DELETE FROM sessions WHERE seen_at < ?").bind(Date.now() - SESSION_DAYS * DAY),
  ]);
}

const RECOVERY_CHARS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** 25 characters, 125 bits: far past guessing. No I, L, O or U to mistake. */
function newRecovery(): string {
  const chars = [...crypto.getRandomValues(new Uint8Array(25))].map((b) => RECOVERY_CHARS[b % 32]).join("");
  return chars.match(/.{5}/g)!.join("-");
}

async function isPerson(c: C, token: unknown): Promise<boolean> {
  if (!c.env.TURNSTILE_SITE_KEY) return true;
  if (typeof token !== "string" || !token) return false;
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ secret: c.env.TURNSTILE_SECRET, response: token, remoteip: c.req.header("cf-connecting-ip") }),
  });
  return res.ok && (await res.json<{ success?: boolean }>()).success === true;
}

function keepCookie(c: C, token: string) {
  setCookie(c, cookieName(c), token, { path: "/", httpOnly: true, secure: isHttps(c), sameSite: "Strict", maxAge: token ? SESSION_DAYS * 86_400 : 0 });
}
async function startSession(c: C, user: string, app: boolean): Promise<string> {
  const token = newToken();
  const now = Date.now();
  await c.env.DB.prepare("INSERT INTO sessions (id, user_id, app, created_at, seen_at) VALUES (?, ?, ?, ?, ?)")
    .bind(await sha256(token), user, app ? 1 : 0, now, now)
    .run();
  if (!app) keepCookie(c, token);
  return token;
}

/** Anything that isn't just a look must come from the site's own pages, or from the app, which sends no origin. */
export async function sameSite(c: C, next: Next) {
  if (c.req.method !== "GET" && c.req.method !== "HEAD") {
    const origin = c.req.header("origin");
    const site = c.req.header("sec-fetch-site");
    if (origin ? origin !== new URL(c.req.url).origin : site && site !== "same-origin") return c.json({ error: "forbidden" }, 403);
    if (!(c.req.header("content-type") ?? "").startsWith("application/json")) return c.json({ error: "forbidden" }, 403);
  }
  await next();
}

/** Signed in, by cookie (the website) or by token (the desktop app). */
export async function signedIn(c: C, next: Next) {
  const bearer = /^Bearer ([0-9a-f]{64})$/.exec(c.req.header("authorization") ?? "")?.[1];
  const token = bearer ?? getCookie(c, cookieName(c));
  const id = token ? await sha256(token) : null;
  const row = id
    ? await c.env.DB.prepare("SELECT u.*, s.seen_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.seen_at > ? AND s.app = ?")
        .bind(id, Date.now() - SESSION_DAYS * DAY, bearer ? 1 : 0)
        .first<User & { seen_at: number }>()
    : null;
  if (!id || !row) return c.json({ error: "Sign in to go on.", signedOut: true }, 401);
  if (row.seen_at < Date.now() - DAY) {
    await c.env.DB.prepare("UPDATE sessions SET seen_at = ? WHERE id = ?").bind(Date.now(), id).run();
    if (!bearer) keepCookie(c, token!);
  }
  c.set("user", row);
  c.set("session", id);
  c.set("app", !!bearer);
  await next();
}

const infoOf = (c: C, u: Pick<User, "id" | "email" | "name" | "bytes"> & { owner?: number }): AccountInfo => ({
  id: u.id,
  email: u.email,
  name: u.name,
  ...(u.owner ? { owner: true } : {}),
  bytes: u.bytes,
  room: Number(c.env.ROOM_EACH_MB) * 1_000_000,
});

const verifierOf = (c: C, id: string, proof: string) => keyed(c.env.SITE_SECRET, "password", `${id} ${proof}`);
const recoveryOf = (c: C, id: string, code: string) => keyed(c.env.SITE_SECRET, "recovery", `${id} ${codeOf(code)}`);
const byEmail = (c: C, email: string) => c.env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first<User>();

/** Asks for the password again, before anything that can't be taken back. */
async function notTheirs(c: C, proof: unknown): Promise<Response | null> {
  const u = c.var.user;
  if (!(await allow(c, `signin ${u.email}`, 10, 15))) return slow(c);
  const p = proofOf(proof);
  return p && same(await verifierOf(c, u.id, p), u.verifier) ? null : c.json({ error: "That isn't your password." }, 403);
}

export function accountRoutes(app: Hono<Site>) {
  app.post("/api/account/create", async (c) => {
    const b = await bodyOf(c);
    const email = emailOf(b.email);
    const proof = proofOf(b.proof);
    if (!email) return c.json({ error: "That doesn't look like an email address." }, 400);
    if (!proof) return c.json({ error: "Choose a password." }, 400);
    if (!(await allow(c, `create ${from(c)}`, 20, 1440))) return c.json({ error: "Too many accounts were made from this connection today. Try again tomorrow." }, 429);
    if (!(await isPerson(c, b.human))) return c.json({ error: "The check that you're a person didn't go through. Try it again." }, 400);
    const id = crypto.randomUUID();
    const name = cleanPerson(b.name);
    const recovery = newRecovery();
    const made = await c.env.DB.prepare("INSERT INTO users (id, email, name, created_at, verifier, recovery) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING")
      .bind(id, email, name, Date.now(), await verifierOf(c, id, proof), await recoveryOf(c, id, recovery))
      .run();
    if (!made.meta.changes) return c.json({ error: "There's already an account with that email. Sign in instead." }, 409);
    await startSession(c, id, false);
    return c.json({ account: infoOf(c, { id, email, name, bytes: 0 }), recovery });
  });

  app.post("/api/account/signin", async (c) => {
    const b = await bodyOf(c);
    const email = emailOf(b.email);
    const proof = proofOf(b.proof);
    const wrong = () => c.json({ error: "That email and password don't match. Check both, or use your recovery code." }, 403);
    if (!email || !proof) return wrong();
    const [a, z] = await Promise.all([allow(c, `signin ${email}`, 10, 15), allow(c, `signin from ${from(c)}`, 60, 15)]);
    if (!a || !z) return slow(c);
    const u = await byEmail(c, email);
    // The same work with no such account, so the time it takes doesn't tell.
    const given = await verifierOf(c, u?.id ?? "nobody", proof);
    if (!u || !same(given, u.verifier)) return wrong();
    const isApp = b.app === true;
    const token = await startSession(c, u.id, isApp);
    return c.json({ account: infoOf(c, u), ...(isApp ? { token } : {}) });
  });

  /** A new password, with the recovery code. The code is used up and a new one given. */
  app.post("/api/account/recover", async (c) => {
    const b = await bodyOf(c);
    const email = emailOf(b.email);
    const proof = proofOf(b.proof);
    const wrong = () => c.json({ error: "That email and recovery code don't match." }, 403);
    if (!email || !proof) return wrong();
    const [a, z] = await Promise.all([allow(c, `recover ${email}`, 10, 15), allow(c, `recover from ${from(c)}`, 30, 15)]);
    if (!a || !z) return slow(c);
    const u = await byEmail(c, email);
    const given = await recoveryOf(c, u?.id ?? "nobody", String(b.recovery ?? ""));
    if (!u || !same(given, u.recovery)) return wrong();
    const recovery = newRecovery();
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE users SET verifier = ?, recovery = ? WHERE id = ?").bind(await verifierOf(c, u.id, proof), await recoveryOf(c, u.id, recovery), u.id),
      c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(u.id),
    ]);
    await startSession(c, u.id, false);
    return c.json({ account: infoOf(c, u), recovery });
  });

  app.use("/api/account/*", signedIn);
  app.post("/api/account/me", (c) => c.json({ account: infoOf(c, c.var.user) }));

  app.post("/api/account/name", async (c) => {
    const name = cleanPerson((await bodyOf(c)).name);
    await c.env.DB.prepare("UPDATE users SET name = ? WHERE id = ?").bind(name, c.var.user.id).run();
    return c.json({ account: infoOf(c, { ...c.var.user, name }) });
  });

  app.post("/api/account/signout", async (c) => {
    await c.env.DB.prepare("DELETE FROM sessions WHERE id = ?").bind(c.var.session).run();
    if (!c.var.app) keepCookie(c, "");
    return c.json({ ok: true });
  });

  app.post("/api/account/password", async (c) => {
    const b = await bodyOf(c);
    const no = await notTheirs(c, b.proof);
    if (no) return no;
    const next = proofOf(b.next);
    if (!next) return c.json({ error: "Choose a new password." }, 400);
    const u = c.var.user;
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE users SET verifier = ? WHERE id = ?").bind(await verifierOf(c, u.id, next), u.id),
      // Everywhere else has to sign in again.
      c.env.DB.prepare("DELETE FROM sessions WHERE user_id = ? AND id <> ?").bind(u.id, c.var.session),
    ]);
    return c.json({ ok: true });
  });

  app.post("/api/account/recovery", async (c) => {
    const no = await notTheirs(c, (await bodyOf(c)).proof);
    if (no) return no;
    const recovery = newRecovery();
    await c.env.DB.prepare("UPDATE users SET recovery = ? WHERE id = ?").bind(await recoveryOf(c, c.var.user.id, recovery), c.var.user.id).run();
    return c.json({ recovery });
  });

  app.post("/api/account/delete", async (c) => {
    const no = await notTheirs(c, (await bodyOf(c)).proof);
    if (no) return no;
    const id = c.var.user.id;
    // The files first: once the account is gone, nothing points at them.
    for (;;) {
      const page = await c.env.FILES.list({ prefix: `${id}/` });
      if (page.objects.length) await c.env.FILES.delete(page.objects.map((o) => o.key));
      if (!page.truncated) break;
    }
    await c.env.DB.batch([
      ...["records", "sessions", "spend", "usage"].map((t) => c.env.DB.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(id)),
      c.env.DB.prepare("DELETE FROM users WHERE id = ?").bind(id),
    ]);
    if (!c.var.app) keepCookie(c, "");
    return c.json({ ok: true });
  });

  /** The code word: right, and this account uses the shared AI key from now on. */
  app.post("/api/account/word", async (c) => {
    const said = (await bodyOf(c)).word;
    const u = c.var.user;
    const keep = (tag: string | null) => c.env.DB.prepare("UPDATE users SET word = ? WHERE id = ?").bind(tag, u.id).run();
    if (said === null) {
      await keep(null);
      return c.json({ ok: true });
    }
    const [a, z] = await Promise.all([allow(c, `word ${u.id}`, 10, 1440), allow(c, `word from ${from(c)}`, 40, 1440)]);
    if (!a || !z) return c.json({ error: "That's a lot of tries for one day. Try again tomorrow." }, 429);
    const tag = await wordTag(c.env);
    if (!tag || typeof said !== "string" || !same(await keyed(c.env.SITE_SECRET, "word", plainWord(said)), tag)) return c.json({ error: "That isn't the code word." }, 403);
    await keep(tag);
    return c.json({ ok: true });
  });
}

/** Capitals and spacing don't matter. */
const plainWord = (w: string) => w.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ").slice(0, 200);
/** The code word now, hashed; null when there's no word, or no shared key for it to open. */
export const wordTag = async (env: Env) =>
  env.CODE_WORD?.trim() && env.SHARED_ANTHROPIC_KEY?.trim() ? keyed(env.SITE_SECRET, "word", plainWord(env.CODE_WORD)) : null;
