// Your account on inkling.asherpfeifer.com. On the website it's how you get in;
// in the app on your own computer it's a choice, for having the same papers in
// both. The password itself never leaves this page: what's sent is made from it
// by a slow, one-way calculation, so not even the server has it.

import { useSyncExternalStore } from "react";
import type { AccountInfo } from "../../shared/account";
import { connect, disconnect, startSync, syncNow, syncState } from "./sync";
import * as marks from "./marks";

/** This is the website, not the app on somebody's own computer. */
export const IS_SITE = import.meta.env.MODE === "site";
export const SITE_URL = "https://inkling.asherpfeifer.com";
export const PASSWORD_MIN = 10;

/** `undefined`: not asked yet. */
let account: AccountInfo | null | undefined;
const listeners = new Set<() => void>();
function setAccount(a: AccountInfo | null) {
  account = a;
  listeners.forEach((f) => f());
}
export function useAccount(): AccountInfo | null | undefined {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => account,
  );
}

/** What to call them, if there's an account and they've said; or "". */
export const personName = () => account?.name ?? "";

export type Answer<T = object> = ({ ok: true } & T) | { ok: false; error: string; offline?: boolean };
const NO_WAY = "Inkling couldn't be reached. Check your connection, then try again.";

async function ask<T>(what: string, body: object = {}): Promise<Answer<T>> {
  try {
    const res = await fetch(`/api/account/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const out = (await res.json()) as T & { error?: string; offline?: boolean };
    return res.ok ? { ...out, ok: true } : { ok: false, error: out.error ?? NO_WAY, offline: out.offline ?? res.status >= 500 };
  } catch {
    return { ok: false, error: NO_WAY, offline: true };
  }
}

/** What stands for the password: 600,000 rounds, so guessing it back from this would take ages. */
export async function proofOf(email: string, password: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password.normalize("NFKC")), "PBKDF2", false, ["deriveBits"]);
  const salt = enc.encode(`inkling account ${email.trim().toLowerCase()}`);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 }, key, 256);
  return [...new Uint8Array(bits)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const LAST = "inkling.account";
/** Whose papers this browser has, for opening them without a connection. */
function lastHere(): AccountInfo | null {
  try {
    return JSON.parse(localStorage.getItem(LAST) ?? "null") as AccountInfo | null;
  } catch {
    return null;
  }
}

/** Asks who's signed in. Without a connection, it's whoever was last time. */
export async function whoAmI(): Promise<AccountInfo | null> {
  const r = await ask<{ account: AccountInfo | null }>("me");
  const a = r.ok ? r.account : r.offline ? lastHere() : null;
  if (IS_SITE && a) localStorage.setItem(LAST, JSON.stringify(a));
  setAccount(a);
  return a;
}

export const signIn = async (email: string, password: string) => entered(await ask<{ account: AccountInfo }>("signin", { email, proof: await proofOf(email, password) }));
export const createAccount = async (email: string, password: string, human: string | null, name = "") =>
  entered(await ask<{ account: AccountInfo; recovery: string }>("create", { email, proof: await proofOf(email, password), human, name }));
export const recoverAccount = async (email: string, recovery: string, password: string) =>
  entered(await ask<{ account: AccountInfo; recovery: string }>("recover", { email, recovery, proof: await proofOf(email, password) }));

function entered<T extends { account: AccountInfo }>(r: Answer<T>): Answer<T> {
  if (r.ok && IS_SITE) localStorage.setItem(LAST, JSON.stringify(r.account));
  return r;
}

/**
 * Signed in from Settings. On the computer's own app, its papers now go to the
 * account. On the website this is somebody whose sign-in had run out.
 */
export async function useSignIn(a: AccountInfo): Promise<void> {
  if (IS_SITE && (await marks.getLink())?.account !== a.id) {
    // Someone else's account: their papers are kept apart, so start over with those.
    location.reload();
    return;
  }
  await connect(a.id);
  setAccount(a);
  await syncNow();
}

export const changePassword = async (email: string, old: string, next: string) => ask("password", { proof: await proofOf(email, old), next: await proofOf(email, next) });
export const newRecovery = async (email: string, password: string) => ask<{ recovery: string }>("recovery", { proof: await proofOf(email, password) });
export async function setPersonName(name: string): Promise<Answer> {
  const r = entered(await ask<{ account: AccountInfo }>("name", { name }));
  if (r.ok) setAccount(r.account);
  return r;
}
export const sayWord = (word: string | null) => ask("word", { word });

/** Leaves nothing of the account in this browser. */
async function leave() {
  await disconnect();
  await marks.dropDatabases();
  localStorage.clear();
  location.reload();
}

/** On the website: resolves to how many changes the account doesn't have, and stays signed in, unless `anyway`. */
export async function signOut(anyway = false): Promise<number> {
  if (!anyway) {
    const s = await syncNow(true);
    if (IS_SITE && s.waiting) return s.waiting;
  }
  await ask("signout");
  if (IS_SITE) await leave();
  else {
    await disconnect();
    setAccount(null);
  }
  return 0;
}

export async function deleteAccount(email: string, password: string): Promise<Answer> {
  const r = await ask("delete", { proof: await proofOf(email, password) });
  if (r.ok) await leave();
  return r;
}

/** Starts syncing, if there's an account. Returns what stops it. */
export function startAccount(): () => void {
  const stop = startSync();
  // The website has asked already.
  if (!IS_SITE) void whoAmI();
  // Only on the website: in the desktop app, just listening for this makes the
  // main window close after its pop-outs, which then don't come back at the next start.
  const unsent = (e: BeforeUnloadEvent) => void (syncState().waiting && e.preventDefault());
  if (IS_SITE) window.addEventListener("beforeunload", unsent);
  return () => {
    stop();
    window.removeEventListener("beforeunload", unsent);
  };
}
