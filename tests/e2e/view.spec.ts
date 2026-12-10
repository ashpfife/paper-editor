// The view: zoom and text size (keys and status-bar buttons), Tab / Shift+Tab
// paragraph indents, and dragging the chat and side-panel edges. All of it
// survives a reload.

import { test, expect, type Page } from "@playwright/test";
import { editorFocused, startServer, stopServer } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());

const prose = (page: Page) => page.getByTestId("editor");
const fontPx = (page: Page) => prose(page).evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
const pageWidth = (page: Page) => page.locator(".editor").evaluate((el) => el.getBoundingClientRect().width);
const width = (page: Page, sel: string) => page.locator(sel).evaluate((el) => Math.round(el.getBoundingClientRect().width));
const paraAttrs = (page: Page) =>
  page.evaluate(() =>
    ((window as any).__paper.editor.getJSON().content as any[]).map((n) => `${n.attrs?.firstLine ? "F" : "-"}${n.attrs?.indent ?? 0}`),
  );

test("zoom, text size, indents and side widths", async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.type("Remote work shifts hidden costs from employers to employees.");
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("First paragraph of the paper.");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Second paragraph.");

  // ---- zoom: Ctrl+= scales text and page width together; Ctrl+0 resets.
  expect(await fontPx(page)).toBe(19);
  const w100 = await pageWidth(page);
  await page.keyboard.press("Control+Equal");
  await expect(page.getByTestId("zoom-level")).toHaveText("110%");
  expect(await fontPx(page)).toBeCloseTo(20.9, 1);
  expect(await pageWidth(page)).toBeCloseTo(w100 * 1.1, 0);
  await page.keyboard.press("Control+Minus");
  await page.keyboard.press("Control+Minus");
  await expect(page.getByTestId("zoom-level")).toHaveText("90%");
  await page.keyboard.press("Control+0");
  await expect(page.getByTestId("zoom-level")).toHaveText("100%");
  await page.getByTestId("zoom-in").click();
  await expect(page.getByTestId("zoom-level")).toHaveText("110%");
  expect(await editorFocused(page)).toBe(true); // the buttons leave the cursor in the draft
  await page.getByTestId("zoom-level").click();
  await expect(page.getByTestId("zoom-level")).toHaveText("100%");

  // ---- text size: Ctrl+Shift+> / < change the text, not the page width.
  await page.keyboard.press("Control+Shift+Period");
  await page.keyboard.press("Control+Shift+Period");
  await expect(page.getByTestId("text-size")).toHaveText("21px");
  expect(await fontPx(page)).toBe(21);
  expect(await pageWidth(page)).toBeCloseTo(w100, 0);
  await page.getByTestId("text-smaller").click();
  await expect(page.getByTestId("text-size")).toHaveText("20px");
  // Typing still goes to the draft.
  await page.keyboard.type(" More.");
  expect(await prose(page).textContent()).toContain("Second paragraph. More.");

  // ---- indents: Tab = first line, Tab again = whole paragraph; Shift+Tab back.
  await page.keyboard.press("Tab");
  expect(await paraAttrs(page)).toEqual(["-0", "F0"]);
  await expect(prose(page).locator("p").nth(1)).toHaveCSS("text-indent", "50px"); // 2.5em at 20px
  await page.keyboard.press("Tab");
  expect(await paraAttrs(page)).toEqual(["-0", "F1"]);
  await page.keyboard.press("Shift+Tab");
  expect(await paraAttrs(page)).toEqual(["-0", "F0"]);
  expect(await editorFocused(page)).toBe(true); // Tab never leaves the page
  expect(await prose(page).textContent()).not.toContain("\t");
  // Ctrl+Z takes an indent back.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Control+z");
  expect(await paraAttrs(page)).toEqual(["-0", "F0"]);

  // ---- side widths: drag the side panel's edge left (wider), the chat's right.
  const panel0 = await width(page, ".panel");
  const h = await page.getByTestId("resize-panel").boundingBox();
  await page.mouse.move(h!.x + h!.width / 2, h!.y + 200);
  await page.mouse.down();
  await page.mouse.move(h!.x + h!.width / 2 - 120, h!.y + 200, { steps: 5 });
  await page.mouse.up();
  expect(await width(page, ".panel")).toBeCloseTo(panel0 + 120, -1);

  await page.keyboard.type("|c");
  await expect(page.getByTestId("chat")).toBeVisible();
  const chat0 = await width(page, ".chat");
  const c = await page.getByTestId("resize-chat").boundingBox();
  await page.mouse.move(c!.x + c!.width / 2, c!.y + 200);
  await page.mouse.down();
  await page.mouse.move(c!.x + c!.width / 2 + 100, c!.y + 200, { steps: 5 });
  await page.mouse.up();
  expect(await width(page, ".chat")).toBeCloseTo(chat0 + 100, -1);
  // Arrow keys on a focused edge; the page always keeps its room.
  await page.getByTestId("resize-chat").focus();
  for (let i = 0; i < 40; i++) await page.keyboard.press("Shift+ArrowRight");
  expect(await width(page, ".main")).toBeGreaterThanOrEqual(330);

  // ---- all of it survives a reload.
  const panelW = await width(page, ".panel");
  await expect(page.locator(".save")).not.toHaveClass(/dirty/); // the draft is saved
  await page.reload();
  await expect(page.getByTestId("text-size")).toHaveText("20px");
  expect(await width(page, ".panel")).toBe(panelW);
  expect(await paraAttrs(page)).toEqual(["-0", "F0"]);

  // ---- Settings: indent every paragraph's first line; reset the view.
  await prose(page).click();
  await page.keyboard.type("|,");
  await page.getByTestId("indent-all").check();
  await expect(prose(page).locator("p").first()).toHaveCSS("text-indent", "50px");
  await page.getByTestId("reset-view").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("text-size")).toHaveText("19px");
  expect(await width(page, ".panel")).toBe(280);
  await expect(prose(page).locator("p").first()).toHaveCSS("text-indent", "47.5px"); // still on after reset
});
