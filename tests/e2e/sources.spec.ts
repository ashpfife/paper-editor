// Sources, keyboard only, in demo mode: add files from setup and from the
// Sources list (text, PDF, Word), paste text, read the points, remove one,
// see them in the panel and in "next", re-read after a thesis change, reload.

import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import { editorFocused, startServer, stopServer, catchFileChoosers } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());
catchFileChoosers();

const fixture = (name: string) => path.join("tests", "fixtures", name);

async function chooseFiles(page: Page, press: () => Promise<void>, files: string[] | { name: string; mimeType: string; buffer: Buffer }) {
  const chooser = page.waitForEvent("filechooser");
  await press();
  await (await chooser).setFiles(files);
}

test("add, read, use and remove sources", async ({ page }) => {
  const sourceCalls: string[] = [];
  const poolCalls: string[] = [];
  const nextBodies: string[] = [];
  page.on("request", (r) => {
    // Reading is two requests: the whole source once, then picks for the thesis.
    if (r.url().endsWith("/api/source-pool")) poolCalls.push(r.postData() ?? "");
    if (r.url().endsWith("/api/source-rank")) sourceCalls.push(r.postData() ?? "");
    if (r.url().endsWith("/api/next")) nextBodies.push(r.postData() ?? "");
  });
  const cmd = async (key: string) => {
    await page.keyboard.type("|");
    await page.keyboard.type(key);
  };
  const rows = page.getByTestId("source-row");

  // Setup: assignment, thesis, points, then add two files from the setup screen.
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.type("Write 1,000 words on remote work. You must cite at least two sources.");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Remote work shifts hidden costs from employers to employees.");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Office costs fall for employers");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Workers absorb home office costs");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Training new hires gets harder");
  await page.keyboard.press("Tab");
  // A new paper is offered its own sources folder.
  await expect(page.getByTestId("setup-folder")).toBeFocused();
  await expect(page.getByTestId("setup-folder")).toHaveValue(/paper-editor-e2e-\d+[\\/]Paper \d{4}-\d\d-\d\d \d{4}$/);
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("setup-add-sources")).toBeFocused();
  await chooseFiles(page, () => page.keyboard.press("Enter"), [fixture("chen-2023.txt"), fixture("ruiz-2022.pdf")]);
  await expect(page.getByTestId("setup-source-names")).toHaveText(/chen-2023\.txt, ruiz-2022\.pdf/);
  // Held while setup is open: nothing is read against a thesis not yet saved.
  expect(sourceCalls).toHaveLength(0);
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);

  // T r: both are read; the PDF's points carry page numbers.
  await cmd("r");
  await expect(page.getByTestId("sources")).toBeFocused();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toHaveAttribute("data-status", "ready");
  await expect(rows.nth(1)).toHaveAttribute("data-status", "ready");
  expect(sourceCalls).toHaveLength(2);
  expect(sourceCalls[0]).toContain("Remote work shifts hidden costs");
  await expect(rows.nth(0)).toContainText("Chen (2023)");
  await expect(rows.nth(1)).toContainText("Ruiz (2022)");

  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown"); // row 4: the PDF
  await page.keyboard.press("Enter");
  const detail = page.getByTestId("source-detail");
  await expect(detail).toBeFocused();
  await expect(detail.locator("h1")).toHaveText("Hybrid Work and Hidden Costs");
  await expect(detail.getByTestId("source-point").first()).toContainText("p. 1");
  await expect(detail).toContainText("challenges your thesis");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("sources")).toBeFocused();

  // The folder row shows this paper's folder.
  await expect(page.getByTestId("folder-row")).toContainText("Open the sources folder");

  // A Word file from the list.
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await chooseFiles(page, () => page.keyboard.press("Enter"), [fixture("okafor-2021.docx")]);
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(2)).toHaveAttribute("data-status", "ready");
  await expect(rows.nth(2)).toContainText("Okafor (2021)");

  // A file type it can't read says why, and adds nothing.
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await chooseFiles(page, () => page.keyboard.press("Enter"), {
    name: "slides.pptx",
    mimeType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    buffer: Buffer.from([80, 75, 3, 4]),
  });
  await expect(page.getByRole("alert")).toContainText("slides.pptx: Only PDF, Word (.docx), text, Markdown and image");
  await expect(rows).toHaveCount(3);

  // Pasted text.
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("paste-name")).toBeFocused();
  await page.keyboard.type("Class notes");
  await page.keyboard.press("Tab");
  await page.keyboard.type(
    "Several students argued that remote work saves employers money on office space. Others pointed out that workers pay for internet and heating at home.",
  );
  await page.keyboard.press("Control+Enter");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(3)).toHaveAttribute("data-status", "ready");

  // Delete twice removes the highlighted source.
  await page.keyboard.press("End");
  await page.keyboard.press("Delete");
  await expect(rows.nth(3)).toContainText("Delete again to remove");
  await page.keyboard.press("Delete");
  await expect(rows).toHaveCount(3);

  await page.keyboard.press("Escape");
  await expect.poll(() => editorFocused(page)).toBe(true);

  // The panel shows the sources' best points for the point being written.
  const panel = page.getByTestId("panel-sources");
  await expect(panel).toContainText("3 sources");
  await expect(panel.locator(".src-picks li").first()).toBeVisible();

  // "next" gets the sources and can send the writer to one.
  await page.keyboard.type("Remote work lowers office costs for employers.");
  await cmd("n");
  await expect(page.getByTestId("picker")).toBeVisible();
  await expect(page.locator(".opt-tag").filter({ hasText: /^source$/ })).toHaveCount(1);
  expect(nextBodies.at(-1)).toContain('"sources":[{"label":"S1","cite":"Chen (2023)"');
  await page.keyboard.press("Escape");

  // A new thesis: every source's points are picked again for it, from what
  // was kept of the first reading. No source is sent in full again.
  const before = sourceCalls.length;
  const poolsBefore = poolCalls.length;
  // Each source was read in full once, the pasted notes (since removed) too.
  expect(poolCalls.map((c) => JSON.parse(c).name)).toEqual(["chen-2023.txt", "ruiz-2022.pdf", "okafor-2021.docx", "Class notes"]);
  await cmd("e");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Control+A");
  await page.keyboard.type("Remote work helps employers more than it helps new hires.");
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => sourceCalls.length).toBe(before + 3);
  expect(sourceCalls.at(-1)).toContain("helps employers more than it helps new hires");
  expect(poolCalls).toHaveLength(poolsBefore);

  // Reload: the sources and their readings are still there.
  await page.waitForTimeout(1300);
  await page.reload();
  await expect.poll(() => editorFocused(page)).toBe(true);
  await cmd("r");
  await expect(rows).toHaveCount(3);
  for (let i = 0; i < 3; i++) await expect(rows.nth(i)).toHaveAttribute("data-status", "ready");
});
