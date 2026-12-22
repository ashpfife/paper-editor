// The chat on the left, keyboard only, in demo mode: |c opens it with the
// cursor in it, a message goes out with the whole paper (setup, draft, every
// source in full), the reply streams in, Esc goes back to the draft and twice
// hides it, the chat is kept per paper across reloads, Ctrl+L starts a new one.

import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import { editorFocused, startServer, stopServer, catchFileChoosers } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());
catchFileChoosers();

const chatFocused = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute("data-testid") === "chat-input");

test("chat about the paper", async ({ page }) => {
  const bodies: any[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/chat")) bodies.push(JSON.parse(r.postData() ?? "{}"));
  });

  // A paper with a thesis, a source and a line of draft.
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.type("Write 1,000 words on remote work.");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Remote work shifts hidden costs from employers to employees.");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Office costs fall for employers");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Control+A");
  await page.keyboard.press("Delete"); // no folder for this paper
  await page.keyboard.press("Tab");
  const chooser = page.waitForEvent("filechooser");
  await page.keyboard.press("Enter");
  await (await chooser).setFiles([path.join("tests", "fixtures", "chen-2023.txt")]);
  await expect(page.getByTestId("setup-source-names")).toContainText("chen-2023.txt");
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("Remote work has changed who pays for the office.");

  // |c opens the chat with the cursor in it; nothing is typed into the draft.
  await expect(page.getByTestId("chat")).toHaveCount(0);
  await page.keyboard.type("|c");
  await expect(page.getByTestId("chat")).toBeVisible();
  await expect.poll(() => chatFocused(page)).toBe(true);
  await expect(page.getByTestId("chat-context")).toContainText("1 source");

  await page.keyboard.type("What does Chen say about office costs?");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("chat-user")).toHaveText("What does Chen say about office costs?");
  await expect(page.getByTestId("chat-assistant")).toContainText("Add an API key", { timeout: 10_000 });
  await expect(page.getByTestId("chat-input")).toHaveValue("");

  // What the chat was sent: the whole paper.
  const body = bodies[0];
  expect(body.setup.thesis).toBe("Remote work shifts hidden costs from employers to employees.");
  expect(body.setup.points).toEqual(["Office costs fall for employers"]);
  expect(body.draft).toContain("who pays for the office");
  expect(body.sources).toHaveLength(1);
  expect(body.sources[0]).toMatchObject({ label: "S1", name: "chen-2023.txt" });
  expect(body.sources[0].text.length).toBeGreaterThan(200);
  expect(body.messages).toEqual([{ role: "user", content: "What does Chen say about office costs?" }]);

  // A follow-up carries the conversation so far.
  await page.keyboard.type("And for point 1?");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("chat-assistant")).toHaveCount(2);
  await expect(page.getByTestId("chat-assistant").nth(1)).toContainText("Add an API key", { timeout: 10_000 });
  expect(bodies[1].messages.map((m: any) => m.role)).toEqual(["user", "assistant", "user"]);

  // Esc: back to the draft, chat still open. |c goes back into it.
  await page.keyboard.press("Escape");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await expect(page.getByTestId("chat")).toBeVisible();
  await page.keyboard.type(" More.");
  await page.keyboard.type("|c");
  await expect.poll(() => chatFocused(page)).toBe(true);
  expect(await page.evaluate(() => (window as any).__paper.editor.getText())).toContain("office. More.");

  // Esc twice hides it.
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("chat")).toHaveCount(0);
  await expect.poll(() => editorFocused(page)).toBe(true);

  // Kept across a reload.
  await page.waitForTimeout(1300);
  await page.reload();
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("|c");
  await expect(page.getByTestId("chat-user")).toHaveCount(2);
  await expect(page.getByTestId("chat-assistant")).toHaveCount(2);

  // Ctrl+L starts a new chat; the old one is still in the list, after a reload too.
  await page.keyboard.press("Control+l");
  await expect(page.getByTestId("chat-user")).toHaveCount(0);
  await page.keyboard.type("What next?");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("chat-assistant")).toContainText("Add an API key", { timeout: 10_000 });
  await page.reload();
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("|c");
  await expect(page.getByTestId("chat-user")).toHaveText("What next?");
  await page.getByTestId("chat-menu").click();
  await expect(page.getByTestId("chat-pick")).toHaveCount(2);
  await page.getByTestId("chat-pick").nth(1).click();
  await expect(page.getByTestId("chat-user")).toHaveCount(2);
});
