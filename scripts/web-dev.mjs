// The website, running on this computer: `npm run web:dev`, then
// http://localhost:8788. It has its own accounts and papers, in
// .wrangler/state (or the folder in WEB_STATE), and made-up secrets, so nothing
// here touches the real one. To try the code word's AI, put CODE_WORD and
// SHARED_ANTHROPIC_KEY in the environment first.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const state = process.env.WEB_STATE || path.join(root, ".wrangler", "state");
const port = process.env.WEB_PORT || "8788";
const wrangler = path.join(root, "node_modules", "wrangler", "bin", "wrangler.js");
const env = { ...process.env, WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true", CI: "1" };

if (!existsSync(path.join(root, "dist-web", "index.html")) || process.env.WEB_BUILD === "1") {
  const built = spawnSync(process.execPath, [path.join(root, "node_modules", "vite", "bin", "vite.js"), "build", "--mode", "site"], { cwd: root, stdio: "inherit" });
  if (built.status) process.exit(built.status);
}

mkdirSync(state, { recursive: true });
const secrets = path.join(state, "secrets.env");
const lines = { SITE_SECRET: "only-for-trying-it-on-this-computer-0123456789", TURNSTILE_SECRET: process.env.TURNSTILE_SECRET, CODE_WORD: process.env.CODE_WORD, SHARED_ANTHROPIC_KEY: process.env.SHARED_ANTHROPIC_KEY };
writeFileSync(secrets, Object.entries(lines).filter(([, v]) => v).map(([k, v]) => `${k}=${JSON.stringify(v)}\n`).join(""));

const ready = spawnSync(process.execPath, [wrangler, "d1", "migrations", "apply", "inkling", "--local", "--persist-to", state], { cwd: root, stdio: "inherit", env });
if (ready.status) process.exit(ready.status);
const args = ["dev", "--port", port, "--ip", "127.0.0.1", "--persist-to", state, "--env-file", secrets, "--var", `TURNSTILE_SITE_KEY:${process.env.TURNSTILE_SITE_KEY ?? ""}`];
if (process.env.ROOM_EACH_MB) args.push("--var", `ROOM_EACH_MB:${process.env.ROOM_EACH_MB}`);
const dev = spawn(process.execPath, [wrangler, ...args], { cwd: root, stdio: "inherit", env });
dev.on("exit", (code) => process.exit(code ?? 0));
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => dev.kill());
