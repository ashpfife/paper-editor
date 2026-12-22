// The parts that make Inkling easy to pick up: the toolbar, the command
// palette, the guide, find and replace, exports, appearance, focus mode, and
// managing papers on Home (delete with undo, duplicate, search).

import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { editorFocused, editorText, startServer, stopServer } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());

async function startPaper(page: Page, thesis: string) {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.type(thesis);
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
}

test("toolbar, palette, guide, find and replace, exports, appearance", async ({ page }) => {
  await startPaper(page, "Remote work shifts hidden costs to workers.");
  await page.keyboard.type("Remote work saves money. Remote work costs money too.");
  await expect(page.getByTestId("toolbar")).toBeVisible();
  await expect(page.getByTestId("tb-title")).toHaveText("Remote work saves money. Remote work costs money too.");

  // ---- formatting from the toolbar keeps the cursor in the draft
  await page.keyboard.press("Shift+Home");
  await page.getByTestId("tb-bold").click();
  await expect(page.getByTestId("tb-bold")).toHaveAttribute("aria-pressed", "true");
  expect(await editorFocused(page)).toBe(true);
  await page.getByTestId("tb-undo").click();
  await expect(page.getByTestId("tb-bold")).toHaveAttribute("aria-pressed", "false");
  await page.keyboard.press("End");

  // ---- the writing helpers run from buttons the same as from keys
  await page.getByTestId("tb-opener").click();
  await expect(page.getByTestId("picker")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("picker")).toHaveCount(0);

  // ---- command palette: type, Enter
  await page.keyboard.press("Control+Slash");
  await expect(page.getByTestId("palette")).toBeVisible();
  await page.keyboard.type("guide");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("help")).toBeVisible();
  await expect(page.getByTestId("help")).toContainText("How Inkling works");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("help")).toHaveCount(0);
  await page.keyboard.press("F1");
  await expect(page.getByTestId("help")).toBeVisible();
  await page.keyboard.press("Escape");

  // ---- find and replace
  await page.keyboard.press("Control+f");
  await expect(page.getByTestId("find-input")).toBeFocused();
  await page.keyboard.type("remote");
  await expect(page.getByTestId("find-count")).toHaveText("1 of 2");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("find-count")).toHaveText("2 of 2");
  await expect(page.locator(".find-match")).toHaveCount(2);
  await page.keyboard.press("Control+h");
  await page.getByTestId("replace-input").fill("Hybrid");
  await page.getByTestId("replace-all").click();
  expect(await editorText(page)).toBe("Hybrid work saves money. Hybrid work costs money too.");
  await expect(page.getByTestId("find-count")).toHaveText("No results");
  await page.getByTestId("find-input").press("Escape");
  await expect(page.getByTestId("findbar")).toHaveCount(0);
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.press("Control+z");
  expect(await editorText(page)).toBe("Remote work saves money. Remote work costs money too.");

  // ---- exports: Word and plain text
  await page.getByTestId("tb-export").click();
  const [docx] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-docx").click()]);
  expect(docx.suggestedFilename()).toMatch(/\.docx$/);
  const bytes = await readFile((await docx.path())!);
  expect(bytes.subarray(0, 2).toString()).toBe("PK"); // a .docx is a zip
  await page.getByTestId("tb-export").click();
  const [txt] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-txt").click()]);
  expect(await readFile((await txt.path())!, "utf8")).toBe("Remote work saves money. Remote work costs money too.\n");

  // ---- word count popover
  await page.getByTestId("status-words").click();
  await expect(page.getByTestId("stats")).toContainText("Sentences");
  await page.keyboard.press("Escape");

  // ---- appearance: dark theme and the class-paper style, kept after a reload
  await page.keyboard.press("Control+,");
  await page.getByTestId("theme-dark").click();
  await page.getByTestId("preset-mla").click();
  await page.keyboard.press("Escape");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const lh = () => page.getByTestId("editor").evaluate((el) => getComputedStyle(el).fontFamily);
  expect(await lh()).toContain("Times New Roman");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

  // ---- focus mode hides everything but the page
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.press("Control+Shift+F");
  await expect(page.getByTestId("toolbar")).toHaveCount(0);
  await expect(page.getByTestId("panel")).toHaveCount(0);
  await page.getByTestId("focus-exit").click();
  await expect(page.getByTestId("toolbar")).toBeVisible();
});

test("Home: search, duplicate, delete with undo", async ({ page }) => {
  await startPaper(page, "First thesis.");
  await page.keyboard.type("Alpha paper about bees.");
  await page.keyboard.press("Control+Shift+H");
  await expect(page.getByTestId("home")).toBeVisible();
  await page.getByTestId("home-new").click();
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("Beta paper about wasps.");
  await page.getByTestId("go-home").click();
  await expect(page.getByTestId("home-doc")).toHaveCount(2);

  // Typing in the list searches.
  await page.getByRole("listbox", { name: "Papers" }).press("w");
  await page.keyboard.type("asps");
  await expect(page.getByTestId("home-doc")).toHaveCount(1);
  await expect(page.getByTestId("home-doc")).toContainText("Beta paper");
  await page.getByTestId("home-search").fill("");
  await expect(page.getByTestId("home-doc")).toHaveCount(2);

  // Duplicate, then delete the copy and undo, then delete it for good.
  await page.getByTestId("home-doc").filter({ hasText: "Alpha" }).hover();
  await page.getByTestId("home-doc").filter({ hasText: "Alpha" }).getByTestId("home-duplicate").click();
  await expect(page.getByTestId("home-doc")).toHaveCount(3);
  const copy = page.getByTestId("home-doc").filter({ hasText: "(copy)" });
  await copy.hover();
  await copy.getByTestId("home-delete").click();
  await page.getByTestId("home-delete-yes").click();
  await expect(page.getByTestId("home-doc")).toHaveCount(2);
  await page.getByTestId("toast").getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTestId("home-doc")).toHaveCount(3);

  // From the keyboard: Delete asks, Enter confirms.
  await page.getByTestId("home-doc").filter({ hasText: "(copy)" }).click();
  await page.getByRole("listbox", { name: "Papers" }).press("Delete");
  await expect(page.getByTestId("home-delete-yes")).toBeVisible();
  await page.getByRole("listbox", { name: "Papers" }).press("Enter");
  await expect(page.getByTestId("home-doc")).toHaveCount(2);
  await expect(page.getByTestId("home-doc").filter({ hasText: "(copy)" })).toHaveCount(0);
});
