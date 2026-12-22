import { defineConfig } from "@playwright/test";
import { rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

// The website's tests: `npm run test:web`. The real server code runs on this
// computer (wrangler dev), with its own empty database. The app from the
// project runs beside it, signed in to that website and not the public one.
export const WEB_PORT = 8799;
export const APP_PORT = 5181;
export const APP_API_PORT = 8791;
export const CODE_WORD = "Blue Heron";

const base = process.env.WEB_TEST_DIR ?? path.join(os.tmpdir(), "inkling-web-tests");
export const WEB_STATE = path.join(base, "site");
// Once, before the servers start; test workers load this file too.
if (!process.env.TEST_WORKER_INDEX) rmSync(base, { recursive: true, force: true });

export default defineConfig({
  testDir: "tests/web",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    ...(process.env.PW_EXECUTABLE ? { launchOptions: { executablePath: process.env.PW_EXECUTABLE } } : { channel: process.env.PW_CHANNEL ?? "msedge" }),
    headless: true,
    // Inky's walkthrough opens on a first visit; tour.spec.ts is about that.
    storageState: { cookies: [], origins: [{ origin: `http://localhost:${WEB_PORT}`, localStorage: [{ name: "inkling.toured", value: "1" }] }, { origin: `http://localhost:${APP_PORT}`, localStorage: [{ name: "inkling.toured", value: "1" }] }] },
    viewport: { width: 1280, height: 860 },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "node scripts/web-dev.mjs",
      url: `http://localhost:${WEB_PORT}/`,
      reuseExistingServer: false,
      env: { WEB_PORT: String(WEB_PORT), WEB_STATE, WEB_BUILD: "1", CODE_WORD, SHARED_ANTHROPIC_KEY: "sk-ant-made-up-for-tests-0000000000", ROOM_EACH_MB: "2" },
      timeout: 120_000,
    },
    {
      command: "npx tsx server/index.ts",
      url: `http://127.0.0.1:${APP_API_PORT}/api/health`,
      reuseExistingServer: false,
      env: { AI_MODE: "mock", API_PORT: String(APP_API_PORT), INKLING_SITE: `http://localhost:${WEB_PORT}`, PAPER_EDITOR_CONFIG: path.join(base, "app", "settings.json"), SOURCES_ROOT: path.join(base, "sources") },
      timeout: 60_000,
    },
    {
      command: `npx vite --port ${APP_PORT} --strictPort --bypass-lock`,
      url: `http://localhost:${APP_PORT}`,
      reuseExistingServer: false,
      env: { API_PORT: String(APP_API_PORT), CLIENT_PORT: String(APP_PORT) },
      timeout: 60_000,
    },
  ],
});
