// Draws the app's icons with Playwright's Chromium, from two drawings: the full
// Inky (build/icon.svg), and a simpler one for small sizes (build/icon-small.svg).
//   build/icon.png   1024 px, for macOS and Linux and the window
//   build/icon.ico   Windows: 16 to 40 px from the small drawing, 48 to 256 from the full one
//   public/icon.png  180 px, for a phone's home screen
// Run: node scripts/make-icon.mjs   (PW_EXECUTABLE=… or PW_CHANNEL=msedge to pick a browser)

import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(root, "build", f), "utf8");
const full = read("icon.svg");
const small = read("icon-small.svg");

const { PW_EXECUTABLE: executablePath, PW_CHANNEL: channel } = process.env;
const browser = await chromium.launch(executablePath ? { executablePath } : channel ? { channel } : {});
const page = await browser.newPage();

/** The drawing at one size: a PNG, and its plain pixels (RGBA). */
async function draw(svg, size) {
  const { png, rgba } = await page.evaluate(
    async ({ svg, size }) => {
      const img = new Image();
      img.src = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg.replace("<svg ", `<svg width="${size}" height="${size}" `))))}`;
      await img.decode();
      const c = Object.assign(document.createElement("canvas"), { width: size, height: size });
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0, size, size);
      return { png: c.toDataURL("image/png").split(",")[1], rgba: Array.from(g.getImageData(0, 0, size, size).data) };
    },
    { svg, size },
  );
  return { size, png: Buffer.from(png, "base64"), rgba };
}

/** One size as an icon bitmap: 32-bit, bottom row first, then an empty mask. Every Windows program reads these. */
function bitmap({ size, rgba }) {
  const maskRow = Math.ceil(size / 32) * 4;
  const b = Buffer.alloc(40 + size * size * 4 + maskRow * size);
  b.writeUInt32LE(40, 0);
  b.writeInt32LE(size, 4);
  b.writeInt32LE(size * 2, 8);
  b.writeUInt16LE(1, 12);
  b.writeUInt16LE(32, 14);
  b.writeUInt32LE(size * size * 4, 20);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const from = (y * size + x) * 4;
      const to = 40 + ((size - 1 - y) * size + x) * 4;
      b[to] = rgba[from + 2];
      b[to + 1] = rgba[from + 1];
      b[to + 2] = rgba[from];
      b[to + 3] = rgba[from + 3];
    }
  return b;
}

const sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256];
const images = [];
for (const size of sizes) {
  const d = await draw(size <= 40 ? small : full, size);
  images.push({ size, data: size === 256 ? d.png : bitmap(d) });
}
const head = Buffer.alloc(6 + 16 * images.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(images.length, 4);
let at = head.length;
images.forEach(({ size, data }, i) => {
  const o = 6 + i * 16;
  head[o] = head[o + 1] = size % 256;
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(data.length, o + 8);
  head.writeUInt32LE(at, o + 12);
  at += data.length;
});
writeFileSync(path.join(root, "build", "icon.ico"), Buffer.concat([head, ...images.map((x) => x.data)]));
writeFileSync(path.join(root, "build", "icon.png"), (await draw(full, 1024)).png);
writeFileSync(path.join(root, "public", "icon.png"), (await draw(full, 180)).png);
await browser.close();
console.log("Wrote build/icon.png, build/icon.ico and public/icon.png");
