// One-step start: installs what's needed the first time, builds the app when
// its code has changed, runs it on one port and opens it in the browser.
// Used by "Start Paper Editor" (Windows), "Start Paper Editor.command" (Mac),
// start.sh (Linux) and `npm start`. Plain JavaScript, no dependencies.

import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);
const win = process.platform === "win32";

const say = (msg) => console.log(`\n  ${msg}`);
function fail(msg) {
  console.error(`\n  ${msg}\n`);
  process.exit(1);
}

// ---- Node version: Vite needs 20.19+ or 22.12+.
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 20 || (major === 20 && minor < 19) || (major === 22 && minor < 12) || major === 21) {
  fail(`Paper Editor needs Node.js 22 or newer (this is ${process.versions.node}). Get the LTS version from https://nodejs.org and try again.`);
}

/** Runs a command and stops here if it fails. A string runs through the shell (npm is a .cmd file on Windows). */
function run(cmd, args, what, hint = "") {
  say(`${what}…`);
  // The browser version doesn't need the desktop app's Electron download (~100 MB).
  const env = { ...process.env, ELECTRON_SKIP_BINARY_DOWNLOAD: "1" };
  const r =
    typeof cmd === "string" && !args
      ? spawnSync(cmd, { stdio: "inherit", shell: true, env })
      : spawnSync(cmd, args, { stdio: "inherit", env });
  if (r.status !== 0) fail(`${what} failed (see above).${hint}`);
}

/** Newest modification time of the files under these paths. */
function newest(paths) {
  let t = 0;
  const walk = (p) => {
    if (!existsSync(p)) return;
    const s = statSync(p);
    if (s.isDirectory()) for (const f of readdirSync(p)) walk(path.join(p, f));
    else t = Math.max(t, s.mtimeMs);
  };
  paths.forEach(walk);
  return t;
}

// ---- 1. Install the packages (first run, or after an update changed them).
const installed = path.join("node_modules", ".package-lock.json");
if (!existsSync(installed) || statSync("package-lock.json").mtimeMs > statSync(installed).mtimeMs + 1000) {
  run("npm install --no-audit --no-fund", null, "Installing (the first time takes a minute or two)", " Check your internet connection and try again.");
}

// ---- 2. Build the app if it's missing or its code is newer than the build.
const built = path.join("dist", "index.html");
if (!existsSync(built) || newest(["src", "shared", "index.html", "vite.config.ts", "package-lock.json"]) > statSync(built).mtimeMs) {
  run(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "build", "--logLevel", "warn"], "Building the app");
}

// ---- 3. Already running? Then just open it.
const basePort = Number(process.env.PORT || process.env.API_PORT || 8787);

async function health(port) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500) });
    return r.ok ? await r.json() : "other";
  } catch {
    return null;
  }
}

function openBrowser(url) {
  if (process.env.NO_BROWSER) return;
  const [cmd, args] = win ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  spawn(cmd, args, { stdio: "ignore", detached: true }).on("error", () => {}).unref();
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The app's papers are kept by the browser per address, so STRICT_PORT=1
// (the desktop shortcut) never moves to another port.
const strict = process.env.STRICT_PORT === "1";
const codeTime = newest(["src", "shared", "server", "index.html", "vite.config.ts", "package-lock.json"]);

let port = basePort;
for (; port < basePort + (strict ? 1 : 20); port++) {
  let h = await health(port);
  if (h === null) break; // free
  if (h !== "other" && h.ok && h.app) {
    // Ours, from an earlier start. Up to date: just open it.
    if (h.app.startedAt >= codeTime) {
      say(`Paper Editor is already running: opening http://localhost:${port}`);
      openBrowser(`http://localhost:${port}`);
      process.exit(0);
    }
    // Older than the code: stop it and start the new version here.
    say("Restarting Paper Editor with the newer version…");
    try {
      process.kill(h.app.pid);
    } catch {
      /* already gone */
    }
    for (let i = 0; i < 50 && h !== null; i++) {
      await sleep(200);
      h = await health(port);
    }
    if (h === null) break;
  }
}
if (port >= basePort + (strict ? 1 : 20) || (strict && (await health(port)) !== null)) {
  fail(`Port ${basePort} is in use by another program. Close it (or restart the computer) and try again.`);
}

// ---- 4. Start the server, open the browser once it answers.
const url = `http://localhost:${port}`;
const server = spawn(process.execPath, ["--import", "tsx", path.join("server", "index.ts")], {
  stdio: "inherit",
  env: { ...process.env, SERVE_CLIENT: "1", API_PORT: String(port), NODE_ENV: "production" },
});
server.on("exit", (code) => process.exit(code ?? 0));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => server.kill(sig));

for (let i = 0; i < 100; i++) {
  await new Promise((r) => setTimeout(r, 200));
  if (await health(port)) {
    say(`Opening ${url} in your browser. Keep this window open while you write; close it (or press Ctrl+C) to stop.\n`);
    openBrowser(url);
    break;
  }
}
