// Inkling as a word processor: fonts, sizes, underline, colour, highlight,
// alignment, lists, checklists, tables, links, page breaks, and the spelling
// and grammar check, all from the format bar and the keys, and all carried
// into the Word export.

import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import JSZip from "jszip";
import { editorFocused, shot, startServer, stopServer } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());

async function startPaper(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
}

const html = (page: Page) => page.evaluate(() => (window as any).__paper.editor.getHTML() as string);
const json = (page: Page) => page.evaluate(() => JSON.stringify((window as any).__paper.editor.getJSON()));

/** Selects the last `n` characters typed. */
async function selectBack(page: Page, n: number) {
  for (let i = 0; i < n; i++) await page.keyboard.press("Shift+ArrowLeft");
}

test("format bar: fonts, sizes, styles, colours, alignment, lists, tables, links", async ({ page }) => {
  await startPaper(page);
  await expect(page.getByTestId("formatbar")).toBeVisible();

  // ---- font and size on a selection; the bar shows what's selected
  await page.keyboard.type("Remote work");
  await selectBack(page, 11);
  await page.getByTestId("fb-font").click();
  await page.getByTestId("font-georgia").click();
  expect(await editorFocused(page)).toBe(true);
  await expect(page.getByTestId("fb-font")).toContainText("Georgia");
  await page.getByTestId("fb-size").click();
  await page.getByTestId("fb-size").fill("18");
  await page.keyboard.press("Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await expect(page.getByTestId("fb-size")).toHaveValue("18");
  await page.getByTestId("fb-size-up").click();
  await expect(page.getByTestId("fb-size")).toHaveValue("20");
  // Ctrl+Shift+< with text selected sizes the text, not the page.
  await page.keyboard.press("Control+Shift+Comma");
  await expect(page.getByTestId("fb-size")).toHaveValue("18");
  await expect(page.getByTestId("text-size")).toHaveText("19px");
  expect(await html(page)).toContain('data-font="Georgia" data-size="18"');

  // ---- underline, strikethrough, colour, highlight
  await page.keyboard.press("Control+u");
  await expect(page.getByTestId("tb-underline")).toHaveAttribute("aria-pressed", "true");
  await page.getByTestId("fb-color").click();
  await page.getByRole("button", { name: "Red", exact: true }).click();
  await page.getByTestId("fb-highlight").click();
  await page.getByRole("button", { name: "Yellow", exact: true }).click();
  expect(await editorFocused(page)).toBe(true);
  let h = await html(page);
  expect(h).toContain("<u>");
  expect(h).toContain("color: rgb(198, 40, 40)");
  expect(h).toContain('data-color="#fff176"');
  // Clear formatting takes it all off.
  await page.keyboard.press("Control+Backslash");
  h = await html(page);
  expect(h).not.toContain("<u>");
  expect(h).not.toContain("data-size");
  expect(h).not.toContain("<mark");
  await page.keyboard.press("End");

  // ---- alignment
  await page.getByTestId("fb-align").click();
  await page.getByTestId("align-center").click();
  expect(await html(page)).toContain('style="text-align: center;"');
  await page.keyboard.press("Control+Shift+l");
  expect(await html(page)).not.toContain("text-align");

  // ---- bulleted list, nested with Tab, out with Shift+Tab, ended with Enter on an empty item
  await page.keyboard.press("Enter");
  await page.getByTestId("tb-bullet-list").click();
  await expect(page.getByTestId("tb-bullet-list")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.type("Rent");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Heating");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.type("Internet");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("tb-bullet-list")).toHaveAttribute("aria-pressed", "false");
  expect(await html(page)).toContain("<ul><li><p>Rent</p><ul><li><p>Heating</p></li></ul></li><li><p>Internet</p></li></ul>");
  // Numbered list from the keys; "1. " typed at the start of a line works too.
  await page.keyboard.press("Control+Shift+7");
  await page.keyboard.type("First");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Second");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  expect(await html(page)).toContain("<ol><li><p>First</p></li><li><p>Second</p></li></ol>");
  await page.keyboard.type("1. Typed");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  expect(await html(page)).toContain("<ol><li><p>Typed</p></li></ol>");

  // ---- a checklist, ticked
  await page.keyboard.press("Control+Shift+9");
  await page.keyboard.type("Find sources");
  await page.locator('.prose ul[data-type="taskList"] input[type="checkbox"]').first().check();
  expect(await json(page)).toContain('"checked":true');
  await page.locator(".prose").press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");

  // ---- a table from the grid: Tab moves cell to cell, and adds a row at the end
  await page.getByTestId("fb-table").click();
  await page.getByTestId("table-cell-2-2").click();
  await expect(page.locator(".prose table")).toHaveCount(1);
  await expect(page.locator(".prose table tr")).toHaveCount(2);
  await page.keyboard.type("Cost");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Who pays");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Office");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Worker");
  await page.keyboard.press("Tab");
  await expect(page.locator(".prose table tr")).toHaveCount(3);
  await expect(page.locator(".prose table th")).toHaveCount(2);
  // In a table, the table button has the row and column tools.
  await page.getByTestId("fb-table").click();
  await page.getByTestId("table-col-right").click();
  await expect(page.locator(".prose table tr").first().locator("th")).toHaveCount(3);
  await page.getByTestId("fb-table").click();
  await page.getByTestId("table-row-delete").click();
  await expect(page.locator(".prose table tr")).toHaveCount(2);

  // ---- a link with Ctrl+K: new text, then the card under it
  await page.locator(".prose > p").last().click();
  await page.keyboard.press("Control+End");
  await page.keyboard.type("See ");
  await page.keyboard.press("Control+k");
  await expect(page.getByTestId("link-editor")).toBeVisible();
  await page.getByTestId("link-text").fill("the study");
  await page.getByTestId("link-url").fill("not a link");
  await page.getByTestId("link-apply").click();
  await expect(page.getByTestId("link-editor")).toContainText("Type a web address");
  await page.getByTestId("link-url").fill("example.com/study");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("link-editor")).toHaveCount(0);
  expect(await editorFocused(page)).toBe(true);
  await page.keyboard.type(" today.");
  expect(await html(page)).toContain('<a target="_blank" rel="noopener noreferrer nofollow" href="https://example.com/study">the study</a> today.');
  await page.locator(".prose a").click();
  await expect(page.getByTestId("link-bubble")).toBeVisible();
  await expect(page.getByTestId("link-open")).toHaveText("example.com/study");
  await page.getByTestId("link-remove").click();
  await expect(page.locator(".prose a")).toHaveCount(0);

  // ---- page break (Ctrl+Enter), and a picture from a file
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Control+Enter");
  await expect(page.locator(".prose .page-break")).toHaveCount(1);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAEklEQVR4nGP4z8AARAwMDAwMAAC8AP+3H6JXAAAAAElFTkSuQmCC",
    "base64",
  );
  await page.getByTestId("image-input").setInputFiles({ name: "chart.png", mimeType: "image/png", buffer: png });
  await expect(page.locator(".prose img")).toHaveCount(1);
  await expect(page.locator(".prose img")).toHaveAttribute("alt", "chart");

  // ---- all of it goes into the Word file
  await page.getByTestId("tb-export").click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("export-docx").click()]);
  const zip = await JSZip.loadAsync(await readFile((await download.path())!));
  const xml = await zip.file("word/document.xml")!.async("string");
  expect(xml).toContain("<w:numPr>");
  expect(xml).toContain("<w:tbl>");
  expect(xml).toContain("☒");
  expect(xml).toContain('<w:br w:type="page"/>');
  expect(xml).toContain("<pic:pic");
  expect(Object.keys(zip.files).some((f) => f.startsWith("word/media/"))).toBe(true);

  // ---- the palette knows the new commands
  await page.locator(".prose > p").first().click();
  await page.keyboard.press("Control+Slash");
  await page.keyboard.type("strikethrough");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("palette")).toHaveCount(0);
});

test("AI proofreading: off until asked, suggests, fixes clear mistakes, puts them back", async ({ page }) => {
  const sent: any[] = [];
  page.on("request", (r) => r.url().endsWith("/api/proofread") && sent.push(JSON.parse(r.postData() ?? "{}")));
  await startPaper(page);
  await page.keyboard.type("They could of stayed at home all year.");
  await page.keyboard.press("Enter");
  await page.keyboard.type("There were less workers in the office.");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1500);
  expect(sent).toHaveLength(0);

  // Suggest: both paragraphs are read, once, and the one that needs the writer is only marked.
  await page.getByTestId("fb-check").click();
  await page.getByTestId("proof-suggest").click();
  await expect(page.locator(".lint-ai", { hasText: "less" })).toHaveCount(1, { timeout: 15_000 });
  expect(sent.flatMap((b) => b.paragraphs)).toEqual(["They could of stayed at home all year.", "There were less workers in the office."]);
  await expect(page.locator(".prose")).toContainText("could of");
  await page.locator(".lint-ai", { hasText: "less" }).click();
  await expect(page.getByTestId("check-card")).toContainText("Workers can be counted.");
  await shot(page, "proof-card");
  await page.getByTestId("check-ignore").click();
  await expect(page.locator(".lint-ai", { hasText: "less" })).toHaveCount(0);

  // Fix: a clear mistake goes by itself once the cursor is elsewhere, and says so.
  await page.keyboard.press("Control+/");
  await page.keyboard.type("proofreading fix clear mistakes");
  await page.keyboard.press("Enter");
  await expect(page.locator(".prose p").first()).toHaveText("They could have stayed at home all year.", { timeout: 15_000 });
  await expect(page.locator(".lint-fixed")).toHaveText(["have"]);
  await expect(page.getByTestId("toast").last()).toContainText("Fixed “of”.");
  await shot(page, "proof-fixed");
  // One click shows what it was, another puts it back, and it isn't fixed again.
  await page.locator(".lint-fixed").click();
  await expect(page.getByTestId("check-card")).toContainText("Fixed for you");
  await page.getByTestId("check-fix").click();
  await expect(page.locator(".prose p").first()).toHaveText("They could of stayed at home all year.");
  await page.keyboard.press("Control+End");
  await page.waitForTimeout(2500);
  await expect(page.locator(".prose p").first()).toHaveText("They could of stayed at home all year.");

  // The paragraph being written is left alone until the writer moves on; Ctrl+Z takes a fix back for good.
  await page.keyboard.type("Some of them loose their patience.");
  await page.waitForTimeout(1500);
  await expect(page.locator(".prose")).toContainText("loose their");
  await page.keyboard.press("Enter");
  await expect(page.locator(".prose")).toContainText("lose their patience", { timeout: 15_000 });
  await page.keyboard.press("Control+z");
  await expect(page.locator(".prose")).toContainText("loose their");
  await page.waitForTimeout(2500);
  await expect(page.locator(".prose")).toContainText("loose their");
  // Nothing was read twice.
  const all = sent.flatMap((b) => b.paragraphs);
  expect(new Set(all).size).toBe(all.length);
});

test("spelling: names and terms the paper vouches for aren't marked", async ({ page }) => {
  await startPaper(page);
  await page.evaluate(() =>
    (window as any).__paper.editor.commands.setContent(
      "<p>As Riggan writes, the picaro plays (qtd. in Riggan 45).</p><p>The <em>pícaro</em> is a pose.</p><p>They met at Chamounix, and left Chamounix at dawn.</p><p>It was a recieved idea from Zorblatt.</p>",
    ),
  );
  await expect(page.locator(".lint-spelling", { hasText: "recieved" })).toHaveCount(1, { timeout: 30_000 });
  await expect(page.locator(".lint-spelling", { hasText: "Zorblatt" })).toHaveCount(1);
  for (const w of ["Riggan", "qtd", "pícaro", "Chamounix"]) await expect(page.locator(".lint-spelling", { hasText: w })).toHaveCount(0);
});

test("AI proofreading puts real words in the dictionary, and a word taken out stays out", async ({ page }) => {
  const sent: any[] = [];
  page.on("request", (r) => r.url().endsWith("/api/words") && sent.push(...JSON.parse(r.postData() ?? "{}").words));
  await startPaper(page);
  await page.keyboard.type("Heteroglossia is what Zorblatt's critics recieved.");
  await page.keyboard.press("Enter");
  await expect(page.locator(".lint-spelling")).toHaveCount(3, { timeout: 30_000 });
  await page.waitForTimeout(1500);
  expect(sent).toHaveLength(0); // off until asked

  await page.getByTestId("fb-check").click();
  await page.getByTestId("proof-suggest").click();
  await expect(page.locator(".lint-spelling")).toHaveText(["recieved"], { timeout: 15_000 });
  expect(sent.map((w) => w.word)).toEqual(["Heteroglossia", "Zorblatt", "recieved"]);
  await expect(page.getByTestId("toast").last()).toContainText("to your dictionary.");
  await shot(page, "dict-toast");

  // Settings shows what it added; one taken out is marked again and isn't looked up twice.
  await page.keyboard.press("Control+/");
  await page.keyboard.type("spelling language");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("dict-word")).toHaveText(["heteroglossia", "Zorblatt"]);
  await shot(page, "dict-settings");
  await page.getByRole("button", { name: "Remove Zorblatt" }).click();
  await page.keyboard.press("Escape");
  await expect(page.locator(".lint-spelling")).toHaveText([/Zorblatt/, "recieved"], { timeout: 15_000 });
  await page.waitForTimeout(2000);
  await expect(page.locator(".lint-spelling")).toHaveCount(2);
  expect(sent).toHaveLength(3);
});

test("spelling and grammar: underlines, suggestions, ignore, dictionary, F7", async ({ page }) => {
  await startPaper(page);
  await page.keyboard.type("I recieved teh letter. This is a apple.");
  // Checked on this computer: the marks come once the checker has started.
  await expect(page.locator(".lint-spelling")).toHaveCount(2, { timeout: 30_000 });
  await expect(page.locator(".lint-grammar")).toHaveCount(1);
  await expect(page.getByTestId("fb-check")).toContainText("3");
  // Inkling's own check replaces the browser's squiggles.
  await expect(page.getByTestId("editor")).toHaveAttribute("spellcheck", "false");

  // Click a mark: the card, and a fix.
  await page.locator(".lint-spelling", { hasText: "recieved" }).click();
  await expect(page.getByTestId("check-card")).toBeVisible();
  await expect(page.getByTestId("check-card")).toContainText("Spelling");
  await page.getByTestId("check-fix").first().click();
  await expect(page.getByTestId("check-card")).toHaveCount(0);
  await expect(page.locator(".prose")).toContainText("I received teh letter.");
  await expect(page.locator(".lint-spelling")).toHaveCount(1);

  // F7: the next problem, selected, with the first fix ready for Enter.
  await page.keyboard.press("Control+Home");
  await page.keyboard.press("F7");
  await expect(page.getByTestId("check-card")).toBeVisible();
  await expect(page.getByTestId("check-fix").first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator(".prose")).toContainText("I received the letter.");

  // Ignore the grammar one.
  await expect(page.locator(".lint-grammar")).toHaveCount(1);
  await page.locator(".lint-grammar").click({ button: "right" });
  await expect(page.getByTestId("check-card")).toBeVisible();
  await page.getByTestId("check-ignore").click();
  await expect(page.locator(".lint")).toHaveCount(0);
  await expect(page.getByTestId("fb-check")).toContainText("0");

  // A name the dictionary doesn't know: add it, and it's in Settings, where it can be removed.
  await page.keyboard.press("Control+End");
  await page.keyboard.type(" Ask Zorblatt about it. ");
  await expect(page.locator(".lint-spelling", { hasText: "Zorblatt" })).toHaveCount(1, { timeout: 15_000 });
  await page.locator(".lint-spelling", { hasText: "Zorblatt" }).click();
  await page.getByTestId("check-add").click();
  await expect(page.locator(".lint-spelling")).toHaveCount(0);
  await page.getByTestId("fb-check").click();
  await page.getByRole("menuitem", { name: /Language and dictionary/ }).click();
  await expect(page.getByTestId("dict-word")).toHaveText(["Zorblatt"]);
  await page.getByRole("button", { name: "Remove Zorblatt" }).click();
  await expect(page.getByTestId("dict-word")).toHaveCount(0);
  // Turning it off brings back the browser's own spelling check.
  await page.getByTestId("check-on").uncheck();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("editor")).toHaveAttribute("spellcheck", "true");
  await expect(page.locator(".lint")).toHaveCount(0);
  await expect(page.getByTestId("fb-check")).toContainText("Off");
});
