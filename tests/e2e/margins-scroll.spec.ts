// Page margins (drag an edge of the text, or the Settings slider) and the
// overlay scroll bars: no browser scroll bar, a frosted thumb only while
// scrolling, which fades out and can be dragged.

import { test, expect } from "@playwright/test";
import { editorFocused, startServer, stopServer } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());

test("margins and scroll bars", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  // A long draft, so the page scrolls.
  await page.evaluate(() => {
    const p = "<p>" + "Remote work moves the cost of an office onto the people who work from home. ".repeat(6) + "</p>";
    (window as any).__paper.editor.commands.setContent(p.repeat(30));
  });

  // ---- margins: drag the right edge out 60px -> the text is 120px wider (both sides move).
  const pageW = () => page.locator(".page").evaluate((el) => Math.round(el.getBoundingClientRect().width));
  const w0 = await pageW();
  const edge = await page.getByTestId("page-edge-right").boundingBox();
  await page.mouse.move(edge!.x + 7, edge!.y + 100);
  await page.mouse.down();
  await page.mouse.move(edge!.x + 7 + 60, edge!.y + 100, { steps: 4 });
  await page.mouse.up();
  expect(await pageW()).toBe(w0 + 120);
  // The left edge in by 40 -> 80 narrower.
  const left = await page.getByTestId("page-edge-left").boundingBox();
  await page.mouse.move(left!.x + 7, left!.y + 100);
  await page.mouse.down();
  await page.mouse.move(left!.x + 7 + 40, left!.y + 100, { steps: 4 });
  await page.mouse.up();
  expect(await pageW()).toBe(w0 + 40);
  // Double-click puts it back.
  await page.getByTestId("page-edge-left").dblclick();
  expect(await pageW()).toBe(w0);

  // ---- scroll bars: none from the browser.
  const column = page.locator(".column");
  expect(await column.evaluate((el) => (el as HTMLElement).offsetWidth - el.clientWidth)).toBe(0);
  const thumb = page.locator(".ovs-thumb");

  // The chat following a reply (a scroll nobody asked for) shows nothing.
  await column.evaluate((el) => (el.scrollTop = 300));
  await page.waitForTimeout(100);
  await expect(page.locator(".ovs-thumb.on")).toHaveCount(0);

  // A wheel scroll: the frosted thumb appears, on the right of the page area.
  const box = (await column.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 300);
  await page.mouse.wheel(0, 600);
  await expect(page.locator(".ovs-thumb.on")).toHaveCount(1);
  const style = await thumb.first().evaluate((el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return { blur: s.backdropFilter, right: Math.round(r.right), opacity: s.opacity };
  });
  expect(style.blur).toContain("blur");
  expect(Math.abs(style.right - Math.round(box.x + box.width))).toBeLessThan(8);
  // ...and fades away.
  await expect(page.locator(".ovs-thumb.on")).toHaveCount(0, { timeout: 3000 });

  // Pointer at the right edge: the thumb shows, and dragging it scrolls.
  await page.mouse.move(box.x + box.width - 5, box.y + 200);
  await expect(page.locator(".ovs-thumb.on")).toHaveCount(1);
  const t = (await thumb.first().boundingBox())!;
  const before = await column.evaluate((el) => el.scrollTop);
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2);
  await page.mouse.down();
  await page.mouse.move(t.x + t.width / 2, t.y + t.height / 2 + 120, { steps: 4 });
  await page.mouse.up();
  expect(await column.evaluate((el) => el.scrollTop)).toBeGreaterThan(before + 200);

  // Settings has the page width too.
  await page.getByTestId("editor").click();
  await page.keyboard.type("|,");
  await page.getByTestId("page-width").fill("900");
  await page.keyboard.press("Escape");
  expect(await pageW()).toBe(900);
});
