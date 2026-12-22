// The website: accounts, the same papers on two devices, what happens when both
// change one, the code word, and the desktop app signed in to it. Each "device"
// is a browser of its own.

import { expect, test, type Browser, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { execFileSync } from "node:child_process";
import { APP_PORT, CODE_WORD, WEB_PORT, WEB_STATE } from "../../playwright.web.config";

const PASSWORD = "four plain words here";
let n = 0;
const newEmail = () => `writer${Date.now()}${n++}@example.com`;

/** A picture of noise, so its size says how much room it takes. */
function png(side: number): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const ends = Buffer.alloc(8);
    ends.writeUInt32BE(data.length, 0);
    ends.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(side, 0);
  head.writeUInt32BE(side, 4);
  head.set([8, 2, 0, 0, 0], 8);
  const rows = randomBytes((side * 3 + 1) * side);
  for (let y = 0; y < side; y++) rows[y * (side * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(rows, { level: 1 })), chunk("IEND", Buffer.alloc(0))]);
}

async function shot(page: Page, name: string) {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(process.env.SHOTS, `web-${name}.png`) });
}

async function device(browser: Browser, at = `http://localhost:${WEB_PORT}`): Promise<Page> {
  const ctx = await browser.newContext({ baseURL: at, viewport: { width: 1280, height: 860 } });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("page error:", e.message));
  page.on("console", (m) => /Content Security Policy|sync/.test(m.text()) && m.type() === "error" && console.log("console:", m.text()));
  return page;
}
async function fill(page: Page, email: string, password = PASSWORD) {
  await page.getByTestId("signin-email").fill(email);
  await page.getByTestId("signin-password").fill(password);
  await page.getByTestId("signin-go").click();
}
async function create(page: Page, email: string): Promise<string> {
  await page.goto("/");
  await page.getByTestId("signin-create").click();
  await fill(page, email);
  const code = (await page.getByTestId("recovery-code").textContent())!.trim();
  await expect(page.getByTestId("recovery-done")).toBeDisabled();
  await page.getByTestId("recovery-kept").check();
  await page.getByTestId("recovery-done").click();
  return code;
}
async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/");
  await fill(page, email, password);
}
const paper = (page: Page) => page.getByTestId("editor");
/** The new-paper screen opens first, once the app has loaded. */
async function skipSetup(page: Page) {
  await expect(page.locator("#setup-assignment")).toBeVisible({ timeout: 30_000 });
  await page.keyboard.press("Escape");
  await expect(page.locator("#setup-assignment")).toHaveCount(0);
}
async function startWriting(page: Page, text: string) {
  await skipSetup(page);
  await paper(page).click();
  await page.keyboard.type(text);
}
const settle = async (page: Page) => {
  await page.keyboard.press("Control+,");
  await expect(page.getByTestId("sync-status")).toHaveAttribute("data-waiting", "0", { timeout: 20_000 });
  await expect(page.getByTestId("sync-status")).toHaveAttribute("data-state", "idle");
  await page.keyboard.press("Escape");
};
/** What a person does by coming back to the window. */
const look = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event("focus")));
const openFirst = async (page: Page) => {
  await page.getByTestId("home-doc").first().dblclick();
  await expect(paper(page)).toBeVisible();
};

test("an account, and the same paper on another device", async ({ browser }) => {
  const email = newEmail();
  const a = await device(browser);
  await a.goto("/");
  await expect(a.getByTestId("door")).toBeVisible();
  await shot(a, "door");
  await a.getByTestId("signin-create").click();
  await a.getByTestId("signin-name").fill("  Zoë <b> ");
  await fill(a, email, "short");
  await expect(a.getByTestId("signin-error")).toContainText("at least 10");
  await fill(a, email);
  await shot(a, "recovery");
  await a.getByTestId("recovery-kept").check();
  await a.getByTestId("recovery-done").click();
  await startWriting(a, "Remote work moved the cost of training.");
  await settle(a);

  // Inky knows who it's talking to, and can be told otherwise.
  const greeting = a.getByTestId("inky-panel").locator(".chat-empty");
  await a.keyboard.press("Control+j");
  await expect(greeting).toContainText("Hi Zoë b!");
  const asked = a.waitForRequest("**/api/inky");
  await a.getByTestId("inky-input").fill("hello");
  await a.keyboard.press("Enter");
  expect((await asked).postDataJSON()).toMatchObject({ you: "Zoë b" });
  await expect(a.getByTestId("inky-panel").getByTestId("chat-assistant")).toContainText("a few phrases, Zoë b.");
  await a.keyboard.press("Escape");
  await a.keyboard.press("Control+,");
  await a.getByTestId("person-name").fill("Zoë");
  await a.keyboard.press("Enter");
  await expect(a.locator(".person-name")).toContainText("Saved.");
  await a.keyboard.press("Escape");

  const b = await device(browser);
  await signIn(b, email, "not the password at all");
  await expect(b.getByTestId("signin-error")).toContainText("don't match");
  await fill(b, email);
  await expect(b.getByTestId("home-doc")).toHaveCount(1);
  await shot(b, "home");
  await openFirst(b);
  await expect(paper(b)).toContainText("moved the cost of training");

  // What's typed on one shows up on the other, with the paper open on both.
  await paper(b).click();
  await b.keyboard.press("Control+End");
  await b.keyboard.type(" Nobody noticed.");
  await settle(b);
  await look(a);
  await expect(paper(a)).toContainText("Nobody noticed.");

  // Deleting it there closes it here.
  await b.keyboard.press("Control+Shift+h");
  await b.getByTestId("home-doc").first().hover();
  await b.keyboard.press("Delete");
  await b.keyboard.press("Enter");
  await expect(b.getByTestId("home-doc")).toHaveCount(0);
  await b.keyboard.press("Control+,");
  await expect(b.getByTestId("sync-status")).toHaveAttribute("data-waiting", "0", { timeout: 20_000 });
  await look(a);
  await expect(a.getByTestId("home")).toBeVisible();
  await expect(a.getByTestId("home-doc")).toHaveCount(0);
});

test("both devices changed it: the later one stays, the other is kept", async ({ browser }) => {
  const email = newEmail();
  const a = await device(browser);
  await create(a, email);
  await startWriting(a, "The first sentence.");
  await settle(a);
  const b = await device(browser);
  await signIn(b, email);
  await openFirst(b);
  await expect(paper(b)).toContainText("The first sentence.");

  await b.context().setOffline(true);
  await paper(b).click();
  await b.keyboard.press("Control+End");
  await b.keyboard.type(" Written on the train.");
  await expect(b.getByTestId("sync-trouble")).toBeVisible({ timeout: 20_000 });
  await shot(b, "offline");
  await a.keyboard.press("Control+End");
  await a.keyboard.type(" Written at the desk.");
  await settle(a);

  await b.context().setOffline(false);
  await look(b);
  await expect(paper(b)).toContainText("Written at the desk.");
  await expect(paper(b)).not.toContainText("on the train");
  await b.keyboard.press("Control+/");
  await b.keyboard.type("earlier versions");
  await b.keyboard.press("Enter");
  await expect(b.getByTestId("versions")).toContainText("Changed on two devices");
  await b.keyboard.press("Escape");
  await settle(b);
  await look(a);
  await a.keyboard.press("Control+/");
  await a.keyboard.type("earlier versions");
  await a.keyboard.press("Enter");
  await expect(a.getByTestId("versions")).toContainText("Changed on two devices");
});

test("sources come along, and a full account says so", async ({ browser }) => {
  const email = newEmail();
  const a = await device(browser);
  await create(a, email);
  await startWriting(a, "A paper with a source.");
  await a.keyboard.press("Control+/");
  await a.keyboard.type("sources");
  await a.keyboard.press("Enter");
  await expect(a.getByTestId("sources")).toBeVisible();
  await expect(a.getByTestId("folder-row")).toHaveCount(0);
  await a.getByTestId("source-file").setInputFiles([
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Chen found that remote hires took longer to train. ".repeat(40)) },
    { name: "page.png", mimeType: "image/png", buffer: png(400) },
  ]);
  await expect(a.getByTestId("source-row")).toHaveCount(2);
  await expect(a.locator('[data-testid="source-row"][data-status="ready"]')).toHaveCount(2, { timeout: 40_000 });
  await a.keyboard.press("Escape");
  await settle(a);

  const b = await device(browser);
  await signIn(b, email);
  await openFirst(b);
  await b.keyboard.press("Control+/");
  await b.keyboard.type("sources");
  await b.keyboard.press("Enter");
  await expect(b.locator('[data-testid="source-row"][data-status="ready"]')).toHaveCount(2);
  const media = await b.evaluate(async () => {
    const name = (await indexedDB.databases()).map((d) => d.name!).find((x) => x.startsWith("inkling-") && !x.endsWith("-sync"))!;
    return new Promise<number>((done) => {
      const r = indexedDB.open(name);
      r.onsuccess = () => {
        const all = r.result.transaction("sources").objectStore("sources").getAll();
        all.onsuccess = () => done(all.result.filter((s: { media?: { data?: string } }) => s.media?.data).length);
      };
    });
  });
  expect(media).toBe(1);

  // Room for 2 MB in these tests.
  await a.getByTestId("editor").click();
  await a.keyboard.press("Control+/");
  await a.keyboard.type("sources");
  await a.keyboard.press("Enter");
  await a.getByTestId("source-file").setInputFiles([{ name: "big.png", mimeType: "image/png", buffer: png(1560) }]);
  await expect(a.getByTestId("source-row")).toHaveCount(3);
  await a.keyboard.press("Escape");
  await expect(a.getByTestId("sync-trouble")).toContainText("full", { timeout: 40_000 });
});

test("signing out leaves nothing behind, and warns about what isn't saved", async ({ browser }) => {
  const email = newEmail();
  const a = await device(browser);
  const code = await create(a, email);
  await startWriting(a, "Mine alone.");
  await settle(a);
  await a.context().setOffline(true);
  await a.keyboard.type(" And this too.");
  await a.waitForTimeout(1500);
  await a.keyboard.press("Control+,");
  await a.getByTestId("signout").click();
  await expect(a.getByTestId("leave")).toContainText("hasn't reached your account");
  await a.context().setOffline(false);
  await a.getByTestId("signout").click();
  await expect(a.getByTestId("door")).toBeVisible();
  const left = await a.evaluate(async () => ({ dbs: (await indexedDB.databases()).length, kept: localStorage.length }));
  expect(left).toEqual({ dbs: 0, kept: 0 });

  // The recovery code sets a new password, once.
  await a.getByTestId("signin-forgot").click();
  await a.getByTestId("signin-email").fill(email);
  await a.getByTestId("signin-code").fill(code.toLowerCase().replaceAll("-", " "));
  await a.getByTestId("signin-password").fill("five other plain words now");
  await a.getByTestId("signin-go").click();
  await expect(a.getByTestId("recovery-code")).not.toHaveText(code);
  await a.getByTestId("recovery-kept").check();
  await a.getByTestId("recovery-done").click();
  await openFirst(a);
  await expect(paper(a)).toContainText("Mine alone. And this too.");
  const b = await device(browser);
  await signIn(b, email);
  await expect(b.getByTestId("signin-error")).toBeVisible();

  // Changing it signs other devices out, which keep what's written there.
  await fill(b, email, "five other plain words now");
  await openFirst(b);
  await a.keyboard.press("Control+,");
  await a.getByTestId("account-password").click();
  await a.locator("#account-old").fill("five other plain words now");
  await a.locator("#account-new").fill(PASSWORD);
  await a.getByTestId("account-form").getByRole("button").click();
  await expect(a.getByText("Password changed.")).toBeVisible();
  await paper(b).click();
  await b.keyboard.press("Control+End");
  await b.keyboard.type(" Still writing.");
  await expect(b.getByTestId("sync-trouble")).toContainText("signed out", { timeout: 20_000 });
  await b.getByTestId("sync-trouble").click();
  await b.getByTestId("signin-password").fill(PASSWORD);
  await b.getByTestId("signin-go").click();
  await expect(b.getByTestId("sync-status")).toHaveAttribute("data-waiting", "0", { timeout: 20_000 });
  await b.keyboard.press("Escape");
  await expect(paper(b)).toContainText("Still writing.");

  // Gone for good.
  await a.getByTestId("account-delete").click();
  await shot(a, "account");
  await a.locator("#account-old").fill(PASSWORD);
  await a.getByTestId("account-form").getByRole("button").click();
  await expect(a.getByTestId("door")).toBeVisible();
  await fill(a, email);
  await expect(a.getByTestId("signin-error")).toBeVisible();
});

test("the code word opens the AI, and your own key comes first", async ({ browser }) => {
  const a = await device(browser);
  await create(a, newEmail());
  await skipSetup(a);
  await a.keyboard.press("Control+,");
  await a.getByTestId("settings-nav-ai").click();
  await expect(a.getByTestId("ai-demo")).toBeVisible();
  await expect(a.locator('#ai-provider option[value="custom"]')).toHaveCount(0);
  await expect(a.getByTestId("settings-nav-updates")).toHaveCount(0);
  await a.getByTestId("code-word-box").fill("green heron");
  await a.getByTestId("code-word-go").click();
  await expect(a.getByTestId("code-word-error")).toContainText("isn't the code word");
  await a.getByTestId("code-word-box").fill(` ${CODE_WORD.toLowerCase()} `);
  await a.getByTestId("code-word-go").click();
  await expect(a.getByTestId("code-word")).toHaveAttribute("data-on", "true");
  await expect(a.getByTestId("ai-demo")).toHaveCount(0);
  await expect(a.getByTestId("ai-key-status")).toContainText("code word opens");
  await a.getByTestId("code-word").scrollIntoViewIfNeeded();
  await shot(a, "code-word");
  expect(await a.evaluate(() => fetch("/api/settings/get", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).then((r) => r.text()))).not.toContain("sk-ant");
  await a.getByTestId("code-word-off").click();
  await expect(a.getByTestId("ai-demo")).toBeVisible();
});

/** What whoever runs the site does by hand (README, "The website"). */
const sql = (command: string) =>
  execFileSync(process.execPath, ["node_modules/wrangler/bin/wrangler.js", "d1", "execute", "inkling", "--local", "--persist-to", WEB_STATE, "--command", command], {
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
  });
const usage = (page: Page, what: string) =>
  page.evaluate(
    (what) => fetch(`/api/usage/${what}`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).then(async (r) => ({ status: r.status, body: (await r.json()) as any })),
    what,
  );

test("token usage: your own by feature, and everyone's only for the owner", async ({ browser }) => {
  const [writer, boss] = [newEmail(), newEmail()];
  const a = await device(browser);
  await create(a, writer);
  await skipSetup(a);
  await a.keyboard.press("Control+,");
  await a.getByTestId("settings-nav-usage").click();
  await expect(a.getByTestId("usage-none")).toBeVisible();

  const month = new Date().toISOString().slice(0, 7);
  const row = (feature: string, source: string, calls: number, n: number) =>
    `INSERT INTO usage SELECT id, '${month}', '${feature}', '${source}', ${calls}, ${n}, 0, ${n}, ${n / 10} FROM users WHERE email = '${writer}'`;
  sql([row("chat", "site", 4, 50_000), row("synonym", "site", 9, 1_000), row("chat", "app 1", 1, 10_000), `UPDATE users SET owner = 1 WHERE email = '${boss}'`].join("; "));
  await a.getByTestId("usage-last").click();
  await expect(a.getByTestId("usage-none")).toBeVisible();
  await a.getByTestId("usage-now").click();
  await expect(a.locator('[data-feature="chat"] td')).toHaveText(["5", "120,000", "6,000", "126,000"]);
  await expect(a.getByTestId("usage-total")).toHaveText("128,100");
  await shot(a, "usage-mine");
  // Nobody else's, whether or not the page asks.
  await expect(a.getByTestId("usage-all")).toHaveCount(0);
  expect((await usage(a, "all")).status).toBe(403);
  expect((await usage(a, "share")).status).toBe(403);

  const b = await device(browser);
  await create(b, boss);
  await skipSetup(b);
  sql(`UPDATE users SET owner = 1 WHERE email = '${boss}'`);
  await b.reload();
  await expect(b.getByTestId("home").or(paper(b))).toBeVisible();
  await b.keyboard.press("Control+,");
  await b.getByTestId("settings-nav-usage").click();
  await b.getByTestId("usage-all").click();
  const theirs = b.getByTestId("usage-person").filter({ hasText: writer });
  await expect(theirs).toBeVisible();
  await theirs.click();
  await expect(b.getByTestId("usage-whose")).toContainText(writer);
  await expect(b.locator('[data-feature="synonym"] td').first()).toHaveText("9");
  await shot(b, "usage-everyone");
});

/** What this browser's storage holds, as the app reads it. */
const stored = (page: Page, store: "sources" | "docs") =>
  page.evaluate(async (store) => {
    const names = (await indexedDB.databases()).map((d) => d.name!).filter((n) => !n.endsWith("-sync"));
    const all: Record<string, unknown>[] = [];
    for (const name of names) {
      await new Promise<void>((done) => {
        const r = indexedDB.open(name);
        r.onsuccess = () => {
          const d = r.result;
          if (!d.objectStoreNames.contains(store)) return d.close(), done();
          const g = d.transaction(store).objectStore(store).getAll();
          g.onsuccess = () => (all.push(...(g.result as Record<string, unknown>[])), d.close(), done());
        };
      });
    }
    return all;
  }, store);
/** Everything the account holds, asked for the way the app does. */
const online = (page: Page) =>
  page.evaluate(async () => {
    const r = await fetch("/api/sync/changes", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ after: 0 }) });
    return ((await r.json()) as { records: { kind: string; gone?: boolean; body?: string }[] }).records.filter((x) => !x.gone);
  });

test("the app on your own computer: only what you choose goes online", async ({ browser }) => {
  test.setTimeout(150_000);
  const email = newEmail();
  const a = await device(browser);
  await create(a, email);
  await startWriting(a, "Begun on the website.");
  await settle(a);

  const app = await device(browser, `http://localhost:${APP_PORT}`);
  await app.goto("/");
  await startWriting(app, "Begun at home.");
  await app.keyboard.press("Control+/");
  await app.keyboard.type("sources");
  await app.keyboard.press("Enter");
  await expect(app.getByTestId("sources")).toBeVisible();
  const secret = "Unquoted zebra.";
  const body = `Training costs rose by a third after offices closed, according to the survey. Managers reported that new staff took longer to learn the work. ${"Filler that says little about anything. ".repeat(40)}${secret}`;
  await app.getByTestId("source-file").setInputFiles([
    { name: "survey.txt", mimeType: "text/plain", buffer: Buffer.from(body) },
    { name: "chart.png", mimeType: "image/png", buffer: png(400) },
  ]);
  await expect(app.locator('[data-testid="source-row"][data-status="ready"]')).toHaveCount(2, { timeout: 40_000 });
  await app.keyboard.press("Escape");
  await app.keyboard.press("Control+,");
  await app.getByTestId("settings-nav-account").click();
  await shot(app, "app-signin");
  await fill(app, email);
  await expect(app.getByTestId("account-email")).toHaveText(email);
  await app.getByTestId("person-name").fill("Sam");
  await app.keyboard.press("Enter");
  await expect(app.locator(".person-name")).toContainText("Saved.");

  // Signing in shares token counts, and they can say no.
  await app.getByTestId("settings-nav-usage").click();
  await expect(app.getByTestId("usage-share")).toBeChecked();
  await shot(app, "usage-share");
  await app.getByTestId("usage-share").click();
  await expect(app.getByTestId("usage-share")).not.toBeChecked();
  expect((await usage(app, "mine")).body.share).toEqual({ on: false, account: true });
  await app.getByTestId("usage-share").click();
  await expect(app.getByTestId("usage-share")).toBeChecked();
  await app.getByTestId("settings-nav-account").click();

  // Signing in sends nothing; the website's paper comes here.
  const row = app.getByTestId("online-paper").filter({ hasText: "Begun at home" });
  const other = app.getByTestId("online-paper").filter({ hasText: "Begun on the website" });
  await expect(other.getByTestId("online-pick")).toHaveValue("kept");
  await expect(row.getByTestId("online-pick")).toHaveValue("off");
  await app.waitForTimeout(4000);
  expect(JSON.stringify(await online(app))).not.toContain("Begun at home");
  await shot(app, "app-online");

  // Without full sources: the points are there, the text and the picture aren't.
  await row.getByTestId("online-pick").selectOption("lite");
  await expect(app.getByTestId("sync-status")).toHaveAttribute("data-state", "idle");
  await expect(app.getByTestId("sync-status")).toHaveAttribute("data-waiting", "0", { timeout: 20_000 });
  const lite = await online(app);
  expect(JSON.stringify(lite)).toContain("Begun at home");
  expect(JSON.stringify(lite)).not.toContain(secret);
  expect(lite.filter((r) => r.kind === "source")).toHaveLength(2);
  expect(lite.filter((r) => r.kind === "media")).toHaveLength(0);
  await look(a);
  await a.keyboard.press("Control+Shift+h");
  await expect(a.getByTestId("home-doc")).toHaveCount(2);
  await a.getByTestId("home-doc").filter({ hasText: "Begun at home" }).dblclick();
  await expect(paper(a)).toContainText("Begun at home");
  await a.keyboard.press("Control+/");
  await a.keyboard.type("sources");
  await a.keyboard.press("Enter");
  await expect(a.getByTestId("source-row")).toHaveCount(2);
  for (const k of ["ArrowDown", "ArrowDown", "Enter"]) await a.keyboard.press(k);
  await expect(a.getByTestId("source-partial")).toBeVisible();
  await expect(a.getByTestId("source-point").first()).toBeVisible();
  await shot(a, "source-partial");
  await a.keyboard.press("Escape");
  await a.keyboard.press("Escape");

  // Writing on the website comes back, and the full source is still here.
  await paper(a).click();
  await a.keyboard.press("Control+End");
  await a.keyboard.type(" Added online.");
  await settle(a);
  await look(app);
  await expect.poll(async () => JSON.stringify(await stored(app, "docs"))).toContain("Added online");
  expect(JSON.stringify(await stored(app, "sources"))).toContain(secret);

  // With everything, and back.
  await row.getByTestId("online-pick").selectOption("all");
  await expect.poll(async () => JSON.stringify(await online(app)), { timeout: 20_000 }).toContain(secret);
  await expect.poll(async () => (await online(app)).filter((r) => r.kind === "media").length).toBe(1);
  await look(a);
  await expect.poll(async () => JSON.stringify(await stored(a, "sources"))).toContain(secret);
  await row.getByTestId("online-pick").selectOption("lite");
  await expect.poll(async () => JSON.stringify(await online(app)), { timeout: 20_000 }).not.toContain(secret);
  await expect.poll(async () => (await online(app)).filter((r) => r.kind === "media").length).toBe(0);
  await look(a);
  await expect.poll(async () => JSON.stringify(await stored(a, "sources"))).not.toContain(secret);

  // Taken off, once that's confirmed: gone from the website, whole here.
  await row.getByTestId("online-pick").selectOption("off");
  await expect(app.getByTestId("online-confirm")).toBeVisible();
  await shot(app, "app-take-off");
  await app.getByTestId("online-take-off").click();
  await expect.poll(async () => JSON.stringify(await online(app)), { timeout: 20_000 }).not.toContain("Begun at home");
  expect((await online(app)).filter((r) => r.kind === "source")).toHaveLength(0);
  await look(a);
  await a.keyboard.press("Control+Shift+h");
  await expect(a.getByTestId("home-doc")).toHaveCount(1);
  const kept = JSON.stringify(await stored(app, "sources"));
  expect(kept).toContain(secret);
  expect(kept).not.toContain("partial");

  // Put online again and deleted there: it stays here, on this computer only.
  await row.getByTestId("online-pick").selectOption("lite");
  await expect(app.getByTestId("sync-status")).toHaveAttribute("data-waiting", "0", { timeout: 20_000 });
  await expect.poll(async () => JSON.stringify(await online(app))).toContain("Begun at home");
  await look(a);
  await expect(a.getByTestId("home-doc")).toHaveCount(2);
  await a.getByTestId("home-doc").filter({ hasText: "Begun at home" }).click();
  await a.keyboard.press("Delete");
  await a.getByTestId("home-delete-yes").click();
  await expect(a.getByTestId("home-doc")).toHaveCount(1);
  await expect.poll(async () => JSON.stringify(await online(app)), { timeout: 20_000 }).not.toContain("Begun at home");
  await look(app);
  await expect(row.getByTestId("online-pick")).toHaveValue("off");
  expect(JSON.stringify(await stored(app, "sources"))).toContain(secret);
  await app.keyboard.press("Escape");
  await app.keyboard.press("Control+Shift+h");
  await expect(app.getByTestId("home-doc")).toHaveCount(2);
  await expect(app.getByTestId("home-online")).toHaveCount(1);
  await shot(app, "app-home");

  // Signed out, the papers stay on this computer and stop going anywhere.
  await app.keyboard.press("Control+,");
  await app.getByTestId("signout").click();
  await expect(app.getByTestId("signin")).toBeVisible();
  await app.keyboard.press("Escape");
  await expect(app.getByTestId("home-doc")).toHaveCount(2);
  expect(await app.evaluate(() => fetch("/api/sync/changes", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).then((r) => r.status))).toBe(401);
});
