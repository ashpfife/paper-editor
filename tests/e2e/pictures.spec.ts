// Pictures as sources, in demo mode: a photo of a page and a scanned PDF are
// sent to the reader as an image and a PDF (not as text), and their readings
// are marked as unchecked. A PDF with text is still read as text. Files the
// browser can't open say why.

import { test, expect, type Page } from "@playwright/test";
import { copyFile, mkdir, rm } from "node:fs/promises";
import path from "node:path";
import { editorFocused, SOURCES_ROOT, startServer, stopServer, catchFileChoosers } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());
catchFileChoosers();

const fixture = (name: string) => path.join("tests", "fixtures", name);

async function newPaper(page: Page, folder: string) {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.type("Remote work shifts costs from employers to employees.");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Commuting time is saved");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Control+A");
  await page.keyboard.type(folder);
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
}

test("a photo and a scanned PDF are read as pictures", async ({ page }) => {
  const dir = path.join(SOURCES_ROOT, "Pictures test");
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  const bodies: Record<string, any> = {};
  page.on("request", (r) => {
    if (r.url().endsWith("/api/source-pool")) {
      const b = JSON.parse(r.postData() ?? "{}");
      bodies[b.name] = b;
    }
  });
  await newPaper(page, dir);

  await copyFile(fixture("haddad-2020-photo.jpg"), path.join(dir, "haddad-2020-photo.jpg"));
  await copyFile(fixture("haddad-2020-scanned.pdf"), path.join(dir, "haddad-2020-scanned.pdf"));
  await copyFile(fixture("ruiz-2022.pdf"), path.join(dir, "ruiz-2022.pdf"));
  await page.keyboard.type("|r");
  const rows = page.getByTestId("source-row");
  await expect(rows).toHaveCount(3, { timeout: 15_000 });
  for (let i = 0; i < 3; i++) await expect(rows.nth(i)).toHaveAttribute("data-status", "ready");

  // What went to the reader: pictures as pictures, the text PDF as text.
  const photo = bodies["haddad-2020-photo.jpg"];
  expect(photo.text).toBe("");
  expect(photo.media.type).toBe("image/jpeg");
  expect(photo.media.data.length).toBeGreaterThan(10_000);
  const scanned = bodies["haddad-2020-scanned.pdf"];
  expect(scanned.text).toBe("");
  expect(scanned.media).toMatchObject({ type: "application/pdf", pages: 2 });
  const ruiz = bodies["ruiz-2022.pdf"];
  expect(ruiz.media).toBeUndefined();
  expect(ruiz.text).toContain("[page 1]");

  // The list and the reading say these came from pictures.
  const photoRow = rows.filter({ hasText: "haddad-2020-photo" });
  await expect(photoRow).toContainText("read from a picture");
  await expect(rows.filter({ hasText: "Ruiz (2022)" })).not.toContainText("read from a picture");
  const scannedIndex = (await rows.allInnerTexts()).findIndex((t) => t.includes("haddad-2020-scanned"));
  await page.keyboard.press("Home");
  for (let i = 0; i < 3 + scannedIndex; i++) await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  const detail = page.getByTestId("source-detail");
  await expect(detail).toBeFocused();
  await expect(detail).toContainText("Scanned PDF");
  await expect(detail.getByTestId("source-unchecked")).toBeVisible();
  await expect(detail.getByTestId("source-point").first()).toContainText("p. 1");
  await page.keyboard.press("Escape");

  // Reload: the pictures are kept and not read again.
  const count = Object.keys(bodies).length;
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1300);
  await page.reload();
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("|r");
  await expect(rows).toHaveCount(3);
  await expect(rows.filter({ hasText: "haddad-2020-photo" })).toHaveAttribute("data-status", "ready");
  expect(Object.keys(bodies)).toHaveLength(count);
});

test("pictures the browser can't open say why", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  // Listen for the file picker before anything can open it.
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.type("|r");
  await expect(page.getByTestId("sources")).toBeFocused();
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await (await chooser).setFiles([
    { name: "IMG_0042.HEIC", mimeType: "image/heic", buffer: Buffer.from([0, 0, 0, 24]) },
    { name: "broken.png", mimeType: "image/png", buffer: Buffer.from([137, 80, 78, 71]) },
  ]);
  const alerts = page.getByRole("alert");
  await expect(alerts.filter({ hasText: "IMG_0042.HEIC" })).toContainText("Export it as JPG");
  await expect(alerts.filter({ hasText: "broken.png" })).toContainText("The image couldn't be opened.");
  await expect(page.getByTestId("source-row")).toHaveCount(0);
});
