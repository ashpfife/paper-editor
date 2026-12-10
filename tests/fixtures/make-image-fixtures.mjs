// Writes the picture fixtures: a photo-like JPEG of a printed page, and a
// two-page scanned PDF (page images only, no text layer). Renders the pages in
// Edge through Playwright. Run once with `node tests/fixtures/make-image-fixtures.mjs`.
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const here = dirname(fileURLToPath(import.meta.url));

const page1 = `
<h1>Commuting Time and Worker Wellbeing</h1>
<p class="by">By Haddad (2020)</p>
<p>Across 1,400 surveyed employees, the average round-trip commute was 54 minutes a day.
Workers who switched to home working reported regaining about four hours a week.</p>
<p>Table 1. Weekly hours regained by switching to home working</p>
<table><tr><th>Group</th><th>Hours</th></tr><tr><td>Urban</td><td>5.1</td></tr>
<tr><td>Suburban</td><td>3.8</td></tr><tr><td>Rural</td><td>2.2</td></tr></table>
<p class="pg">12</p>`;

const page2 = `
<p>However, managers in the study said new hires who started remotely took roughly
twice as long to reach full productivity as those trained in the office.</p>
<p>The authors conclude that commuting savings are real but unevenly shared, and that
training costs fall mostly on junior staff.</p>
<p class="pg">13</p>`;

const css = `body{margin:0;width:816px;height:1056px;padding:70px 80px;box-sizing:border-box;
font:20px/1.5 Georgia,serif;color:#222;background:#fbf8f1}
h1{font-size:30px;margin:0 0 6px}.by{font-style:italic;margin:0 0 24px}
table{border-collapse:collapse;margin:8px 0 20px}td,th{border:1px solid #555;padding:4px 18px}
.pg{position:absolute;bottom:40px;left:0;right:0;text-align:center;font-size:16px}`;

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? "msedge" });
const page = await browser.newPage({ viewport: { width: 816, height: 1056 } });
const shots = [];
for (const body of [page1, page2]) {
  await page.setContent(`<style>${css}</style>${body}`);
  shots.push(await page.screenshot({ type: "jpeg", quality: 85 }));
}
await browser.close();

// A "photo" of page 1.
writeFileSync(join(here, "haddad-2020-photo.jpg"), shots[0]);

// Scanned PDF: each page is one JPEG image (DCTDecode), no fonts, no text.
const W = 612, H = 792; // points; the images are 816x1056 px
const objs = [];
objs[1] = Buffer.from("<< /Type /Catalog /Pages 2 0 R >>");
const kids = [];
shots.forEach((jpg, i) => {
  const pageId = 3 + i * 3, imgId = pageId + 1, contentId = pageId + 2;
  kids.push(`${pageId} 0 R`);
  objs[pageId] = Buffer.from(
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im${i} ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>`,
  );
  objs[imgId] = Buffer.concat([
    Buffer.from(
      `<< /Type /XObject /Subtype /Image /Width 816 /Height 1056 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`,
    ),
    jpg,
    Buffer.from("\nendstream"),
  ]);
  const content = `q ${W} 0 0 ${H} 0 0 cm /Im${i} Do Q`;
  objs[contentId] = Buffer.from(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
});
objs[2] = Buffer.from(`<< /Type /Pages /Kids [${kids.join(" ")}] /Count ${shots.length} >>`);
const parts = [Buffer.from("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n", "latin1")];
let size = parts[0].length;
const offsets = [];
for (let id = 1; id < objs.length; id++) {
  offsets[id] = size;
  const b = Buffer.concat([Buffer.from(`${id} 0 obj\n`), objs[id], Buffer.from("\nendobj\n")]);
  parts.push(b);
  size += b.length;
}
let tail = `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
for (let id = 1; id < objs.length; id++) tail += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
tail += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${size}\n%%EOF\n`;
parts.push(Buffer.from(tail));
writeFileSync(join(here, "haddad-2020-scanned.pdf"), Buffer.concat(parts));
console.log("wrote haddad-2020-photo.jpg and haddad-2020-scanned.pdf");
