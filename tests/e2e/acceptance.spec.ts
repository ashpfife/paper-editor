// The spec's acceptance script, step by step, keyboard only. Runs against the
// server in mock mode (canned results), which this test starts and later kills.

import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { editorFocused, editorText, selection, startServer, stopServer } from "./helpers";

test.afterAll(() => stopServer());

test("acceptance script", async ({ page, context }) => {
  await startServer();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const dialogs: string[] = [];
  page.on("dialog", (d) => {
    dialogs.push(d.message());
    void d.dismiss();
  });

  let T = "|";
  let commands = 0; // every command the script runs, for step 16
  const cmd = async (key: string) => {
    await page.keyboard.type(T);
    await page.keyboard.type(key);
    commands++;
  };
  const picker = page.getByTestId("picker");
  const options = page.getByTestId("option");

  // 1. Open the app: a new document's setup screen, cursor in Assignment.
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();

  // 2. Paste an assignment, Tab, thesis, Tab, three points, Ctrl+Enter.
  const assignment =
    "Write a 1,200-1,500 word essay on remote work. You must cite at least three sources. Address one counterargument. Discuss effects on training new hires.";
  await page.evaluate((t) => navigator.clipboard.writeText(t), assignment);
  await page.keyboard.press("Control+V");
  await expect(page.getByTestId("setup-assignment")).toHaveValue(assignment);
  await page.keyboard.press("Tab");
  await page.keyboard.type("Remote work shifts costs from employers to employees.");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Office costs fall for employers");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Training new hires gets harder");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Workers absorb hidden costs");
  const started = Date.now();
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page), { timeout: 1000 }).toBe(true);
  expect(Date.now() - started).toBeLessThan(1000);
  // Requirements arrive in the background.
  await expect(page.locator("[data-testid=requirements] li")).toHaveCount(4);

  // 3. Type, then T s >. Stronger options within 2 s. Press 2.
  await page.keyboard.type("The results made the team happy");
  await cmd("s");
  await page.keyboard.type(">");
  await page.keyboard.press("Enter"); // nothing highlighted: the word before the cursor
  await expect(picker).toBeVisible({ timeout: 2000 });
  await expect(options.nth(1)).toHaveText(/thrilled/);
  await page.keyboard.press("2");
  expect(await editorText(page)).toBe("The results made the team thrilled");
  const afterAccept = await selection(page);
  expect(afterAccept.head).toBe(1 + "The results made the team thrilled".length);

  // 4. Ctrl+Z once: "happy" is back.
  await page.keyboard.press("Control+Z");
  expect(await editorText(page)).toBe("The results made the team happy");
  await page.keyboard.press("End");

  // 5. A word, T s, keep typing " and": picker closes, text as typed.
  await page.keyboard.type(" today");
  await cmd("s");
  await page.keyboard.press("Enter");
  await page.keyboard.type(" and");
  await expect(picker).toBeHidden();
  await expect(page.getByTestId("spinner")).toBeHidden();
  expect(await editorText(page)).toBe("The results made the team happy today and");

  // 6. T T: one literal trigger.
  await page.keyboard.type(T);
  await page.keyboard.type(T);
  expect(await editorText(page)).toBe("The results made the team happy today and|");

  // 7. Select two words with Shift+arrows, then T a: antonyms for the phrase.
  await page.keyboard.type(" She was very happy");
  for (let i = 0; i < "very happy".length; i++) await page.keyboard.press("Shift+ArrowLeft");
  await cmd("a");
  await expect(picker).toBeVisible({ timeout: 2000 });
  await expect(picker).toHaveAttribute("data-command", "antonym");
  await expect(options.first()).toHaveText(/unhappy/);
  await page.keyboard.press("Escape");
  await expect(picker).toBeHidden();
  await page.keyboard.press("End");

  // 8. Finish a paragraph, Enter: requirements update within 10 s; cursor and focus stay.
  await page.keyboard.type(".");
  await page.keyboard.press("Enter");
  const cursorAfterBreak = await selection(page);
  await expect(page.locator("[data-testid=requirements] li:not([data-status=not_started])").first()).toBeVisible({
    timeout: 10_000,
  });
  expect(await selection(page)).toEqual(cursorAfterBreak);
  expect(await editorFocused(page)).toBe(true);

  // 9. T n: three directions naming the draft; 1 sets the status bar, doc unchanged.
  await page.keyboard.type("Remote work lowers office costs for employers.");
  const beforeNext = await editorText(page);
  await cmd("n");
  await expect(picker).toBeVisible({ timeout: 4000 });
  await expect(options).toHaveCount(3);
  for (let i = 0; i < 2; i++) await expect(options.nth(i)).toContainText(/costs|employers/);
  const direction = (await options.first().locator(".opt-text").textContent())!.trim();
  await page.keyboard.press("1");
  await expect(page.getByTestId("status-next")).toContainText(direction);
  expect(await editorText(page)).toBe(beforeNext);

  // 10. T o: three openers of 4-8 words; 3 inserts it; typing continues from its end.
  await cmd("o");
  await expect(picker).toBeVisible({ timeout: 3000 });
  await expect(options).toHaveCount(3);
  const openers = await options.locator(".opt-text").allTextContents();
  for (const o of openers) {
    const n = o.trim().split(/\s+/).length;
    expect(n).toBeGreaterThanOrEqual(4);
    expect(n).toBeLessThanOrEqual(8);
  }
  await page.keyboard.press("3");
  await page.keyboard.type("budget.");
  expect(await editorText(page)).toBe(`${beforeNext} ${openers[2].trim()} budget.`);

  // 11. T p twice: the panel hides and returns.
  await cmd("p");
  await expect(page.getByTestId("panel")).toBeHidden();
  await cmd("p");
  await expect(page.getByTestId("panel")).toBeVisible();

  // (Set-up for 12: a second document to switch to.)
  await cmd("d");
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("Second document");
  const pickDoc = async (title: RegExp) => {
    await expect(page.getByRole("dialog", { name: "Documents" })).toBeVisible();
    for (let i = 0; i < 10; i++) {
      if (title.test((await page.locator(".doclist .row.active").textContent()) ?? "")) break;
      await page.keyboard.press("ArrowDown");
    }
    await expect(page.locator(".doclist .row.active")).toContainText(title);
    await page.keyboard.press("Enter");
  };
  await cmd("d");
  await pickDoc(/^The results/);
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.press("Control+End");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");

  // 12. T d, pick another doc, return the same way: the cursor is where it was.
  // (The arrow keys move the cursor through the browser's selection, which
  // reaches the editor a moment later: wait for both to land.)
  const end = await page.evaluate(() => (window as any).__paper.editor.state.doc.content.size - 1);
  await expect.poll(() => selection(page)).toEqual({ anchor: end - 2, head: end - 2 });
  const cursorBefore = await selection(page);
  await cmd("d");
  await pickDoc(/^Second document/);
  await expect.poll(() => editorText(page)).toBe("Second document");
  await cmd("d");
  await pickDoc(/^The results/);
  await expect.poll(() => editorFocused(page)).toBe(true);
  expect(await selection(page)).toEqual(cursorBefore);
  await page.keyboard.press("Control+End");

  // 13. T , : change the trigger to backslash; repeat step 3 with it.
  await cmd(",");
  await expect(page.getByTestId("settings-trigger")).toBeFocused();
  await page.keyboard.type("\\");
  await expect(page.getByTestId("settings-trigger")).toHaveValue("\\");
  await page.keyboard.press("Escape");
  await expect.poll(() => editorFocused(page)).toBe(true);
  T = "\\";
  await page.keyboard.press("Enter");
  await page.keyboard.type("The results made the team happy");
  await cmd("s");
  await page.keyboard.type(">");
  await page.keyboard.press("Enter"); // nothing highlighted: the word before the cursor
  await expect(picker).toBeVisible({ timeout: 2000 });
  await page.keyboard.press("2");
  expect(await editorText(page)).toMatch(/The results made the team thrilled$/);

  // 14. Stop the server, T s: spinner gone within 2 s, no dialog, typing not blocked.
  stopServer();
  await page.keyboard.type(" and cheerful");
  await cmd("s");
  await page.keyboard.press("Enter");
  await page.keyboard.type(" still");
  await expect(page.getByTestId("spinner")).toBeHidden({ timeout: 2000 });
  await expect(picker).toBeHidden();
  expect(await editorText(page)).toMatch(/thrilled and cheerful still$/);
  expect(dialogs).toEqual([]);
  // A command with no answer: spinner shows, then goes within 2 s.
  await page.keyboard.type(" gladly");
  await cmd("s");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("spinner")).toBeHidden({ timeout: 2000 });
  await page.keyboard.type(" typed");
  expect(await editorText(page)).toMatch(/still gladly typed$/);
  expect(dialogs).toEqual([]);

  // 15. Reload: document, setup and settings intact.
  const textBefore = await editorText(page);
  await page.waitForTimeout(1300); // autosave fires 1 s after the last change
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!(window as any).__paper?.editor)).toBe(true);
  await expect.poll(() => editorText(page)).toBe(textBefore);
  await expect(page.locator(".thesis")).toHaveText("Remote work shifts costs from employers to employees.");
  await expect(page.locator(".points li")).toHaveCount(3);
  await expect(page.locator("[data-testid=requirements] li")).toHaveCount(4);
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type(T); // still the backslash trigger
  await expect(page.getByTestId("hint")).toBeVisible();
  await page.keyboard.press("Escape");

  // 16. Export the log: one event per command used, no draft text.
  await cmd(",");
  await expect(page.getByTestId("settings-trigger")).toBeFocused();
  for (let i = 0; i < 30; i++) {
    if (await page.getByTestId("export-log").evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(page.getByTestId("export-log")).toBeFocused();
  const downloadPromise = page.waitForEvent("download");
  await page.keyboard.press("Enter");
  const download = await downloadPromise;
  const raw = await readFile((await download.path())!, "utf8");
  const events = JSON.parse(raw) as Record<string, unknown>[];
  expect(events).toHaveLength(commands);
  for (const word of ["results", "happy", "thrilled", "Remote", "costs", "Second", "budget"]) {
    expect(raw).not.toContain(word);
  }
  const allowed = new Set(["ts", "docId", "command", "modifier", "latencyMs", "outcome", "pickedIndex"]);
  for (const e of events) for (const k of Object.keys(e)) expect(allowed.has(k)).toBe(true);
  expect(events[0]).toMatchObject({ command: "synonym", modifier: ">", outcome: "accepted", pickedIndex: 1 });
});
