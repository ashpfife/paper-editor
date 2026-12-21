// Builds what the desktop app runs: the client (dist/) and the server bundled
// into one file (electron-dist/server.mjs) with everything it imports, and the
// updater likewise (electron-dist/updater.mjs), so the packaged app needs no
// node_modules.

import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
process.chdir(root);

console.log("Building the client…");
const vite = spawnSync(process.execPath, [path.join("node_modules", "vite", "bin", "vite.js"), "build", "--logLevel", "warn"], {
  stdio: "inherit",
});
if (vite.status !== 0) process.exit(vite.status ?? 1);

console.log("Bundling the server…");
await build({
  entryPoints: ["server/index.ts"],
  outfile: "electron-dist/server.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: false,
  legalComments: "none",
  logLevel: "warning",
  // Some dependencies are CommonJS and call require().
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
console.log("Bundling the updater…");
await build({
  entryPoints: ["electron/updater.mjs"],
  outfile: "electron-dist/updater.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  external: ["electron"],
  legalComments: "none",
  logLevel: "warning",
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
console.log("Done: dist/, electron-dist/server.mjs and electron-dist/updater.mjs");
