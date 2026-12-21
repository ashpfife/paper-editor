// Draws the app icon (build/icon.png, 1024 px) from build/icon.svg with
// Playwright's Chromium. electron-builder makes the .ico / .icns from it.
// Run: node scripts/make-icon.mjs   (PW_EXECUTABLE=… to pick a Chromium)

import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const svg = readFileSync(path.join(root, "build", "icon.svg"), "utf8");

const browser = await chromium.launch(process.env.PW_EXECUTABLE ? { executablePath: process.env.PW_EXECUTABLE } : {});
const page = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
const png = await page.locator("svg").screenshot({ omitBackground: true });
writeFileSync(path.join(root, "build", "icon.png"), png);
await browser.close();
console.log("Wrote build/icon.png");
