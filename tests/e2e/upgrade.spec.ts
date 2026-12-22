// A paper from plan to hand-in, in demo mode: bring in a plan made elsewhere,
// cite sources, set the paper format, revise, go back to an earlier version,
// open a file as a paper.

import { test, expect, type Page } from "@playwright/test";
import path from "node:path";
import mammoth from "mammoth";
import { catchFileChoosers, editorFocused, editorText, shot, startServer, stopServer } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());
catchFileChoosers();

const fixture = (name: string) => path.join("tests", "fixtures", name);
const cmd = async (page: Page, key: string) => {
  await page.keyboard.type("|");
  await page.keyboard.type(key);
};
const palette = async (page: Page, words: string) => {
  await page.keyboard.press("Control+/");
  await page.keyboard.type(words);
  await page.keyboard.press("Enter");
};
const start = async (page: Page) => {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect.poll(() => editorFocused(page)).toBe(true);
};

const PLAN = `# Inkling plan

## Thesis
Remote work moved the cost of the office to workers.

## Points
- Office costs fall for employers
- Workers absorb them

## Paragraph 1
Type: Introduction
Idea: The cost didn't vanish
Goal: End on the thesis
Info:
- Chen on leases

## Paragraph 2
Type: Counterargument
Idea: Workers save on commuting
Goal: Be fair to it
Info:
- Ruiz, p. 4
`;

test("bring in a plan made with another AI", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  // What's typed in setup is kept on the way to the import.
  await page.keyboard.type("Write 900 words on remote work.");
  await page.getByTestId("setup-import").click();
  await expect(page.getByTestId("plan-import")).toBeVisible();
  await expect(page.getByTestId("plan-paste")).toBeFocused();
  await page.locator(".import-other summary").click();
  await page.getByTestId("plan-copy-prompt").click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("# Inkling plan");
  await shot(page, "plan-import-1");

  // A plan in any other form waits for the AI to be asked.
  await page.getByTestId("plan-paste").fill("Remote work is good for people.");
  await expect(page.getByTestId("plan-found")).toHaveCount(0);
  await expect(page.getByTestId("plan-sort")).toBeEnabled();

  await page.getByTestId("plan-file").setInputFiles({ name: "inkling-plan.md", mimeType: "text/markdown", buffer: Buffer.from(PLAN) });
  await expect(page.getByTestId("plan-found-paragraph")).toHaveCount(2);
  await shot(page, "plan-import-2");
  await expect(page.getByTestId("plan-apply")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  const panel = page.locator(".panel");
  await expect(panel).toContainText("Remote work moved the cost of the office to workers.");
  await expect(page.getByTestId("panel-plan-type")).toHaveText("Introduction");
  await expect(page.getByTestId("panel-plan-idea")).toHaveText("The cost didn't vanish");

  // It's in the plan screen, and the assignment stayed.
  await cmd(page, "l");
  await expect(page.getByTestId("plan-entry")).toHaveCount(2);
  await expect(page.getByTestId("plan-type").nth(1)).toHaveValue("counter");
  await expect(page.getByTestId("plan-info").nth(1)).toHaveValue("- Ruiz, p. 4");
  await page.keyboard.press("Escape");
  await cmd(page, "e");
  await expect(page.getByTestId("setup-assignment")).toHaveValue("Write 900 words on remote work.");
  await page.keyboard.press("Escape");

  // A part left out keeps what's there; Undo puts it all back.
  await palette(page, "bring in a plan");
  await page.getByTestId("plan-paste").fill(PLAN.replace("moved the cost", "hid the cost").replace("didn't vanish", "stayed"));
  await expect(page.getByTestId("plan-found")).toContainText("replaces the 2 you have");
  await page.getByTestId("plan-use-thesis").uncheck();
  await page.getByTestId("plan-apply").click();
  await expect(page.getByTestId("panel-plan-idea")).toHaveText("The cost stayed");
  await expect(panel).toContainText("Remote work moved the cost");
  await page.getByRole("button", { name: "Undo", exact: true }).last().click();
  await expect(page.getByTestId("panel-plan-idea")).toHaveText("The cost didn't vanish");

  // Opened from Home, the file starts a new paper.
  await page.getByTestId("go-home").click();
  await page.getByTestId("home-paper-file").setInputFiles({ name: "plan.md", mimeType: "text/markdown", buffer: Buffer.from(PLAN) });
  await expect(page.getByTestId("plan-found")).toBeVisible();
  await page.getByTestId("plan-apply").click();
  await expect(page.getByTestId("panel-plan-idea")).toHaveText("The cost didn't vanish");
  expect((await editorText(page)).trim()).toBe("");
});

test("cite sources, format the paper, export to Word", async ({ page }) => {
  await start(page);
  await page.keyboard.type("# Home Offices");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Firms saved money on leases");

  // No sources yet: type one in, straight from the picker.
  await cmd(page, "t");
  await expect(page.getByTestId("cite-picker")).toBeVisible();
  await shot(page, "cite-empty");
  await page.getByTestId("cite-manual").click();
  await expect(page.getByTestId("cf-title")).toBeFocused();
  await page.getByTestId("cf-title").fill("The Home Office");
  await page.getByTestId("cf-authors").fill("Haddad, Rana\nOkafor, Ben");
  await page.getByTestId("cf-publisher").fill("Norton");
  await page.getByTestId("cf-year").fill("2020");
  await expect(page.getByTestId("cf-preview")).toContainText("Haddad, Rana, and Ben Okafor. The Home Office. Norton, 2020.");
  await shot(page, "details-form");
  await page.getByTestId("cf-save").click();

  // Back in the picker with it there. Enter cites it, with a page.
  await expect(page.getByTestId("cite-source")).toHaveCount(1);
  await page.getByTestId("cite-page").fill("12");
  await expect(page.getByTestId("cite-preview")).toHaveText("(Haddad and Okafor 12)");
  await page.keyboard.press("Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type(". More.");
  await expect(page.locator(".prose .cite")).toHaveText("(Haddad and Okafor 12)");
  expect(await page.locator(".prose > p").first().textContent()).toBe("Firms saved money on leases (Haddad and Okafor 12). More.");
  await expect(page.locator(".prose .works-title")).toHaveText("Works Cited");
  await expect(page.locator(".prose .works-entry")).toHaveCount(1);

  // Read sources offer their quotes.
  await cmd(page, "r");
  await page.locator(".sources input[type=file]").setInputFiles([fixture("chen-2023.txt"), fixture("ruiz-2022.pdf")]);
  await expect(page.getByTestId("source-row").filter({ hasText: "Chen (2023)" })).toBeVisible({ timeout: 15_000 });
  await shot(page, "sources");
  await page.keyboard.press("Escape");
  await cmd(page, "t");
  await page.getByTestId("cite-search").fill("chen");
  await page.getByTestId("cite-quotes").first().click();
  await page.keyboard.press("ArrowDown");
  await shot(page, "cite-picker");
  await page.keyboard.press("Enter");
  await expect(page.locator(".prose .cite")).toHaveCount(2);
  await expect(page.locator(".prose .works-entry")).toHaveCount(2);

  // Clicking a citation: its card.
  await page.locator(".prose .cite").first().click();
  await expect(page.getByTestId("cite-card")).toBeVisible();
  await page.getByTestId("cite-card-page").fill("14-15");
  await expect(page.locator(".prose .cite").first()).toHaveText("(Haddad and Okafor 14–15)");
  await shot(page, "cite-card");
  await page.keyboard.press("Escape");

  // APA: everything follows.
  await palette(page, "paper format");
  await expect(page.getByTestId("format")).toBeVisible();
  await page.getByTestId("format-in-author").fill("Li Chen");
  await page.getByTestId("format-in-course").fill("English 101");
  await shot(page, "format-mla");
  await page.getByTestId("format-apa").click();
  await shot(page, "format-apa");
  await page.getByTestId("format-save").click();
  await expect(page.locator(".prose .cite").first()).toHaveText("(Haddad & Okafor, 2020, pp. 14–15)");
  await expect(page.locator(".prose .works-title")).toHaveText("References");
  await expect(page.getByTestId("front")).toContainText("Li Chen");
  await shot(page, "paper-apa");
  await page.getByTestId("front").click();
  await page.getByTestId("format-mla").click();
  await page.getByTestId("format-save").click();
  await expect(page.getByTestId("front")).toContainText("English 101");
  await shot(page, "paper-mla");

  // Kept across a reload.
  await page.waitForTimeout(1200);
  await page.reload();
  await expect(page.locator(".prose .cite").first()).toHaveText("(Haddad and Okafor 14–15)");

  const download = page.waitForEvent("download");
  await palette(page, "submit");
  const file = await (await download).path();
  const { value } = await mammoth.extractRawText({ path: file });
  expect(value).toContain("Li Chen");
  expect(value).toContain("(Haddad and Okafor 14–15)");
  expect(value).toContain("Works Cited");
});

test("read aloud, sentence by sentence", async ({ page }) => {
  // A voice with no sound: each sentence takes 300 ms.
  await page.addInitScript(() => {
    const said: string[] = ((window as any).__said = []);
    let timer = 0;
    const voices = [
      { name: "Online", lang: "en-US", localService: false, default: true },
      { name: "Local", lang: "en-US", localService: true, default: false },
    ];
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { constructor(public text: string) {} } });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => voices,
        cancel: () => clearTimeout(timer),
        speak: (u: any) => {
          said.push(`${u.voice.name}: ${u.text}`);
          u.onstart?.();
          timer = window.setTimeout(() => u.onend?.(), 300);
        },
      },
    });
  });
  await start(page);
  await page.keyboard.type("Costs moved. Workers pay now. Nobody counted.");
  await page.keyboard.press("Control+Home");
  await palette(page, "read aloud");
  await expect(page.getByTestId("readbar")).toBeVisible();
  await expect(page.locator(".spot-reading")).toHaveText("Workers pay now.");
  await shot(page, "read-aloud");
  // It stops by itself at the end, and only the voice on this computer was used.
  await expect(page.getByTestId("readbar")).toHaveCount(0);
  await expect(page.locator(".spot-reading")).toHaveCount(0);
  expect(await page.evaluate(() => (window as any).__said)).toEqual(["Local: Costs moved.", "Local: Workers pay now.", "Local: Nobody counted."]);
  await palette(page, "read aloud");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("readbar")).toHaveCount(0);
});

test("open a file, revise it, go back to an earlier version", async ({ page }) => {
  await start(page);
  await page.getByTestId("paper-input").setInputFiles({
    name: "draft.md",
    mimeType: "text/markdown",
    buffer: Buffer.from(
      "# Hidden Costs\n\nIn order to save money, firms closed offices. The policy was praised by managers. " +
        "Workers pay for heat, light and desks now, and they do so without a contract that says who should pay, which is a cost that nobody counted when the savings were first reported to the board and then to the press in the spring of that year.\n\n" +
        "Costs moved. Costs stayed. Costs grew for the people at home.\n",
    ),
  });
  await expect(page.locator(".prose h1")).toHaveText("Hidden Costs");
  await expect(page.locator(".prose > p")).toHaveCount(2);

  await palette(page, "outline: jump");
  await expect(page.getByTestId("outline-row")).toHaveCount(3);
  await shot(page, "outline");
  await page.getByTestId("outline-row").nth(2).click();
  await expect.poll(() => editorFocused(page)).toBe(true);

  await page.getByTestId("panel-tab-revise").click();
  await page.getByTestId("revise-wordy").click();
  await expect(page.locator(".prose .spot-note").first()).toBeVisible();
  await shot(page, "revise");
  await page.getByTestId("revise-fix").first().click();
  expect(await editorText(page)).toMatch(/To save money, firms/);
  await expect(page.getByTestId("revise-long")).toBeVisible();

  // A named version, then a big cut, then back.
  await palette(page, "save this version");
  await page.keyboard.press("Control+A");
  await page.keyboard.type("Starting over with only a few words.");
  await page.waitForTimeout(1300);
  await palette(page, "earlier versions");
  // The cut kept nothing more: the named one is the same draft.
  await expect(page.getByTestId("version-row").first()).toContainText("Saved version");
  await expect(page.locator(".versions-text del").first()).toBeVisible();
  await shot(page, "versions");
  await page.getByTestId("version-restore").click();
  await expect(page.locator(".prose h1")).toHaveText("Hidden Costs");
  await page.keyboard.press("Control+Z");
  await expect.poll(() => editorText(page)).toContain("Starting over");

  await page.getByTestId("go-home").click();
  await expect(page.getByTestId("home-doc").first()).toBeVisible();
  await shot(page, "home");
  await page.getByTestId("home-paper-file").setInputFiles(fixture("okafor-2021.docx"));
  await expect(page.getByTestId("home")).toHaveCount(0);
  expect((await editorText(page)).length).toBeGreaterThan(100);
  await page.getByTestId("go-home").click();
  await shot(page, "home-2");
  await page.emulateMedia({ colorScheme: "dark" });
  await shot(page, "home-dark");
});
