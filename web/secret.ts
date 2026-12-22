// Hashing and encryption for the website. Everything hangs off one secret,
// SITE_SECRET, kept by Cloudflare: with only a copy of the database, nobody can
// sign in, test a password, or read an API key.

const enc = new TextEncoder();
const dec = new TextDecoder();

const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const b64 = (b: Uint8Array) => btoa(String.fromCharCode(...b));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const bytesOf = (secret: string) => {
  // Without it every hash would be guessable, so nothing works instead.
  if (!secret || secret.length < 32) throw new Error("SITE_SECRET is missing");
  return enc.encode(secret);
};

export const newToken = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const sha256 = async (s: string) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));

/** A keyed hash. `what` keeps one use from standing in for another. */
export async function keyed(secret: string, what: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", bytesOf(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${what}\n${value}`)));
}

/** Compares two hashes in the same time whether or not they match. */
export function same(a: string, b: string): boolean {
  const x = enc.encode(a);
  const y = enc.encode(b);
  return x.byteLength === y.byteLength && crypto.subtle.timingSafeEqual(x, y);
}

async function cipherKey(secret: string) {
  const raw = await crypto.subtle.importKey("raw", bytesOf(secret), "HKDF", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: enc.encode("inkling"), info: enc.encode("ai settings") },
    raw,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/** Encrypted for one account: it can't be moved to another and still open. */
export async function seal(secret: string, owner: string, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const out = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: enc.encode(owner) }, await cipherKey(secret), enc.encode(text));
  return `${b64(iv)}.${b64(new Uint8Array(out))}`;
}

export async function unseal(secret: string, owner: string, sealed: string): Promise<string | null> {
  try {
    const [iv, data] = sealed.split(".").map(unb64);
    return dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv, additionalData: enc.encode(owner) }, await cipherKey(secret), data));
  } catch {
    return null;
  }
}
