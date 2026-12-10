// Pop-out windows: the chat and the side panel each open in their own window,
// stay live (the chat streams there, the panel follows the draft), and dock
// back when that window is closed or "Dock" is pressed.

import { test, expect } from "@playwright/test";
import { editorFocused, startServer, stopServer } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());

test("pop out the chat and the side panel", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.type("Remote work shifts hidden costs from employers to employees.");
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);

  // ---- the side panel: pops out, follows the draft, docks back.
  const [panelWin] = await Promise.all([page.waitForEvent("popup"), page.getByTestId("panel-pop").click()]);
  await expect(panelWin.getByTestId("popout-panel").getByTestId("panel")).toBeVisible();
  await expect(page.locator(".app > .panel")).toHaveCount(0);
  await expect(page.getByTestId("resize-panel")).toHaveCount(0);
  // Styles came along: the panel's headings are small capitals, not default h2s.
  expect(await panelWin.locator(".panel h2").first().evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeLessThan(14);

  await page.getByTestId("editor").click();
  await page.keyboard.type("Workers now pay for their own desks and internet.");
  await expect(panelWin.getByTestId("panel")).toContainText("9");
  expect(await editorFocused(page)).toBe(true);

  await panelWin.getByTestId("panel-pop").click(); // "Dock"
  await expect(page.locator(".app > .panel")).toBeVisible();
  await expect.poll(() => panelWin.isClosed()).toBe(true);

  // ---- the chat: pops out, a message streams there; closing the window docks it.
  await page.getByTestId("editor").click();
  await page.keyboard.type("|c");
  await expect(page.getByTestId("chat")).toBeVisible();
  const [chatWin] = await Promise.all([page.waitForEvent("popup"), page.getByTestId("chat-pop").click()]);
  const chat = chatWin.getByTestId("popout-chat");
  await expect(chat.getByTestId("chat")).toBeVisible();
  await expect(page.locator(".app > .chat")).toHaveCount(0);
  await chat.getByTestId("chat-input").fill("Is my thesis clear?");
  await chat.getByTestId("chat-input").press("Enter");
  await expect(chat.getByTestId("chat-assistant")).toContainText("Demo mode");

  await chatWin.close();
  await expect(page.locator(".app > .chat")).toBeVisible();
  // The conversation is still there after docking.
  await expect(page.getByTestId("chat-user")).toContainText("Is my thesis clear?");

  // Pop it out again: it opens where it was left.
  const [again] = await Promise.all([page.waitForEvent("popup"), page.getByTestId("chat-pop").click()]);
  await expect(again.getByTestId("chat-user")).toContainText("Is my thesis clear?");
  // |c from the draft puts the cursor in the popped-out chat.
  await page.getByTestId("editor").click();
  await page.keyboard.type("|c");
  await expect(again.getByTestId("chat-input")).toBeFocused();
});
