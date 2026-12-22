// Inky's walkthrough: opens by itself the first time, once, and leads to the
// first paper's setup.

import path from "node:path";
import { expect, test } from "@playwright/test";
import { startServer, stopServer } from "./helpers";

test.use({ storageState: { cookies: [], origins: [] } });
test.beforeAll(startServer);
test.afterAll(stopServer);

test("Inky shows a new writer around, once", async ({ page }) => {
  await page.goto("/");
  const tour = page.getByTestId("tour");
  await expect(tour).toContainText("Hi, I'm Inky!");
  const next = page.getByTestId("tour-next");
  const at = async (step: number) => {
    await expect(tour).toHaveAttribute("data-step", String(step));
    expect(await tour.evaluate((e) => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth)).toBe(true);
    if (!process.env.SHOTS) return;
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(process.env.SHOTS, `tour-${step}.png`) });
  };

  // The key first; it can wait.
  await expect(page.getByTestId("ai-key")).toBeFocused();
  await expect(page.getByTestId("model-chat")).toHaveCount(0);
  await expect(next).toHaveText("Add it later");
  await at(1);
  await next.click();

  // Then Inky, who changes as you pick.
  await page.getByTestId("ink-green").click();
  await page.getByTestId("wear-scarf").click();
  await page.getByTestId("inky-name").fill("Blot");
  await expect(tour.locator(".tour-stage .inky")).toHaveAttribute("data-ink", "green");
  await at(2);
  await page.keyboard.press("Enter");

  // No account here, and none needed.
  await expect(page.getByTestId("signin")).toBeVisible();
  await at(3);
  await next.click();

  await page.getByTestId("tour-theme-dark").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await at(4);
  await page.getByTestId("tour-theme-light").click();
  await page.getByTestId("tour-page-class").click();
  await expect(page.getByTestId("tour-page-class")).toHaveAttribute("aria-checked", "true");
  await next.click();

  await page.getByTestId("tour-kind-story").click();
  await page.getByTestId("tour-style-apa").click();
  await at(5);
  await next.click();

  await page.getByTestId("tour-dialect").selectOption("uk");
  await page.getByTestId("tour-proof").selectOption("suggest");
  await at(6);
  await next.click();

  await at(7);
  await page.keyboard.press("ArrowLeft");
  await expect(tour).toHaveAttribute("data-step", "6");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");

  await page.getByTestId("tour-trigger").fill("a");
  await expect(tour.getByRole("alert")).toBeVisible();
  await page.getByTestId("tour-trigger").fill("~");
  await expect(tour.locator("#tour-text kbd").first()).toHaveText("~");
  await at(8);
  await next.click();
  for (const step of [9, 10, 11]) {
    await at(step);
    await page.keyboard.press("Enter");
  }
  await expect(page.getByTestId("tour-key")).toBeVisible();
  await at(12);
  await page.keyboard.press("Enter");

  // On to the first paper, which is what was picked.
  await expect(tour).toHaveCount(0);
  await expect(page.locator(".setup-backdrop")).toBeVisible();
  await expect(page.getByTestId("mode-story")).toHaveAttribute("aria-checked", "true");
  const kept = await page.evaluate(() => JSON.stringify(localStorage));
  for (const x of ["story", "apa", "double", "suggest", "Blot", "~"]) expect(kept).toContain(x);

  await page.keyboard.press("Escape");
  await page.reload();
  await expect(page.getByTestId("editor")).toBeVisible();
  await page.waitForTimeout(500);
  await expect(tour).toHaveCount(0);

  // Again when asked for.
  await page.keyboard.press("Control+/");
  await page.keyboard.type("show me around");
  await page.keyboard.press("Enter");
  await expect(tour).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour).toHaveCount(0);
});

test("skipping goes straight to the first paper", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("tour")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
});
