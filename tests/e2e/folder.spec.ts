// The sources folder: files dropped in it are read, changed files are read
// again, removed files leave the list. The folder routes answer only this app.

import { test, expect } from "@playwright/test";
import { appendFile, copyFile, mkdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import { API_PORT } from "../../playwright.config";
import { editorFocused, SOURCES_ROOT, startServer, stopServer } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(async () => {
  stopServer();
  await rm(SOURCES_ROOT, { recursive: true, force: true });
});

const fixture = (name: string) => path.join("tests", "fixtures", name);

test("files in the sources folder become sources", async ({ page }) => {
  const dir = path.join(SOURCES_ROOT, "Folder test");
  await mkdir(dir, { recursive: true });
  const sourceCalls: string[] = [];
  const rankCalls: string[] = [];
  page.on("request", (r) => {
    // A source is sent in full once ("source-pool"); its points are then
    // picked for the thesis from what was kept ("source-rank").
    if (r.url().endsWith("/api/source-pool")) sourceCalls.push(r.postData() ?? "");
    if (r.url().endsWith("/api/source-rank")) rankCalls.push(r.postData() ?? "");
  });
  const rows = page.getByTestId("source-row");

  // Setup: a thesis, and this paper's folder typed in.
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.type("Remote work shifts hidden costs from employers to employees.");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Office costs fall for employers");
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("setup-folder")).toBeFocused();
  await page.keyboard.press("Control+A");
  await page.keyboard.type(dir);
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);

  // Drop two files in: both show up and are read.
  await copyFile(fixture("chen-2023.txt"), path.join(dir, "chen-2023.txt"));
  await copyFile(fixture("ruiz-2022.pdf"), path.join(dir, "ruiz-2022.pdf"));
  await page.keyboard.type("|r");
  await expect(page.getByTestId("sources")).toBeFocused();
  await expect(page.getByTestId("folder-row")).toContainText("Folder test");
  await expect(rows).toHaveCount(2, { timeout: 15_000 });
  await expect(rows.filter({ hasText: "Chen (2023)" })).toHaveAttribute("data-status", "ready");
  await expect(rows.filter({ hasText: "Ruiz (2022)" })).toHaveAttribute("data-status", "ready");
  expect(sourceCalls).toHaveLength(2);
  expect(rankCalls).toHaveLength(2);

  // A new thesis: the points are picked again, and no file is read again.
  await page.keyboard.press("Escape");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("|e");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Control+A");
  await page.keyboard.type("Remote work helps employers more than it helps new hires.");
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => rankCalls.length).toBe(4);
  expect(rankCalls[3]).toContain("helps employers more than it helps new hires");
  await page.keyboard.type("|r");
  await expect(rows.filter({ hasText: "Chen (2023)" })).toHaveAttribute("data-status", "ready");
  await expect(rows.filter({ hasText: "Ruiz (2022)" })).toHaveAttribute("data-status", "ready");
  expect(sourceCalls).toHaveLength(2);

  // Change a file: it is opened and read again.
  await appendFile(path.join(dir, "chen-2023.txt"), "\n\nA later note: the savings were larger in cities with high rents.");
  await expect.poll(() => sourceCalls.length, { timeout: 15_000 }).toBe(3);
  expect(sourceCalls[2]).toContain("larger in cities with high rents");
  await expect(rows.filter({ hasText: "Chen (2023)" })).toHaveAttribute("data-status", "ready");

  // Files the app can't use are ignored; one it can't read says why.
  await copyFile(fixture("chen-2023.txt"), path.join(dir, "slides.pptx"));
  await appendFile(path.join(dir, "tiny.txt"), "Too short.");
  await expect(rows).toHaveCount(3, { timeout: 15_000 });
  await expect(rows.filter({ hasText: "tiny.txt" })).toHaveAttribute("data-status", "failed");

  // Take a file out of the folder: it leaves the list.
  await rm(path.join(dir, "ruiz-2022.pdf"));
  await rm(path.join(dir, "tiny.txt"));
  await expect(rows).toHaveCount(1, { timeout: 15_000 });
  await expect(rows.first()).toContainText("Chen (2023)");

  // Reload: still mirrored, and not read again.
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1300);
  await page.reload();
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("|r");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute("data-status", "ready");
  expect(sourceCalls).toHaveLength(3);

  // The folder is renamed: the sources are kept, and the list says why it stopped.
  await rename(dir, dir + " (old)");
  await expect(page.getByTestId("folder-error")).toContainText("Was it moved or renamed?", { timeout: 15_000 });
  await expect(rows).toHaveCount(1);
  await rename(dir + " (old)", dir);
  await expect(page.getByTestId("folder-error")).toHaveCount(0, { timeout: 15_000 });
  await expect(rows).toHaveCount(1);
  expect(sourceCalls).toHaveLength(3);
});

test("a paper without a folder gets one from the Sources list", async ({ page }) => {
  // Don't launch Explorer from a test.
  const opened: string[] = [];
  await page.route("**/api/folder/open", async (route) => {
    opened.push(JSON.parse(route.request().postData() ?? "{}").path);
    await route.fulfill({ json: { ok: true } });
  });
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
  await expect(page.getByTestId("setup-folder")).toBeFocused();
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Delete");
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);

  await page.keyboard.type("|r");
  const row = page.getByTestId("folder-row");
  await expect(row).toContainText("+ Use a sources folder");
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect(row).toContainText("Open the sources folder");
  await expect.poll(() => opened.length).toBe(1);
  expect(opened[0].startsWith(SOURCES_ROOT)).toBe(true);

  await mkdir(opened[0], { recursive: true });
  await copyFile(fixture("chen-2023.txt"), path.join(opened[0], "chen-2023.txt"));
  await expect(page.getByTestId("source-row")).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByTestId("source-row").first()).toContainText("Chen (2023)");
});

test("a folder path that isn't a full path says so", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
  await expect(page.getByTestId("setup-folder")).toBeFocused();
  await page.keyboard.press("Control+A");
  await page.keyboard.type("my sources");
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("|r");
  await expect(page.getByTestId("folder-error")).toContainText("Give the full folder path");
});

test("the folder routes refuse requests from other sites", async () => {
  const url = `http://127.0.0.1:${API_PORT}/api/folder/list`;
  const body = JSON.stringify({ path: SOURCES_ROOT });
  const json = { "content-type": "application/json" };
  expect((await fetch(url, { method: "POST", headers: json, body })).status).toBe(200);
  expect((await fetch(url, { method: "POST", headers: { ...json, origin: "https://evil.example" }, body })).status).toBe(403);
  expect((await fetch(url, { method: "POST", headers: { "content-type": "text/plain" }, body })).status).toBe(403);
  const file = await fetch(`http://127.0.0.1:${API_PORT}/api/folder/file`, {
    method: "POST",
    headers: json,
    body: JSON.stringify({ path: SOURCES_ROOT, name: "..\\..\\secret.txt" }),
  });
  expect(file.status).toBe(400);
});
