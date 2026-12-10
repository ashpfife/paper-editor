// Draws the app icon (build/icon.png, 1024 px) from the SVG below, using
// Electron to render it. electron-builder makes the .ico / .icns from it.
// Run: npx electron scripts/make-icon.mjs

import { app, BrowserWindow } from "electron";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "build", "icon.png");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3b6fa0"/>
      <stop offset="1" stop-color="#244a6f"/>
    </linearGradient>
    <linearGradient id="paper" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fffdf9"/>
      <stop offset="1" stop-color="#f1ece2"/>
    </linearGradient>
    <filter id="sh" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="18" stdDeviation="22" flood-color="#0b1a2a" flood-opacity="0.35"/>
    </filter>
  </defs>
  <rect x="64" y="64" width="896" height="896" rx="200" fill="url(#bg)"/>
  <g filter="url(#sh)">
    <path d="M300 220 H620 L728 328 V804 H300 Z" fill="url(#paper)"/>
    <path d="M620 220 V328 H728 Z" fill="#d9d1c2"/>
  </g>
  <g fill="#c9c0b0">
    <rect x="366" y="400" width="296" height="26" rx="13"/>
    <rect x="366" y="470" width="296" height="26" rx="13"/>
    <rect x="366" y="540" width="250" height="26" rx="13"/>
    <rect x="366" y="610" width="150" height="26" rx="13"/>
  </g>
  <rect x="540" y="592" width="18" height="98" rx="9" fill="#2f5d8a"/>
</svg>`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1024,
    height: 1024,
    show: false,
    transparent: true,
    frame: false,
    webPreferences: { offscreen: true },
  });
  win.webContents.setFrameRate(5);
  let done = false;
  win.webContents.on("paint", (_e, _dirty, image) => {
    if (done || image.getSize().width < 1000) return;
    done = true;
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, image.resize({ width: 1024, height: 1024 }).toPNG());
    console.log(`wrote ${out}`);
    app.quit();
  });
  await win.loadURL(
    "data:text/html;charset=utf-8," +
      encodeURIComponent(`<html><body style="margin:0;background:transparent;overflow:hidden">${svg}</body></html>`),
  );
});
