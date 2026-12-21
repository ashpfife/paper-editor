import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

// The app shows its version (Settings → Updates) and compares it with the latest release.
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };
process.env.VITE_APP_VERSION = version;

const apiPort = Number(process.env.API_PORT ?? 8787);
const clientPort = Number(process.env.CLIENT_PORT ?? 5173);

export default defineConfig({
  plugins: [react()],
  // One bundle on purpose: the app runs from this computer, not over a network.
  build: { chunkSizeWarningLimit: 4000 },
  // The spelling and grammar checker (harper.js) loads its WebAssembly next to
  // itself, so it's served as is, and its worker is an ES module.
  optimizeDeps: { exclude: ["harper.js"] },
  worker: { format: "es" },
  server: {
    port: clientPort,
    strictPort: true,
    proxy: {
      "/api": { target: `http://127.0.0.1:${apiPort}`, changeOrigin: true },
    },
  },
});
