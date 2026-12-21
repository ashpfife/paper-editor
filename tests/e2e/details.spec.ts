// Paths the acceptance script doesn't reach: output, setup edits, target
// variants, the "no word" flash, weaker intensity, and the client's own
// give-up timer on a slow server.

import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { beforeCursor, editorFocused, editorText, readLogFromDb, startServer, stopServer, tabTo } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());

async function freshDoc(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
}

const cmd = async (page: Page, key: string) => {
  await page.keyboard.type("|");
  await page.keyboard.type(key);
};

test("word targets: brackets, capitals, trailing space, weaker, no word", async ({ page }) => {
  await freshDoc(page);
  const picker = page.getByTestId("picker");
  const options = page.getByTestId("option");

  // A bracketed phrase: replaced with the brackets gone; one Ctrl+Z restores it.
  await page.keyboard.type("She was [very happy]");
  await cmd(page, "s");
  await page.keyboard.press("Enter");
  await expect(picker).toBeVisible();
  await page.keyboard.press("1");
  expect(await editorText(page)).toBe("She was overjoyed");
  await page.keyboard.press("Control+Z");
  expect(await editorText(page)).toBe("She was [very happy]");
  await page.keyboard.press("End");

  // A capitalized target keeps its capital.
  await page.keyboard.press("Enter");
  await page.keyboard.type("Happy");
  await cmd(page, "s");
  await page.keyboard.press("Enter");
  await expect(picker).toBeVisible();
  await page.keyboard.press("1");
  expect(await beforeCursor(page)).toBe("Pleased");

  // One trailing space is skipped, and the cursor lands after it again.
  await page.keyboard.press("Enter");
  await page.keyboard.type("a big ");
  await cmd(page, "s");
  await page.keyboard.press("Enter");
  await expect(picker).toBeVisible();
  await page.keyboard.press("1");
  expect(await beforeCursor(page)).toBe("a large ");

  // < asks for weaker options.
  await page.keyboard.press("Enter");
  await page.keyboard.type("they were happy");
  await cmd(page, "s");
  await page.keyboard.type("<");
  await page.keyboard.press("Enter");
  await expect(picker).toBeVisible();
  await expect(options.first()).toHaveText(/content/);
  await page.keyboard.press("Escape");

  // Nothing to act on: a one-second "no word", and nothing changes.
  await page.keyboard.press("Enter");
  const before = await editorText(page);
  await cmd(page, "s");
  await page.keyboard.press("Enter");
  await expect(page.locator(".cmd-flash")).toHaveText("no word");
  await expect(page.locator(".cmd-flash")).toBeHidden({ timeout: 2000 });
  expect(await editorText(page)).toBe(before);
});

test("a slow answer is dropped at 2 s and logged as a timeout", async ({ page }) => {
  await freshDoc(page);
  // Hold the synonym response far past the client's 2 s limit.
  await page.route("**/api/synonym", async (route) => {
    await new Promise((r) => setTimeout(r, 5000));
    await route.continue().catch(() => {});
  });
  await page.keyboard.type("The team was happy");
  const t0 = Date.now();
  await cmd(page, "s");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("spinner")).toBeVisible();
  await expect(page.getByTestId("spinner")).toBeHidden({ timeout: 2600 });
  const elapsed = Date.now() - t0;
  expect(elapsed).toBeGreaterThanOrEqual(1800);
  expect(elapsed).toBeLessThan(2600);
  await expect(page.getByTestId("picker")).toBeHidden();
  await page.keyboard.type(" today");
  expect(await editorText(page)).toBe("The team was happy today");
  const log = await readLogFromDb(page);
  expect(log.at(-1)).toMatchObject({ command: "synonym", outcome: "timeout" });
});

test("setup edits re-run requirements; output copies and downloads", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await freshDoc(page);
  await expect(page.locator(".panel")).toContainText("Add your assignment or thesis");

  // T e: add an assignment; the requirements fill in.
  await cmd(page, "e");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.type("Write 900 words. You must cite two sources. Address one counterargument.");
  await page.keyboard.press("Control+Enter");
  await expect(page.locator("[data-testid=requirements] li")).toHaveCount(3);
  await expect(page.getByTestId("status-words")).toContainText("/ 900");

  // Changing it re-runs the call.
  await cmd(page, "e");
  await page.keyboard.press("Control+A");
  await page.keyboard.type("Write 600 words. You must discuss one policy.");
  await page.keyboard.press("Control+Enter");
  await expect(page.locator("[data-testid=requirements] li")).toHaveCount(2);
  await expect(page.getByTestId("status-words")).toContainText("/ 600");
  await expect.poll(() => editorFocused(page)).toBe(true);

  // Some formatted text, by keyboard: a heading, bold, italic.
  await page.keyboard.type("## Remote work");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Costs ");
  await page.keyboard.press("Control+B");
  await page.keyboard.type("move");
  await page.keyboard.press("Control+B");
  await page.keyboard.type(" to ");
  await page.keyboard.press("Control+I");
  await page.keyboard.type("workers");
  await page.keyboard.press("Control+I");
  await page.keyboard.type(".");

  // Copy as rich text.
  await cmd(page, ",");
  await tabTo(page, "copy-rich");
  await page.keyboard.press("Enter");
  await expect(page.locator(".notice")).toHaveText("Copied as rich text.");
  const clip = await page.evaluate(async () => {
    const items = await navigator.clipboard.read();
    const html = await (await items[0].getType("text/html")).text();
    const text = await (await items[0].getType("text/plain")).text();
    return { html, text };
  });
  expect(clip.html).toContain("<h2>Remote work</h2>");
  expect(clip.html).toContain("<strong>move</strong>");
  expect(clip.html).toContain("<em>workers</em>");
  expect(clip.text).toContain("Costs move to workers.");

  // Download Markdown.
  await tabTo(page, "download-md");
  const dl = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  const file = await dl;
  expect(file.suggestedFilename()).toBe("Remote-work.md");
  const md = await readFile((await file.path())!, "utf8");
  expect(md).toBe("## Remote work\n\nCosts **move** to *workers*.\n");

  await page.keyboard.press("Escape");
  await expect.poll(() => editorFocused(page)).toBe(true);
});

test("command first, then highlight: keyboard, mouse, Esc and typing", async ({ page }) => {
  await freshDoc(page);
  const picker = page.getByTestId("picker");
  const hint = page.getByTestId("select-hint");

  // |a, then Shift+arrows over "very happy", then Enter: antonyms for the phrase.
  await page.keyboard.type("She was very happy today");
  for (let i = 0; i < " today".length; i++) await page.keyboard.press("ArrowLeft");
  await cmd(page, "a");
  await expect(hint).toContainText("Antonyms");
  for (let i = 0; i < "very happy".length; i++) await page.keyboard.press("Shift+ArrowLeft");
  await expect(hint).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(picker).toBeVisible();
  await expect(picker).toHaveAttribute("data-command", "antonym");
  await page.keyboard.press("1");
  expect(await editorText(page)).toBe("She was quite unhappy today");

  // |s, then drag the mouse over a word: the options come at once (no Enter).
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("The team was happy.");
  await cmd(page, "s");
  await expect(hint).toContainText("Synonyms");
  await page.locator(".ProseMirror p").nth(1).getByText("The team was happy.").dblclick({ position: { x: 5, y: 5 } });
  await expect(picker).toBeVisible();
  await expect(hint).toBeHidden();
  await page.keyboard.press("Escape");

  // |s > shows "stronger"; Esc cancels with nothing changed.
  await page.keyboard.press("End");
  const before = await editorText(page);
  await cmd(page, "s");
  await page.keyboard.type(">");
  await expect(hint).toContainText("stronger");
  await page.keyboard.press("Escape");
  await expect(hint).toBeHidden();
  expect(await editorText(page)).toBe(before);

  // Typing instead gives up and the key is typed.
  await cmd(page, "s");
  await page.keyboard.type(" Yes");
  await expect(hint).toBeHidden();
  await expect(picker).toBeHidden();
  expect(await editorText(page)).toBe(before + " Yes");
});

test("a highlighted phrase gets rewordings, in context", async ({ page }) => {
  const bodies: any[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/rephrase")) bodies.push(JSON.parse(r.postData() ?? "{}"));
  });
  await freshDoc(page);
  const picker = page.getByTestId("picker");
  const options = page.getByTestId("option");

  await page.keyboard.type("Many firms have made the decision to cut space.");
  await page.keyboard.press("ArrowLeft"); // before the full stop
  for (let i = 0; i < " space".length; i++) await page.keyboard.press("ArrowLeft");
  await cmd(page, "s");
  for (let i = 0; i < "have made the decision to cut".length; i++) await page.keyboard.press("Shift+ArrowLeft");
  await page.keyboard.press("Enter");
  await expect(picker).toBeVisible();
  await expect(picker).toHaveAttribute("data-phrase", "true");
  await expect(picker).toContainText("Rewordings");
  await expect(options.first()).toHaveText(/have chosen to cut/);
  expect(bodies[0]).toMatchObject({
    target: "have made the decision to cut",
    sentence: "Many firms have made the decision to cut space.",
    intensity: null,
  });
  expect(bodies[0]).toHaveProperty("thesis");
  await page.keyboard.press("4");
  expect(await editorText(page)).toBe("Many firms have cut space.");
  // One Ctrl+Z restores the original phrase.
  await page.keyboard.press("Control+Z");
  expect(await editorText(page)).toBe("Many firms have made the decision to cut space.");

  // A single word still gets plain synonyms (not a rewording).
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("They were happy");
  await cmd(page, "s");
  await page.keyboard.press("Enter");
  await expect(picker).toBeVisible();
  await expect(picker).not.toHaveAttribute("data-phrase", "true");
  await page.keyboard.press("Escape");
});
