// Secrets, set with `npx wrangler secret put <name>`, on top of what
// `npm run web:types` works out from wrangler.jsonc.
interface Env {
  /** Hashes and encrypts what's in the database. Changing it signs everyone out and locks every account. */
  SITE_SECRET: string;
  /** Goes with TURNSTILE_SITE_KEY. */
  TURNSTILE_SECRET?: string;
  /** With both of these, whoever types the code word uses the AI with this key. */
  CODE_WORD?: string;
  SHARED_ANTHROPIC_KEY?: string;
}
