import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { copyFileSync, readFileSync } from "node:fs";

// The app shows its version (Settings → Updates) and compares it with the latest release.
const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string };
process.env.VITE_APP_VERSION = version;

const apiPort = Number(process.env.API_PORT ?? 8787);
const clientPort = Number(process.env.CLIENT_PORT ?? 5173);

// `--mode site` builds the website (inkling.asherpfeifer.com) instead, into dist-web/.
export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    ...(mode === "site" ? [{ name: "site-headers", closeBundle: () => copyFileSync(new URL("./web/_headers", import.meta.url), new URL("./dist-web/_headers", import.meta.url)) }] : []),
  ],
  // Hardly split on purpose: the app runs from this computer, not over a network.
  build: { chunkSizeWarningLimit: 4000, ...(mode === "site" ? { outDir: "dist-web" } : {}) },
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
}));
