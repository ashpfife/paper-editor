// The paragraph plan, keyboard only, in demo mode: |l opens it; each paragraph
// has a type (dropdown), an idea, a goal and info. Alt+Enter adds one, Alt+↑
// moves one, Esc saves. The side panel follows the cursor's paragraph; next,
// openers and the chat get the plan; it survives a reload and reopens at the
// cursor's paragraph.

import { test, expect, type Page } from "@playwright/test";
import { editorFocused, startServer, stopServer } from "./helpers";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());

const focusedField = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return el ? `${el.dataset.field}:${el.dataset.index}` : "";
  });

test("plan each paragraph", async ({ page }) => {
  const bodies: Record<string, any[]> = { next: [], opener: [], chat: [] };
  page.on("request", (r) => {
    const name = r.url().split("/api/")[1];
    if (name in bodies) bodies[name].push(JSON.parse(r.postData() ?? "{}"));
  });

  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.type("Remote work shifts hidden costs from employers to employees.");
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await expect(page.getByTestId("panel-plan")).toContainText("Plan each paragraph");

  // |l: the plan opens on paragraph 1's idea; the first paragraph is an introduction.
  await page.keyboard.type("|l");
  await expect(page.getByTestId("plan")).toBeVisible();
  await expect.poll(() => focusedField(page)).toBe("idea:0");
  await expect(page.getByTestId("plan-type").nth(0)).toHaveValue("intro");
  await page.keyboard.type("Intro: open with the commute, end on the thesis");
  await page.keyboard.press("Tab");
  await expect.poll(() => focusedField(page)).toBe("goal:0");
  await page.keyboard.type("Hook the reader with a number");
  await page.keyboard.press("Tab");
  await expect.poll(() => focusedField(page)).toBe("info:0");
  await page.keyboard.type("54 minutes a day (Haddad)\nThesis last");

  // Alt+Enter adds paragraph 2 (a body paragraph) and moves to it.
  await page.keyboard.press("Alt+Enter");
  await expect(page.getByTestId("plan-entry")).toHaveCount(2);
  await expect.poll(() => focusedField(page)).toBe("idea:1");
  await expect(page.getByTestId("plan-type").nth(1)).toHaveValue("body");
  await page.keyboard.type("Workers pay for home offices");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.type("540 euros a year\nOnly 31% reimbursed");

  // A third, moved up above the second with Alt+↑; its type set from the keyboard.
  await page.keyboard.press("Alt+Enter");
  await page.keyboard.type("Employers save on offices");
  await page.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => focusedField(page)).toBe("idea:1");
  await expect(page.getByTestId("plan-idea").nth(1)).toHaveValue("Employers save on offices");
  await expect(page.getByTestId("plan-idea").nth(2)).toHaveValue("Workers pay for home offices");
  await page.keyboard.press("Shift+Tab");
  await expect.poll(() => focusedField(page)).toBe("type:1");
  await page.keyboard.type("Counter");
  await expect(page.getByTestId("plan-type").nth(1)).toHaveValue("counter");

  // Esc saves and goes back to the draft.
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("plan")).toHaveCount(0);
  await expect.poll(() => editorFocused(page)).toBe(true);

  // The panel follows the cursor's paragraph.
  const panel = page.getByTestId("panel-plan");
  await expect(panel).toContainText("Paragraph 1 plan");
  await expect(page.getByTestId("panel-plan-type")).toHaveText("Introduction");
  await expect(page.getByTestId("panel-plan-idea")).toHaveText("Intro: open with the commute, end on the thesis");
  await expect(page.getByTestId("panel-plan-goal")).toContainText("Hook the reader with a number");
  await expect(page.getByTestId("panel-plan-info")).toContainText("54 minutes a day (Haddad)");
  await page.keyboard.type("Every day the average worker spends 54 minutes commuting.");
  await page.keyboard.press("Enter");
  await expect(panel).toContainText("Paragraph 2 plan");
  await expect(page.getByTestId("panel-plan-type")).toHaveText("Counterargument");
  await expect(panel).toContainText("Employers save on offices");
  await expect(page.getByTestId("panel-plan-goal")).toHaveCount(0);
  await page.keyboard.type("Employers have cut leases.");
  await page.keyboard.press("Enter");
  await expect(panel).toContainText("Paragraph 3 plan");
  await expect(page.getByTestId("panel-plan-info")).toHaveText("540 euros a year\nOnly 31% reimbursed");
  await page.keyboard.type("Workers pay.");
  // An empty line doesn't count as a paragraph: the next line is still 4.
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(panel).toContainText("Paragraph 4 plan");
  await expect(panel).toContainText("No plan for this paragraph (3 planned)");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  await expect(panel).toContainText("Paragraph 3 plan");

  // next and openers get this paragraph's plan.
  await page.keyboard.type(" Workers ");
  await page.keyboard.type("|n");
  await expect(page.getByTestId("picker")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(bodies.next.at(-1).paragraphPlan).toEqual({
    paragraph: 3,
    of: 3,
    type: "body",
    idea: "Workers pay for home offices",
    goal: "",
    info: "540 euros a year\nOnly 31% reimbursed",
  });
  await page.keyboard.type("|o");
  await expect(page.getByTestId("picker")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(bodies.opener.at(-1).paragraphPlan.paragraph).toBe(3);

  // The chat gets the whole plan and where the cursor is.
  await page.keyboard.type("|c");
  await page.keyboard.type("Does paragraph 3 follow my plan?");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("chat-assistant")).toContainText("Add an API key", { timeout: 10_000 });
  expect(bodies.chat[0].plan).toHaveLength(3);
  expect(bodies.chat[0].plan[0]).toEqual({
    type: "intro",
    idea: "Intro: open with the commute, end on the thesis",
    goal: "Hook the reader with a number",
    info: "54 minutes a day (Haddad)\nThesis last",
  });
  expect(bodies.chat[0].plan[1].type).toBe("counter");
  expect(bodies.chat[0].cursorParagraph).toBe(3);
  await page.keyboard.press("Escape");

  // Reload: kept, and |l opens on the cursor's paragraph (3).
  await page.waitForTimeout(1300);
  await page.reload();
  await expect.poll(() => editorFocused(page)).toBe(true);
  await expect(page.getByTestId("panel-plan")).toContainText("Paragraph 3 plan");
  await page.keyboard.type("|l");
  await expect(page.getByTestId("plan-entry")).toHaveCount(3);
  await expect.poll(() => focusedField(page)).toBe("idea:2");
  await expect(page.getByTestId("plan-type").nth(1)).toHaveValue("counter");

  // Remove paragraph 3, then a blank last one isn't kept.
  await page.getByTestId("plan-remove").nth(2).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("plan-entry")).toHaveCount(2);
  await page.getByTestId("plan-idea").nth(1).focus();
  await page.keyboard.press("Alt+Enter");
  await expect(page.getByTestId("plan-entry")).toHaveCount(3);
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("|l");
  await expect(page.getByTestId("plan-entry")).toHaveCount(2);
});

test("a plan saved before idea / goal / info opens in the new boxes", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  // Write an old-shape plan straight into the stored doc, then reload.
  await page.waitForTimeout(1300);
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("paper-editor");
        open.onsuccess = () => {
          const tx = open.result.transaction("docs", "readwrite");
          const store = tx.objectStore("docs");
          const all = store.getAll();
          all.onsuccess = () => {
            for (const d of all.result) store.put({ ...d, plan: [{ id: "old", plan: "Old intro plan", points: "first\nsecond" }] });
          };
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
      }),
  );
  await page.reload();
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("|l");
  await expect(page.getByTestId("plan-idea").nth(0)).toHaveValue("Old intro plan");
  await expect(page.getByTestId("plan-info").nth(0)).toHaveValue("first\nsecond");
  await expect(page.getByTestId("plan-type").nth(0)).toHaveValue("intro");
});
