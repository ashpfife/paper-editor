// Settings → Your papers: a backup file holds every paper (with its plan and
// chat), and restoring it in a fresh browser (or the desktop app) brings them
// all back. A paper already there is kept unless the backup's copy is newer.

import { test, expect } from "@playwright/test";
import { editorFocused, startServer, stopServer } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());

test("back up and restore papers", async ({ page, browser }) => {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.type("Remote work shifts hidden costs from employers to employees.");
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("First paper, first sentence.");
  await page.keyboard.type("|c");
  await page.getByTestId("chat-input").fill("Is my thesis clear?");
  await page.getByTestId("chat-input").press("Enter");
  await expect(page.getByTestId("chat-assistant")).toContainText("Demo mode");
  await page.getByTestId("editor").click();

  await page.keyboard.type("|,");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("backup").click()]);
  await expect(page.locator(".notice")).toContainText("Saved a backup of 1 papers");
  expect(download.suggestedFilename()).toMatch(/^paper-editor-backup-\d{4}-\d\d-\d\d\.json$/);
  const file = await download.path();

  // A fresh browser profile: nothing there; restore brings the paper, its thesis and chat.
  const ctx = await browser.newContext();
  const fresh = await ctx.newPage();
  await fresh.goto("/");
  await expect(fresh.getByTestId("setup-assignment")).toBeFocused();
  await fresh.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(fresh)).toBe(true);
  await fresh.keyboard.type("|,");
  await fresh.getByTestId("restore-file").setInputFiles(file);
  await expect(fresh.locator(".notice")).toContainText("Restored: 1 added");
  await fresh.keyboard.press("Escape");
  await expect.poll(() => editorFocused(fresh)).toBe(true);
  await fresh.keyboard.type("|d");
  await expect(fresh.getByRole("dialog", { name: "Documents" })).toContainText("First paper, first sentence.");
  for (let i = 0; i < 5; i++) {
    if (/First paper/.test((await fresh.locator(".doclist .row.active").textContent()) ?? "")) break;
    await fresh.keyboard.press("ArrowDown");
  }
  await fresh.keyboard.press("Enter");
  await expect(fresh.getByTestId("editor")).toContainText("First paper, first sentence.");
  await fresh.getByTestId("editor").click();
  await fresh.keyboard.type("|c");
  await expect(fresh.getByTestId("chat-user")).toContainText("Is my thesis clear?");

  // Restoring the same file again changes nothing.
  await fresh.getByTestId("editor").click();
  await fresh.keyboard.type("|,");
  await fresh.getByTestId("restore-file").setInputFiles(file);
  await expect(fresh.locator(".notice")).toContainText("0 added");
  await expect(fresh.locator(".notice")).toContainText("already here (kept)");

  // Not a backup: a clear message.
  await fresh.getByTestId("restore-file").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(fresh.locator(".notice")).toContainText("isn't a Paper Editor backup");
  await ctx.close();
});
