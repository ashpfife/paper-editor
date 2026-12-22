// Settings → AI: the "demo AI · add key" tag opens it at the key box; a pasted
// key is saved by the server (only its last 4 characters come back); each
// task's model can be changed, typed in, and put back. Nothing here calls
// Anthropic: the test server runs with AI_MODE=mock and its own settings file.

import { test, expect } from "@playwright/test";
import { editorFocused, shot, startServer, stopServer } from "./helpers";
import { API_PORT } from "../../playwright.config";

test.beforeAll(() => startServer());
test.afterAll(() => stopServer());

const FAKE_KEY = "sk-ant-api03-TESTONLY-not-a-real-key-0000wxyz";

test("API key and models in Settings", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("setup-assignment")).toBeFocused();
  await page.keyboard.press("Control+Enter");
  await expect.poll(() => editorFocused(page)).toBe(true);

  // The demo tag opens Settings with the cursor in the key box.
  await page.getByTestId("demo-ai").click();
  await expect(page.getByTestId("ai-settings")).toBeVisible();
  await expect(page.getByTestId("ai-key")).toBeFocused();
  await expect(page.getByTestId("ai-key-status")).toContainText("No key yet");
  await expect(page.getByTestId("model-synonym")).toHaveValue("claude-haiku-5-5");
  await expect(page.getByTestId("model-next")).toHaveValue("claude-sonnet-5-5");
  await expect(page.getByTestId("model-chat")).toHaveValue("claude-sonnet-5-6");

  // Too short to be a key: refused.
  await page.getByTestId("ai-key").fill("hello");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("ai-message")).toContainText("doesn't look like an API key");

  // A key: saved; the box empties, only the end is shown. (No check is run
  // against Anthropic here, so the key is never sent anywhere.)
  await page.route("**/api/settings/check", (r) => r.fulfill({ json: { ok: true, message: "checked (stubbed)" } }));
  await page.getByTestId("ai-key").fill(FAKE_KEY);
  await page.getByTestId("ai-key-save").click();
  await expect(page.getByTestId("ai-key-status")).toContainText("Using the saved key (…wxyz)");
  await expect(page.getByTestId("ai-key")).toHaveValue("");
  await expect(page.getByTestId("ai-message")).toContainText("checked (stubbed)");

  // The server never hands the key back.
  const got = await page.evaluate(async () =>
    (await fetch("/api/settings/get", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" })).text(),
  );
  expect(got).not.toContain("TESTONLY");
  expect(got).toContain("…wxyz");

  // Pick models: one from the list, one typed in.
  await page.getByTestId("model-chat").selectOption("claude-opus-5-6");
  await page.getByTestId("model-source").selectOption("__other__");
  await page.getByTestId("model-source-other").fill("claude-custom-test");
  await page.keyboard.press("Enter");
  await expect
    .poll(async () => (await (await fetch(`http://127.0.0.1:${API_PORT}/api/health`)).json()).ok)
    .toBe(true);

  // Survives a reload (the server keeps it, not the browser).
  await page.reload();
  await expect.poll(() => editorFocused(page)).toBe(true);
  await page.keyboard.type("|,");
  await expect(page.getByTestId("model-chat")).toHaveValue("claude-opus-5-6");
  await expect(page.getByTestId("model-source-other")).toHaveValue("claude-custom-test");
  await expect(page.getByTestId("ai-key-status")).toContainText("…wxyz");

  // Another provider has its own key and models; going back brings the first one's back.
  await page.getByTestId("ai-provider").selectOption("openai");
  await expect(page.getByTestId("ai-key-status")).toContainText("No key yet");
  await expect(page.getByTestId("ai-key-status")).toContainText("go only to OpenAI");
  await expect(page.getByTestId("model-chat")).toHaveValue("gpt-6.2-sol");
  await expect(page.getByTestId("model-source")).toHaveValue("gpt-6.2-sol");
  await shot(page, "ai-openai");
  await page.getByTestId("ai-provider").selectOption("custom");
  await page.getByTestId("ai-base").fill("not an address");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("ai-message")).toContainText("isn't a web address");
  await page.getByTestId("ai-base").fill("http://localhost:11434/v1/");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("ai-base")).toHaveValue("http://localhost:11434/v1");
  await page.getByTestId("ai-one-model").fill("my-model");
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("model-chat-other")).toHaveValue("my-model");
  await expect(page.getByTestId("model-synonym-other")).toHaveValue("my-model");
  await shot(page, "ai-custom");
  await page.getByTestId("ai-provider").selectOption("anthropic");
  await expect(page.getByTestId("ai-key-status")).toContainText("…wxyz");
  await expect(page.getByTestId("model-chat")).toHaveValue("claude-opus-5-6");

  // Back to the defaults; remove the key.
  await page.getByTestId("ai-models-default").click();
  await expect(page.getByTestId("model-chat")).toHaveValue("claude-sonnet-5-6");
  await expect(page.getByTestId("model-source")).toHaveValue("claude-sonnet-5-6");
  await page.getByTestId("ai-key-remove").click();
  await expect(page.getByTestId("ai-key-status")).toContainText("No key yet");

  // Other sites can't read or change the settings.
  const res = await fetch(`http://127.0.0.1:${API_PORT}/api/settings/get`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://evil.example" },
    body: "{}",
  });
  expect(res.status).toBe(403);
});
