import { defineConfig } from "@playwright/test";

// The acceptance test runs against the installed Microsoft Edge (no browser
// download). The client runs on its own ports so it doesn't clash with `npm run dev`.
export const CLIENT_PORT = 5180;
export const API_PORT = 8790;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${CLIENT_PORT}`,
    // PW_EXECUTABLE: a Chromium binary to use instead (e.g. on Linux, with no Edge).
    ...(process.env.PW_EXECUTABLE
      ? { launchOptions: { executablePath: process.env.PW_EXECUTABLE } }
      : { channel: process.env.PW_CHANNEL ?? "msedge" }),
    headless: true,
    // Inky's walkthrough opens on a first visit; tour.spec.ts is about that.
    storageState: { cookies: [], origins: [{ origin: `http://localhost:${CLIENT_PORT}`, localStorage: [{ name: "inkling.toured", value: "1" }] }] },
    viewport: { width: 1280, height: 860 },
    acceptDownloads: true,
    trace: "retain-on-failure",
  },
  webServer: {
    // --bypass-lock: allow this alongside a running `npm run dev`.
    command: `npx vite --port ${CLIENT_PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${CLIENT_PORT}`,
    reuseExistingServer: false,
    env: { API_PORT: String(API_PORT), CLIENT_PORT: String(CLIENT_PORT) },
    timeout: 60_000,
  },
});
