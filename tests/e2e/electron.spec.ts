// The desktop app (Electron), as built by `npm run electron:build`: it starts
// its own server, shows the app, writes and saves a paper, pops the chat out
// into a real app window; after a restart it starts on the home screen, and
// the paper and the popped-out chat are still there. Runs in
// demo mode with its own storage and settings, never the real ones.
// Skipped unless electron-dist/ has been built.

import { test, expect, _electron as electron, type ElectronApplication } from "@playwright/test";
import { existsSync, mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const built = existsSync(path.join("electron-dist", "server.mjs"));
test.skip(!built, "run npm run electron:build first");

const userData = mkdtempSync(path.join(os.tmpdir(), "pe-electron-"));
const env = {
  ...process.env,
  PAPER_EDITOR_USER_DATA: userData,
  PAPER_EDITOR_CONFIG: path.join(userData, "settings.json"),
  PAPER_EDITOR_PORT: "47690",
  ANTHROPIC_API_KEY: "",
  AI_MODE: "mock",
  INKLING_SITE: "http://127.0.0.1:9",
  SOURCES_ROOT: path.join(userData, "sources"),
} as Record<string, string>;

/** PAPER_EDITOR_EXE: test the packaged app (e.g. release/win-unpacked/Inkling.exe) instead. */
const exe = process.env.PAPER_EDITOR_EXE;
async function launch(): Promise<ElectronApplication> {
  // Started from another folder, as a shortcut does: nothing may depend on the current folder.
  const cwd = os.tmpdir();
  return exe
    ? electron.launch({ executablePath: exe, args: [], env, cwd })
    : electron.launch({ args: [path.resolve(".")], env, cwd });
}

test("desktop app: write, pop out, restart", async () => {
  let app = await launch();
  let win = await app.firstWindow();
  // Opened for the first time: Inky shows what's here, and can be skipped.
  await expect(win.getByTestId("tour")).toBeVisible({ timeout: 30_000 });
  await win.getByTestId("tour-skip").click();
  await expect(win.getByTestId("setup-assignment")).toBeVisible();
  expect(await win.title()).toBe("Inkling");
  await expect(win.getByTestId("setup-assignment")).toBeFocused();
  // On a cold first start the key can come before the page listens for it: press until it closes.
  await expect(async () => {
    await win.getByTestId("setup-assignment").press("Control+Enter");
    await expect(win.locator(".setup-backdrop")).toHaveCount(0, { timeout: 1000 });
  }).toPass({ timeout: 20_000 });
  await win.getByTestId("editor").click();
  await win.keyboard.type("Remote work moves the cost of an office onto workers.");
  await expect(win.getByTestId("status-words")).toContainText("10 words");

  // The spelling and grammar check runs in the built app, offline.
  await win.keyboard.type(" They recieve nothing.");
  await expect(win.locator(".lint-spelling", { hasText: "recieve" })).toHaveCount(1, { timeout: 30_000 });
  await win.locator(".lint-spelling").click();
  await win.getByTestId("check-fix").first().click();
  await expect(win.getByTestId("editor")).toContainText("They receive nothing.");

  // The chat pops out into a real window of the app.
  await win.keyboard.type("|c");
  const [chatWin] = await Promise.all([app.waitForEvent("window"), win.getByTestId("chat-pop").click()]);
  await expect(chatWin.getByTestId("chat-input")).toBeVisible();
  await chatWin.getByTestId("chat-input").fill("Is my thesis clear?");
  await chatWin.getByTestId("chat-input").press("Enter");
  await expect(chatWin.getByTestId("chat-assistant")).toContainText("Demo mode");
  expect(app.windows().length).toBe(2);

  // The app's own zoom keys work (the menu doesn't take them).
  await win.getByTestId("editor").click();
  await win.keyboard.press("Control+Equal");
  await expect(win.getByTestId("zoom-level")).toHaveText("110%");

  // Saved; quit; start again: the paper is still there.
  await expect(win.locator(".save")).not.toHaveClass(/dirty/);
  await app.close();
  app = await launch();
  win = await app.firstWindow();
  // It starts on the home screen, with the paper listed and picked; Enter opens it.
  await expect(win.getByTestId("home")).toBeVisible({ timeout: 30_000 });
  await expect(win.getByTestId("home-doc")).toHaveCount(1);
  await expect(win.getByTestId("home-doc")).toContainText("13 words");
  await expect(win.getByTestId("home-doc")).toHaveClass(/active/);
  await win.getByRole("listbox", { name: "Papers" }).press("Enter");
  await expect(win.getByTestId("editor")).toContainText("Remote work moves the cost");
  // Home (the bottom bar button, or Ctrl+Shift+H) goes back to the list; Esc returns to the paper.
  await win.getByTestId("go-home").click();
  await expect(win.getByTestId("home")).toBeVisible();
  await expect(win.getByTestId("home-doc")).toContainText("Remote work moves the cost");
  await win.keyboard.press("Escape");
  await expect(win.getByTestId("home")).toHaveCount(0);
  await win.getByTestId("editor").click();
  await win.keyboard.press("Control+Shift+KeyH");
  await expect(win.getByTestId("home")).toBeVisible();
  await win.getByRole("listbox", { name: "Papers" }).press("Enter");
  await expect(win.getByTestId("home")).toHaveCount(0);
  await expect(win.getByTestId("editor")).toContainText("Remote work moves the cost");
  // ...and File → All Papers in the app menu.
  await app.evaluate(({ Menu }) => {
    const file = Menu.getApplicationMenu()!.items.find((i) => i.label === "File")!;
    file.submenu!.items.find((i) => i.label === "All Papers (Home)")!.click();
  });
  await expect(win.getByTestId("home")).toBeVisible();
  await win.keyboard.press("Escape");
  await expect(win.getByTestId("home")).toHaveCount(0);
  // ...and the chat, popped out when the app closed, opens in its own window again.
  await expect.poll(() => app.windows().length, { timeout: 10_000 }).toBe(2);
  const again = app.windows().find((w) => w !== win)!;
  await expect(again.getByTestId("chat-user")).toContainText("Is my thesis clear?");
  await app.close();
});
