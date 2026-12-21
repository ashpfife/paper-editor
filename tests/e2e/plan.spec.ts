// The paragraph plan, keyboard only, in demo mode: |l opens it; each paragraph
// has a type (dropdown), an idea, notes and, if wanted, a goal. Alt+Enter adds
// one, Alt+↑ moves one, Esc saves. The side panel follows the cursor's paragraph; next,
// openers and the chat get the plan; it survives a reload and reopens at the
// cursor's paragraph.

import { test, expect, type Page } from "@playwright/test";
import { editorFocused, shot, startServer, stopServer } from "./helpers";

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
  await expect(page.getByTestId("panel-plan")).toHaveCount(0);
  await expect(page.getByTestId("todo-plan")).toHaveText("Plan the paragraphs");

  // |l: the plan opens on paragraph 1's idea; the first paragraph is an introduction.
  await page.keyboard.type("|l");
  await expect(page.getByTestId("plan")).toBeVisible();
  await expect.poll(() => focusedField(page)).toBe("idea:0");
  await expect(page.getByTestId("plan-type").nth(0)).toHaveValue("intro");
  await page.keyboard.type("Intro: open with the commute, end on the thesis");
  // Tab goes to the notes; Alt+G asks for a goal.
  await expect(page.getByTestId("plan-goal")).toHaveCount(0);
  await page.keyboard.press("Alt+g");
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
  await expect(panel).toContainText("Nothing planned for this one");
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
  await page.keyboard.press("Alt+Backspace");
  await expect(page.getByTestId("plan-entry")).toHaveCount(2);
  await page.getByTestId("plan-idea").nth(1).focus();
  await page.keyboard.press("Alt+Enter");
  await expect(page.getByTestId("plan-entry")).toHaveCount(3);
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("|l");
  await expect(page.getByTestId("plan-entry")).toHaveCount(2);
});

test("titled sections: roles, headings on the page, the panel follows them", async ({ page }) => {
  const bodies: any[] = [];
  page.on("request", (r) => r.url().endsWith("/api/next") && bodies.push(JSON.parse(r.postData() ?? "{}")));
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect.poll(() => editorFocused(page)).toBe(true);

  // A titled section from the keyboard: its title says its role, and its paragraphs take it.
  await page.keyboard.type("|l");
  await shot(page, "plan-empty");
  await page.keyboard.press("Alt+Shift+Enter");
  await page.keyboard.type("Introduction");
  await expect(page.getByTestId("plan-section-role")).toHaveValue("intro");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Letters inside letters");
  await page.keyboard.press("Alt+Enter");
  await page.keyboard.type("Booth on reliability");
  await expect(page.getByTestId("plan-type").nth(1)).toHaveValue("intro");
  await page.keyboard.press("Alt+Shift+Enter");
  await page.keyboard.type("The clown");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Play as a pose");
  await page.keyboard.press("Alt+Enter");
  await page.keyboard.type("The author admits it");
  // The role is a menu; paragraphs that had the old one follow.
  await page.getByTestId("plan-section-role").nth(1).selectOption("counter");
  await expect(page.getByTestId("plan-type").nth(3)).toHaveValue("counter");
  await page.getByTestId("plan-type").nth(3).selectOption("rebuttal");
  // Past the end of a section, a paragraph moves into the next one, and back.
  await page.getByTestId("plan-idea").nth(1).focus();
  await page.keyboard.press("Alt+ArrowDown");
  await expect(page.getByTestId("plan-section").nth(1).getByTestId("plan-entry")).toHaveCount(3);
  await page.keyboard.press("Alt+ArrowUp");
  await expect(page.getByTestId("plan-section").nth(1).getByTestId("plan-entry")).toHaveCount(2);
  await shot(page, "plan-sections");

  // The titles go onto the page, with the cursor under the first.
  await page.getByTestId("plan-titles").click();
  await expect.poll(() => editorFocused(page)).toBe(true);
  await expect(page.locator(".prose h2")).toHaveText(["Introduction", "The clown"]);
  await page.keyboard.type("One.");
  await expect(page.getByTestId("panel-plan-idea")).toHaveText("Letters inside letters");
  await expect(page.getByTestId("panel-plan-section")).toHaveText("Introduction, 1 of 2");
  // A third paragraph the plan doesn't have, and the next section still starts at its own first.
  await page.keyboard.press("Enter");
  await page.keyboard.type("Two.");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Three, unplanned.");
  await expect(page.getByTestId("panel-plan")).toContainText("Nothing planned for this one");
  await page.keyboard.press("Control+End");
  await page.keyboard.type("Four.");
  await expect(page.getByTestId("panel-plan-idea")).toHaveText("Play as a pose");
  await expect(page.getByTestId("panel-plan")).toContainText("Paragraph 4 plan");
  await shot(page, "plan-panel");
  await page.keyboard.type("|n");
  await expect(page.getByTestId("picker")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(bodies[0].paragraphPlan.section).toEqual({ title: "The clown", role: "counter", paragraph: 1, of: 2 });

  // Kept, and nothing left to add. Taking a title off keeps its paragraphs.
  await page.keyboard.type("|l");
  await expect(page.getByTestId("plan-section-title").nth(1)).toHaveValue("The clown");
  await expect(page.getByTestId("plan-titles")).toHaveCount(0);
  await page.getByTestId("plan-section-title").nth(1).focus();
  await page.keyboard.press("Alt+Backspace");
  await expect(page.getByTestId("plan-section")).toHaveCount(1);
  await expect(page.getByTestId("plan-entry")).toHaveCount(4);
});

test("a draft with headings: the plan opens on them, and leaves no trace unless used", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.evaluate(() => (window as any).__paper.editor.commands.setContent("<h1>Frames</h1><h2>Introduction</h2><p>One.</p><p>Two.</p><h2>The clown</h2><p>Three.</p>"));
  await page.keyboard.type("|l");
  await expect(page.getByTestId("plan-section-title")).toHaveCount(2);
  await expect(page.getByTestId("plan-entry")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("todo-plan")).toBeVisible();
});

test("kinds of writing: a story has a premise and events, and no sources", async ({ page }) => {
  const bodies: any[] = [];
  page.on("request", (r) => r.url().endsWith("/api/opener") && bodies.push(JSON.parse(r.postData() ?? "{}")));
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await shot(page, "setup-essay");
  await page.getByTestId("mode-story").click();
  await expect(page.getByTestId("setup-assignment")).toHaveCount(0);
  await expect(page.getByTestId("setup-folder")).toHaveCount(0);
  await page.getByTestId("setup-thesis").fill("A lighthouse keeper finds letters from the future.");
  await page.getByTestId("setup-points").fill("The first letter\nThe storm\nThe reply");
  await shot(page, "setup-story");
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);
  await expect(page.locator(".panel")).toContainText("Premise");
  await expect(page.getByTestId("panel-next")).toHaveText("Event 1: The first letter");
  await expect(page.getByTestId("tb-cite")).toHaveCount(0);
  await expect(page.getByTestId("tb-sources")).toHaveCount(0);

  // The plan starts from the events, one each, with a story's own roles.
  await page.keyboard.type("|l");
  await page.getByTestId("plan-from-points").click();
  await expect(page.getByTestId("plan-idea").nth(1)).toHaveValue("The storm");
  await expect(page.getByTestId("plan-type").nth(1)).toHaveValue("scene");
  await expect(page.getByTestId("plan-type").nth(1)).not.toContainText("Counterargument");
  await shot(page, "plan-story");
  await page.keyboard.press("Escape");
  await page.keyboard.type("The lamp ");
  await page.keyboard.type("|o");
  await expect(page.getByTestId("picker")).toBeVisible();
  await page.keyboard.press("Escape");
  expect(bodies[0].mode).toBe("story");
  await shot(page, "story-page");

  // Any part can be turned back on, for this paper only.
  await page.keyboard.press("Control+/");
  await page.keyboard.type("turn on off fiction");
  await page.keyboard.press("Enter");
  await page.getByTestId("part-sources").check();
  await expect(page.getByTestId("setup-folder")).toBeVisible();
  await shot(page, "setup-parts");
  await page.getByTestId("setup-done").click();
  await expect(page.getByTestId("tb-cite")).toBeVisible();
  // The next paper starts as the same kind, with that kind's own parts.
  await page.waitForTimeout(1200);
  await page.keyboard.press("Control+/");
  await page.keyboard.type("new paper");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("mode-story")).toHaveAttribute("aria-checked", "true");
  await expect(page.getByTestId("setup-folder")).toHaveCount(0);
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
