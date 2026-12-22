// Inky, the assistant outside the papers: opened from anywhere, it changes the
// app, starts and opens papers, hands a paper's business to that paper's chat,
// writes down feature requests, and is renamed and restyled by hand or by asking.

import { test, expect, type Page } from "@playwright/test";
import { editorFocused, shot, startServer, stopServer } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());

async function start(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
}
async function ask(page: Page, text: string) {
  const panel = page.getByTestId("inky-panel");
  const before = await panel.getByTestId("chat-assistant").count();
  await page.getByTestId("inky-input").fill(text);
  await page.keyboard.press("Enter");
  await expect(panel.getByTestId("chat-assistant")).toHaveCount(before + 1);
  await expect(page.getByTestId("inky-stop")).toHaveCount(0, { timeout: 15_000 });
  return panel.getByTestId("chat-assistant").last();
}

test("from a paper: opened by key, answers, changes itself, and gives the page back", async ({ page }) => {
  await start(page);
  await page.keyboard.type("Rivers move.");
  await expect(page.getByTestId("inky-open")).toBeVisible();
  await shot(page, "inky-status");
  await page.keyboard.press("Control+j");
  await expect(page.getByTestId("inky-input")).toBeFocused();
  await shot(page, "inky-empty");
  await expect(await ask(page, "hello")).toContainText("I can see 1 paper by title");

  await ask(page, "I'll call you Professor Blot");
  await expect(page.getByTestId("inky-panel").locator("strong")).toHaveText("Professor Blot");
  const reply = await ask(page, "Wear glasses, and use violet ink");
  await expect(page.locator(".inky-head .inky")).toHaveAttribute("data-ink", "violet");
  await expect(page.locator(".inky-head .inky-glasses")).toHaveCount(1);
  await shot(page, "inky-renamed");
  await reply.getByTestId("chat-undo").last().click();
  await expect(page.locator(".inky-head .inky-glasses")).toHaveCount(0);

  // Esc gives the page its cursor back; |i opens it again, with the conversation there.
  await page.keyboard.press("Control+j");
  await page.getByTestId("inky-input").press("Escape");
  await expect(page.getByTestId("inky-panel")).toHaveCount(0);
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("|i");
  await expect(page.getByTestId("inky-input")).toBeFocused();
  await expect(page.getByTestId("inky-panel").getByTestId("chat-user")).toHaveCount(3);

  // Its name goes everywhere it's named, and both last through a reload.
  await page.reload();
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.press("Control+/");
  await page.keyboard.type("blot");
  await expect(page.getByTestId("palette-item").first()).toContainText("Professor Blot");
});

test("from Home: it starts and opens papers, and a paper's business goes to its chat", async ({ page }) => {
  await start(page);
  await page.keyboard.type("Rivers move because water is patient.");
  await page.keyboard.press("Control+Shift+h");
  await expect(page.getByTestId("home")).toBeVisible();
  await shot(page, "inky-home");
  await page.getByTestId("inky-open").click();
  await expect(page.getByTestId("inky-input")).toBeFocused();
  await shot(page, "inky-home-open");

  await ask(page, "Start a new story about a lighthouse");
  await expect(page.getByTestId("setup-assignment")).toHaveValue("a lighthouse");
  await expect(page.getByTestId("inky-panel")).toBeHidden();
  await page.keyboard.press("Control+Enter");
  await expect(page.getByTestId("setup-assignment")).toHaveCount(0);
  await expect(page.getByTestId("inky-panel")).toBeVisible();

  // P2 is the paper about rivers; its own chat gets the question, and can read it.
  await page.getByTestId("inky-input").fill("Open P2");
  await page.keyboard.press("Enter");
  await expect(page.locator(".ProseMirror")).toContainText("water is patient");
  await expect(page.getByTestId("inky-stop")).toHaveCount(0);
  await ask(page, "Sharpen my thesis");
  const chat = page.getByTestId("chat");
  await expect(chat.getByTestId("chat-user")).toContainText("Passed on by Inky");
  await expect(chat.getByTestId("chat-user")).toContainText("Sharpen my thesis");
  await expect(chat.getByTestId("chat-user")).not.toContainText("In your last reply");
  await expect(chat.getByTestId("chat-assistant")).toContainText("Demo mode");
  await expect(page.getByTestId("inky-panel")).toContainText("Asked this paper's chat");
  await shot(page, "inky-handoff");
});

test("feature requests: written down by hand or by Inky, posted only by you", async ({ page, context }) => {
  // GitHub itself is never opened here.
  await context.route("https://github.com/**", (r) => r.fulfill({ contentType: "text/html", body: "GitHub" }));
  await start(page);
  await page.keyboard.press("Control+j");
  const reply = await ask(page, "Request a feature: a word of the day on Home");
  await expect(reply.getByTestId("chat-change")).toContainText("a word of the day on Home");
  await reply.getByRole("button", { name: "See" }).click();
  await expect(page.getByTestId("request")).toHaveCount(1);
  await expect(page.getByTestId("request")).toContainText("not posted");

  await page.getByTestId("request-title").fill("Export to LaTeX");
  await page.getByTestId("request-details").fill("For my physics reports.");
  await page.getByTestId("request-save").click();
  await expect(page.getByTestId("request")).toHaveCount(2);
  await shot(page, "requests");
  const popup = page.waitForEvent("popup");
  await page.getByTestId("request-post").first().click();
  const url = new URL((await popup).url());
  expect(url.pathname).toBe("/ashpfife/paper-editor/issues/new");
  expect(url.searchParams.get("title")).toBe("Export to LaTeX");
  expect(url.searchParams.get("body")).toContain("For my physics reports.");
  await expect(page.getByTestId("request").first()).toContainText("Opened on GitHub");

  await page.getByTestId("request-delete").last().click();
  await expect(page.getByTestId("request")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("inky-panel")).toBeVisible();
});

test("Settings: name, ink, what it wears, still, and hidden", async ({ page }) => {
  await start(page);
  await page.keyboard.press("Control+/");
  await page.keyboard.type("restyle");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("inky-name")).toBeFocused();
  await page.getByTestId("inky-name").fill("Smudge");
  await page.getByTestId("ink-green").click();
  await page.getByTestId("wear-beret").click();
  await expect(page.getByTestId("settings-nav-inky")).toHaveText("Smudge");
  await expect(page.locator(".inky-stage > .inky")).toHaveAttribute("data-ink", "green");
  await shot(page, "inky-settings");
  await page.getByTestId("inky-lively").uncheck();
  await expect(page.locator(".inky-stage > .inky")).toHaveAttribute("data-still", "");
  await page.getByTestId("inky-shown").uncheck();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("inky-open")).toHaveCount(0);
  // Out of sight, still a key away.
  await page.keyboard.press("Control+j");
  await expect(page.getByTestId("inky-input")).toHaveAttribute("placeholder", "Ask Smudge");
});
