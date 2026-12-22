// A new version is out: a card asks about it, and can be put off, skipped or
// answered. The desktop app's side is stood in for here, so nothing is
// downloaded and GitHub isn't asked.

import { test, expect, type Page } from "@playwright/test";
import { editorFocused, shot, startServer, stopServer } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());

async function fakeDesktop(page: Page, canInstall = true) {
  await page.addInitScript((canInstall) => {
    const w = window as any;
    let cb = (_: unknown) => {};
    let state: any = { current: "0.5.0", status: "idle", canInstall, autoCheck: true };
    w.calls = [];
    w.setUpdate = (patch: object) => cb((state = { ...state, ...patch }));
    const say = (name: string) => async () => (w.calls.push(name), state);
    w.paperEditorDesktop = {
      getUpdate: async () => state,
      checkForUpdates: say("check"),
      downloadUpdate: () => (w.calls.push("download"), new Promise((done) => (w.downloaded = (patch: object) => (w.setUpdate(patch), done(state))))),
      installUpdate: say("install"),
      setAutoCheck: say("auto"),
      dismissUpdated: say("seen"),
      onUpdate: (f: typeof cb) => ((cb = f), () => {}),
      onMenu: () => () => {},
      savePdf: async () => null,
      showFile: async () => {},
      setTheme: async () => {},
    };
  }, canInstall);
}
const out = (page: Page, version = "0.6.0") =>
  page.evaluate((version) => (window as any).setUpdate({ status: "available", latest: { version, notes: "- Faster", url: "https://example.com" } }), version);
const calls = (page: Page) => page.evaluate(() => (window as any).calls as string[]);
async function start(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
}

test("asks without taking the cursor, and reminds when told to", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 21, 22, 40) });
  await fakeDesktop(page);
  await start(page);
  const card = page.getByTestId("update-notice");
  await expect(card).toHaveCount(0);
  await page.keyboard.type("Rivers ");
  await out(page);
  await expect(card).toContainText("Inkling 0.6.0 is out");
  await page.keyboard.type("move.");
  await expect(page.getByTestId("editor")).toContainText("Rivers move.");
  await shot(page, "update-paper");

  // Out of the way of a dialog.
  await page.keyboard.press("F1");
  await expect(card).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(card).toBeVisible();

  // In an hour; the toolbar keeps its button meanwhile.
  await page.getByTestId("update-later").click();
  await shot(page, "update-later");
  await page.getByTestId("update-hour").click();
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId("tb-update")).toBeVisible();
  await page.clock.runFor("50:00");
  await expect(card).toHaveCount(0);
  await page.clock.runFor("11:00");
  await expect(card).toBeVisible();

  // Closing it means tomorrow morning, and that holds through a restart.
  await page.getByTestId("update-close").click();
  await expect(card).toHaveCount(0);
  await expect(page.getByTestId("toasts")).toContainText("reminded tomorrow");
  await page.reload();
  await expect.poll(() => editorFocused(page)).toBe(true);
  await out(page);
  await expect(page.getByTestId("tb-update")).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.clock.runFor("09:00:00");
  await expect(card).toBeVisible();
});

test("skips a version, but not the next one", async ({ page }) => {
  await fakeDesktop(page);
  await start(page);
  await page.keyboard.press("Control+Shift+h");
  await expect(page.getByTestId("home")).toBeVisible();
  await out(page);
  await expect(page.getByTestId("update-notice")).toBeVisible();
  await page.getByTestId("update-later").click();
  await shot(page, "update-home");
  expect((await page.getByTestId("update-skip").boundingBox())!.x).toBeGreaterThan(0);
  await page.getByTestId("update-skip").click();
  await expect(page.getByTestId("update-notice")).toHaveCount(0);
  await expect(page.getByTestId("home-update")).toHaveCount(0);
  await out(page, "0.6.1");
  await expect(page.getByTestId("update-notice")).toContainText("0.6.1");
  // Changed your mind: Settings still has it.
  await page.getByTestId("update-later").click();
  await page.getByTestId("update-skip").click();
  await page.getByTestId("home-settings").click();
  await page.getByTestId("settings-nav-updates").click();
  await expect(page.getByTestId("update-now")).toBeVisible();
  await expect(page.getByTestId("update-later-note")).toContainText("skip");
  await shot(page, "update-settings");
  await page.getByTestId("update-ask-again").click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("update-notice")).toBeVisible();
});

test("Update now: shows the download, a failure, then restarts", async ({ page }) => {
  await fakeDesktop(page);
  await start(page);
  await out(page);
  await page.getByTestId("update-go").click();
  await page.evaluate(() => (window as any).setUpdate({ status: "downloading", percent: 40 }));
  await expect(page.getByTestId("update-notice")).toContainText("Downloading Inkling 0.6.0");
  await shot(page, "update-downloading");
  await page.evaluate(() => (window as any).downloaded({ status: "error", error: "Couldn't reach GitHub." }));
  await expect(page.getByTestId("update-notice")).toContainText("Couldn't reach GitHub.");
  expect(await calls(page)).not.toContain("install");
  await page.getByTestId("update-go").click();
  await expect.poll(() => calls(page)).toEqual(["download", "download"]);
  await page.evaluate(() => (window as any).downloaded({ status: "ready", percent: 100 }));
  await expect.poll(() => calls(page)).toEqual(["download", "download", "install"]);
});
