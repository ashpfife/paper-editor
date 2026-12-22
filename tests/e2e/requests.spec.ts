// The 0.4.0 work: Home, Settings from anywhere, Esc in overlays, the side
// panel's order, several chats, the chat's edits, and starting from a document.

import { test, expect, type Page } from "@playwright/test";
import { editorFocused, editorText, shot, startServer, stopServer } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());

export async function start(page: Page, thesis = "Remote work moves the cost of training onto new hires.") {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.getByTestId("setup-thesis").fill(thesis);
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
}

test("Home: a long paper stays a small card, opens on a double-click, and Settings opens from it", async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await start(page);
  await page.evaluate(() => {
    const p = "New hires learn by overhearing, and a quiet channel has nothing to overhear. ".repeat(6);
    (window as any).__paper.editor.commands.setContent(Array.from({ length: 60 }, () => `<p>${p}</p>`).join(""));
  });
  await page.getByTestId("go-home").click();
  const card = page.getByTestId("home-doc");
  await expect(card).toHaveCount(1);
  expect((await card.boundingBox())!.height).toBeLessThan(230);
  // Nothing to scroll with one paper.
  expect(await page.getByTestId("home").evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
  await shot(page, "home-one");

  await card.click();
  await page.waitForTimeout(400);
  await expect(page.getByTestId("home")).toBeVisible();

  // Settings over Home, by button and by key; Esc returns to Home with the keys working.
  await page.getByTestId("home-settings").click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await page.getByTestId("theme-dark").click();
  await shot(page, "home-settings");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
  await expect(page.getByTestId("home")).toBeVisible();
  await shot(page, "home-dark");
  await page.keyboard.press("Control+,");
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTestId("home-more").click();
  await expect(page.getByTestId("home-backup")).toBeVisible();
  await page.keyboard.press("Escape");

  await card.dblclick();
  await expect(page.getByTestId("home")).toHaveCount(0);
  await expect.poll(() => editorFocused(page)).toBe(true);
});

test("Settings from Home with no paper open", async ({ page }) => {
  await start(page);
  await page.getByTestId("go-home").click();
  await page.getByTestId("home-doc").hover();
  await page.getByTestId("home-delete").click();
  await page.getByTestId("home-delete-yes").click();
  await expect(page.getByTestId("home-doc")).toHaveCount(0);
  await shot(page, "home-empty");
  await page.getByTestId("home-settings").click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await expect(page.getByTestId("download-docx")).toHaveCount(0);
  await expect(page.getByTestId("backup")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
});

test("Esc leaves the plan wherever you clicked last", async ({ page }) => {
  await start(page);
  await page.keyboard.type("|l");
  const plan = page.getByTestId("plan");
  await expect(plan).toBeVisible();
  // A blank part of the plan itself.
  await page.keyboard.type("First idea");
  await plan.locator("h1").first().click();
  await page.keyboard.press("Escape");
  await expect(plan).toHaveCount(0);
  await expect.poll(() => editorFocused(page)).toBe(true);
  // It was saved on the way out.
  await page.keyboard.type("|l");
  await expect(plan.locator("textarea, input").filter({ hasText: "First idea" }).or(plan.getByText("First idea")).first()).toBeVisible();
  // The dark part around it.
  await page.mouse.click(5, 400);
  await page.keyboard.press("Escape");
  await expect(plan).toHaveCount(0);
});

const parts = (page: Page) => page.locator(".panel section[data-part]").evaluateAll((all) => all.map((s) => (s as HTMLElement).dataset.part));

test("side panel: drag or use the menu to reorder, per kind of writing, and give a kind its own look", async ({ page }) => {
  await start(page);
  const before = await parts(page);
  // The menu moves one step.
  await page.locator('[data-part="thesis"]').hover();
  await page.getByTestId("part-menu-thesis").click();
  await shot(page, "panel-menu");
  await page.getByTestId("part-up-thesis").click();
  expect((await parts(page)).indexOf("thesis")).toBe(before.indexOf("thesis") - 1);
  // Dragging the heading puts it anywhere.
  const heading = async (id: string) => {
    await page.locator(`[data-part="${id}"] h2`).scrollIntoViewIfNeeded();
    return (await page.locator(`[data-part="${id}"] h2`).boundingBox())!;
  };
  /** Picks a part up by its heading and goes to `y`, without letting go. */
  const carry = async (id: string, to: () => Promise<number>) => {
    const h = await heading(id);
    await page.mouse.move(h.x + 20, h.y + 6);
    await page.mouse.down();
    await page.mouse.move(h.x + 20, await to(), { steps: 8 });
  };
  const topOf = async (id: string) => (await page.locator(`[data-part="${id}"]`).boundingBox())!.y;

  // Let go right between two parts, where there's only a gap: it lands there.
  const was = await parts(page);
  const [first, second] = was as string[];
  await carry("todo", async () => (await topOf(second)) - 10);
  expect((await parts(page)).indexOf("todo")).toBeLessThan(2);
  await shot(page, "panel-drag");
  // Esc puts it back.
  await page.keyboard.press("Escape");
  expect(await parts(page)).toEqual(was);
  await page.mouse.up();
  expect(await parts(page)).toEqual(was);
  // The others make way while it moves, from the first part on.
  await carry("todo", async () => (await topOf(first)) + 12);
  expect((await parts(page))[0]).toBe("todo");
  await page.mouse.up();
  expect((await parts(page))[0]).toBe("todo");

  // In a short window the panel scrolls by itself at the edges, until you turn back.
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 1280, height: 290 });
  const panel = page.getByTestId("panel");
  const scrolled = () => panel.evaluate((el) => el.scrollTop);
  const box = (await panel.boundingBox())!;
  await carry("todo", async () => box.y + box.height - 8);
  await expect.poll(() => panel.evaluate((el) => el.scrollTop + el.clientHeight >= el.scrollHeight - 2)).toBe(true);
  await expect.poll(async () => (await parts(page)).at(-1)).toBe("todo");
  const low = await scrolled();
  expect(low).toBeGreaterThan(0);
  await page.mouse.move(box.x + 40, box.y + 30, { steps: 8 });
  await expect.poll(scrolled).toBe(0);
  await expect.poll(async () => (await parts(page))[0]).toBe("todo");
  await page.mouse.up();
  expect((await parts(page))[0]).toBe("todo");
  await page.setViewportSize(size);
  await page.reload();
  await expect(page.getByTestId("panel")).toBeVisible();
  await expect.poll(async () => (await parts(page))[0]).toBe("todo");

  // Settings: another kind isn't touched; hide a part and give stories a look.
  await page.keyboard.press("Control+,");
  await page.getByTestId("settings-nav-kinds").click();
  await page.getByTestId("kind-story").click();
  await expect(page.getByTestId("part-list").locator("li").first()).toHaveAttribute("data-part", "next");
  await page.getByRole("button", { name: "Move Words up" }).click();
  await page.getByRole("button", { name: "Move Words up" }).click();
  await page.getByTestId("part-list").locator('[data-part="todo"] input').uncheck();
  await page.getByTestId("kind-look").check();
  await page.getByTestId("kind-font").selectOption("georgia");
  await shot(page, "kinds");
  await page.keyboard.press("Escape");
  const font = () => page.getByTestId("editor").evaluate((el) => getComputedStyle(el).fontFamily);
  expect(await font()).toContain("Charter");

  // The same paper as a story takes the story's defaults.
  await page.keyboard.type("|e");
  await page.getByTestId("mode-story").click();
  await page.keyboard.press("Control+Enter");
  await expect.poll(font).toContain("Georgia");
  await expect(page.getByTestId("panel-todo")).toHaveCount(0);
  expect((await parts(page)).indexOf("words")).toBeLessThan((await parts(page)).indexOf("thesis"));
  await page.keyboard.type("|e");
  await page.getByTestId("mode-essay").click();
  await page.keyboard.press("Control+Enter");
  await expect.poll(font).toContain("Charter");
});

const ask = async (page: Page, text: string, chat = page.getByTestId("chat").first()) => {
  const before = await chat.getByTestId("chat-assistant").count();
  await chat.getByTestId("chat-input").fill(text);
  await chat.getByTestId("chat-input").press("Enter");
  await expect(chat.getByTestId("chat-assistant")).toHaveCount(before + 1);
  await expect(chat.getByTestId("chat-stop")).toHaveCount(0, { timeout: 15_000 });
  return chat.getByTestId("chat-assistant").nth(before);
};

test("the chat changes the paper, the page and the settings when asked, and each change can be undone", async ({ page }) => {
  await start(page);
  await page.keyboard.type("New hires learn by overhearing. Quiet channels stop that.");
  await page.keyboard.type("|c");
  await expect(page.getByTestId("chat")).toBeVisible();
  await shot(page, "chat-empty");

  // The thesis, and back again.
  let reply = await ask(page, "Make my thesis: Remote work hides what training costs.");
  await expect(reply.getByTestId("chat-change")).toContainText("Changed the thesis");
  await expect(page.locator(".panel")).toContainText("Remote work hides what training costs.");
  await reply.getByTestId("chat-undo").click();
  await expect(reply).toContainText("Undone");
  await expect(page.locator(".panel")).toContainText("moves the cost of training onto new hires");

  // A requirement and the plan.
  await ask(page, "Add a requirement: Cite two sources");
  await expect(page.locator(".panel")).toContainText("Cite two sources");
  reply = await ask(page, "Plan paragraph 1: What overhearing teaches");
  await expect(reply.getByTestId("chat-change")).toContainText("added paragraph 1");
  await expect(page.locator(".panel")).toContainText("What overhearing teaches");

  // Words in the page: replaced, kept through later typing, and undone.
  reply = await ask(page, `Replace "Quiet channels stop that." with "Quiet channels end it."`);
  await expect.poll(() => editorText(page)).toBe("New hires learn by overhearing. Quiet channels end it.");
  await ask(page, "Write in the page: ## Costs\n\nThe bill **moves** to whoever is new.");
  await expect.poll(() => editorText(page)).toContain("end it.\n\nCosts\n\nThe bill moves to whoever is new.");
  expect(await page.evaluate(() => (window as any).__paper.editor.getHTML())).toContain("<strong>moves</strong>");
  await shot(page, "chat-changes");
  await reply.getByTestId("chat-undo").click();
  await expect.poll(() => editorText(page)).toBe("New hires learn by overhearing. Quiet channels stop that.\n\nCosts\n\nThe bill moves to whoever is new.");

  // Something edited since is left alone.
  await page.evaluate(() => {
    const { editor } = (window as any).__paper;
    editor.commands.insertContentAt(editor.state.doc.content.size - 1, " Always.");
  });
  await page.getByTestId("chat-undo").last().click();
  await expect(page.getByTestId("toasts")).toContainText("changed since");
  await expect.poll(() => editorText(page)).toContain("Always.");

  // Words that aren't there: nothing changes, and it says so.
  reply = await ask(page, `Replace "not in the draft" with "x"`);
  await expect(reply.getByTestId("chat-change")).toHaveCount(0);
  await expect(reply).toContainText("couldn't be done");

  // How the page looks is the paper's; the app's settings go to Inky, who does it.
  reply = await ask(page, "Make it double spaced");
  await expect(reply.getByTestId("chat-change")).toContainText("double spacing");
  reply = await ask(page, "Use dark mode");
  await expect(reply.getByTestId("chat-change")).toContainText("Asked Inky");
  await expect(page.getByTestId("inky-panel")).toContainText("Passed on by the paper's chat");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await shot(page, "chat-dark");
  await page.getByTestId("inky-input").fill("Use y for synonyms");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("inky-panel").getByTestId("chat-change").last()).toContainText("Shortcuts: synonym is now |y");
  await page.keyboard.press("Escape");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("|c");
  await expect(page.getByTestId("chat-input")).toBeFocused();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("paper-editor.settings") ?? "{}").keys?.synonym)).toBe("y");
});

test("several chats, side by side, each with its own conversation", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await start(page);
  await page.keyboard.type("|c");
  await ask(page, "Is my thesis clear?");
  await expect(page.getByTestId("chat-menu")).toContainText("Is my thesis clear?");

  // Another beside it, talking about something else.
  await page.getByTestId("chat-menu").click();
  await page.getByTestId("chat-beside").click();
  await expect(page.getByTestId("chat")).toHaveCount(2);
  await expect(page.getByTestId("chat-input").nth(1)).toBeFocused();
  await ask(page, "What should come next?", page.getByTestId("chat").nth(1));
  await expect(page.getByTestId("chat").first().getByTestId("chat-user")).toHaveText("Is my thesis clear?");
  await expect(page.getByTestId("chat").nth(1).getByTestId("chat-user")).toHaveText("What should come next?");
  await shot(page, "chats-stacked");

  // Both at once; both are still open after a reload.
  await page.getByTestId("chat-input").first().fill("And now?");
  await page.getByTestId("chat-input").first().press("Enter");
  await page.getByTestId("chat-input").nth(1).fill("And here?");
  await page.getByTestId("chat-input").nth(1).press("Enter");
  await expect(page.getByTestId("chat").first().getByTestId("chat-assistant")).toHaveCount(2);
  await expect(page.getByTestId("chat").nth(1).getByTestId("chat-assistant")).toHaveCount(2);
  await expect(page.getByTestId("chat-stop")).toHaveCount(0, { timeout: 15_000 });
  await page.reload();
  await expect.poll(() => editorFocused(page)).toBe(true);
  if (!(await page.getByTestId("chat").count())) await page.keyboard.type("|c");
  await expect(page.getByTestId("chat")).toHaveCount(2);

  // Wide enough, they stand side by side.
  await page.evaluate(() => {
    const v = JSON.parse(localStorage.getItem("paper-editor.view") ?? "{}");
    localStorage.setItem("paper-editor.view", JSON.stringify({ ...v, chatWidth: 640 }));
  });
  await page.reload();
  await expect.poll(() => editorFocused(page)).toBe(true);
  if (!(await page.getByTestId("chat").count())) await page.keyboard.type("|c");
  const a = (await page.getByTestId("chat").first().boundingBox())!;
  const b = (await page.getByTestId("chat").nth(1).boundingBox())!;
  expect(b.x).toBeGreaterThan(a.x + a.width / 2);
  expect(Math.abs(b.y - a.y)).toBeLessThan(2);
  await shot(page, "chats-side");

  // Rename, close (it stays in the list), delete and undo.
  await page.getByTestId("chat-menu").first().click();
  await page.getByTestId("chat-rename").click();
  await page.keyboard.type("Thesis talk");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("chat-menu").first()).toContainText("Thesis talk");
  await page.getByTestId("chat-close").nth(1).click();
  await expect(page.getByTestId("chat")).toHaveCount(1);
  await page.getByTestId("chat-menu").click();
  await expect(page.getByTestId("chat-pick")).toHaveCount(2);
  await shot(page, "chat-menu");
  await page.getByTestId("chat-delete").click();
  await expect(page.getByTestId("chat-user")).toHaveCount(0);
  await page.getByTestId("toasts").getByRole("button", { name: "Undo" }).click();
  await page.getByTestId("chat-menu").click();
  await expect(page.getByTestId("chat-pick").filter({ hasText: "Thesis talk" })).toHaveCount(1);
});

test("say what to change from the setup and plan screens", async ({ page }) => {
  await start(page);
  await page.keyboard.type("|e");
  await shot(page, "setup-ask");
  await page.getByTestId("ask-box").fill("Make my thesis: Training is the hidden cost.");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("setup")).toHaveCount(0);
  await expect(page.getByTestId("chat-change")).toContainText("Changed the thesis");
  await expect(page.locator(".panel")).toContainText("Training is the hidden cost.");
  await expect(page.getByTestId("chat-input")).toBeFocused();
  // See opens where it was changed.
  await page.getByTestId("chat-change").getByRole("button", { name: "See" }).click();
  await expect(page.getByTestId("setup-thesis")).toHaveValue("Training is the hidden cost.");
  await page.keyboard.press("Escape");

  await page.getByTestId("editor").click();
  await page.keyboard.type("|l");
  await page.getByTestId("plan-idea").first().fill("The tour");
  await page.getByTestId("ask-box").fill("plan paragraph 2: What it costs");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("chat-change").last()).toContainText("added paragraph 2");
  await page.getByTestId("editor").click();
  await page.keyboard.type("|l");
  await expect(page.getByTestId("plan-idea").first()).toHaveValue("The tour");
  await expect(page.getByTestId("plan-idea").nth(1)).toHaveValue("What it costs");
});

test("a new paper from writing made elsewhere, and from a rough plan", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await shot(page, "new-paper");
  await page.getByTestId("setup-page-file").setInputFiles({ name: "draft.md", mimeType: "text/markdown", buffer: Buffer.from("# The tour\n\nNew hires learn by **overhearing**.") });
  await expect(page.getByTestId("setup-page")).toContainText("draft.md");
  await page.getByTestId("setup-thesis").fill("Training moved home.");
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorText(page)).toBe("The tour\n\nNew hires learn by overhearing.");
  await expect(page.locator(".panel")).toContainText("Training moved home.");

  // A rough plan: nothing is filled in until it's been looked at.
  await page.getByTestId("go-home").click();
  await page.getByTestId("home-new").click();
  await page.getByTestId("setup-import").click();
  await page.getByTestId("plan-paste").fill("thesis: remote work moves training costs\n- open with the office tour\n- what overhearing teaches\n- who should pay");
  await shot(page, "plan-rough");
  await page.getByTestId("plan-sort").click();
  await expect(page.getByTestId("plan-found-paragraph")).toHaveCount(3);
  await shot(page, "plan-sorted");
  await page.getByTestId("plan-apply").click();
  await expect(page.locator(".panel")).toContainText("remote work moves training costs");
  await expect(page.getByTestId("panel-plan-idea")).toHaveText("open with the office tour");
});
