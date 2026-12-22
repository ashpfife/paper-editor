import { expect, it, vi } from "vitest";
import type { UpdateState } from "./desktop";

vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
vi.mock("electron", () => ({ app: { getVersion: () => "0.5.0" }, BrowserWindow: {}, ipcMain: {}, shell: {} }));
vi.mock("electron-updater", () => ({ default: { autoUpdater: {} } }));
const { cleanLater, isWaiting, shouldAsk, timeFor } = await import("./updateLater");
// @ts-expect-error plain JavaScript, with no types
const { hasFilesFor } = await import("../../electron/updater.mjs");

const HOUR = 3_600_000;
const s = (over: Partial<UpdateState> = {}): UpdateState => ({ current: "0.5.0", status: "available", latest: { version: "0.6.0", notes: "", url: "" }, canInstall: true, autoCheck: true, ...over });
const now = new Date(2026, 11, 21, 22, 40).getTime();

it("asks once a new version is there, and not before", () => {
  expect(shouldAsk(s(), {}, now)).toBe(true);
  expect(shouldAsk(s({ status: "ready" }), {}, now)).toBe(true);
  for (const status of ["idle", "checking", "none", "downloading", "error"] as const) expect(shouldAsk(s({ status }), {}, now)).toBe(false);
  expect(shouldAsk(null, {}, now)).toBe(false);
});

it("waits until the time asked for, whichever version is newest by then", () => {
  const until = timeFor("tomorrow", now);
  expect(new Date(until).getHours()).toBe(8);
  expect(new Date(until).getDate()).toBe(22);
  expect(new Date(timeFor("week", now)).getDate()).toBe(28);
  const newer = s({ latest: { version: "0.7.0", notes: "", url: "" } });
  expect(shouldAsk(newer, { until }, until - 1)).toBe(false);
  expect(shouldAsk(newer, { until }, until)).toBe(true);
  expect(shouldAsk(s(), { until: timeFor("hour", now) }, now + HOUR)).toBe(true);
  // A clock that was set wrong doesn't silence it for years.
  expect(isWaiting({ until: now + 400 * 24 * HOUR }, now)).toBe(false);
});

it("skips one version only", () => {
  expect(shouldAsk(s(), { skip: "0.6.0" }, now)).toBe(false);
  expect(shouldAsk(s({ latest: { version: "0.6.1", notes: "", url: "" } }), { skip: "0.6.0" }, now)).toBe(true);
});

it("ignores anything odd that was saved", () => {
  for (const raw of [null, "x", { until: "soon", skip: 3 }, []]) expect(cleanLater(raw)).toEqual({});
});

it("offers a release only once this system's files are in it", () => {
  const mac = ["Inkling-0.6.0-arm64.zip", "latest-mac.yml"];
  expect(hasFilesFor(mac, "win32", "x64")).toBe(false);
  expect(hasFilesFor([...mac, "Inkling-Setup-0.6.0.exe"], "win32", "x64")).toBe(false);
  expect(hasFilesFor([...mac, "latest.yml"], "win32", "x64")).toBe(true);
  expect(hasFilesFor(mac, "darwin", "arm64")).toBe(true);
  expect(hasFilesFor(mac, "darwin", "x64")).toBe(false);
  expect(hasFilesFor(["latest-linux.yml"], "linux", "x64")).toBe(true);
});
