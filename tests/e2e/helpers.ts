import { test, type Page } from "@playwright/test";
import { spawn, type ChildProcess } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { API_PORT } from "../../playwright.config";
import { PROVIDERS } from "../../shared/providers";

let server: ChildProcess | null = null;

/** Tests' sources folders go here, never in the real Documents folder. */
export const SOURCES_ROOT = path.join(os.tmpdir(), `paper-editor-e2e-${process.pid}`);

/** Starts the API server in mock mode, as a direct child so it can be killed. */
export async function startServer() {
  server = spawn(process.execPath, ["--import", "tsx", path.join("server", "index.ts")], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      AI_MODE: "mock",
      API_PORT: String(API_PORT),
      // No key of any provider, whatever this computer has.
      ...Object.fromEntries(PROVIDERS.flatMap((p) => (p.env ? [[p.env, ""]] : []))),
      SOURCES_ROOT,
      // Never the real website.
      INKLING_SITE: "http://127.0.0.1:9",
      // Never the real saved key and models.
      PAPER_EDITOR_CONFIG: path.join(SOURCES_ROOT, "settings.json"),
    },
    stdio: "ignore",
  });
  const until = Date.now() + 20_000;
  while (Date.now() < until) {
    try {
      const r = await fetch(`http://127.0.0.1:${API_PORT}/api/health`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("server did not start");
}

export function stopServer() {
  server?.kill();
  server = null;
}

export const editorText = (page: Page) =>
  page.evaluate(() => (window as any).__paper.editor.getText({ blockSeparator: "\n\n" }) as string);

export const selection = (page: Page) =>
  page.evaluate(() => {
    const s = (window as any).__paper.editor.state.selection;
    return { anchor: s.anchor as number, head: s.head as number };
  });

export const editorFocused = (page: Page) =>
  page.evaluate(() => !!document.activeElement?.classList.contains("ProseMirror"));

/** Text before the cursor in the current paragraph. */
export const beforeCursor = (page: Page) =>
  page.evaluate(() => {
    const { $head } = (window as any).__paper.editor.state.selection;
    return $head.parent.textBetween(0, $head.parentOffset) as string;
  });

export const readLogFromDb = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<any[]>((resolve, reject) => {
        const open = indexedDB.open("paper-editor");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const req = open.result.transaction("log").objectStore("log").getAll();
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        };
      }),
  );

/** A picture of the page for looking at by hand: SHOTS=<folder> turns them on. */
export async function shot(page: Page, name: string) {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) });
}

/** Presses Tab until the element with this test id has focus. */
export async function tabTo(page: Page, testId: string) {
  for (let i = 0; i < 40; i++) {
    if (await page.getByTestId(testId).evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`could not Tab to ${testId}`);
}

/**
 * Playwright only catches file pickers once something listens for them, and
 * turning that on takes a moment (longer with the checker's worker running).
 * Listen from the start, so a picker opened right after `waitForEvent` is caught.
 */
export function catchFileChoosers() {
  test.beforeEach(({ page }) => {
    page.on("filechooser", () => {});
  });
}
