// Updates for the desktop app, from the project's GitHub releases.
//
// Checking: the latest release from the GitHub API (version and notes).
// Installing, after one click on "Update now":
//   - Windows (NSIS) and Linux (AppImage): electron-updater downloads the new
//     installer (latest.yml / latest-linux.yml in the release) and runs it.
//   - Mac: the app isn't signed with a paid certificate, which Squirrel (the
//     usual Mac updater) needs. So the new .zip is downloaded and unpacked
//     here, and a small script swaps the app in place once this copy quits,
//     then opens the new one.
// Anything that can't install itself (a development run, a copy on a disk
// image) opens the download page instead.
//
// Bundled by scripts/build-electron.mjs into electron-dist/updater.mjs, so the
// packaged app needs no node_modules.

import { app, BrowserWindow, ipcMain, shell } from "electron";
import electronUpdater from "electron-updater";
import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, accessSync, constants } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const { autoUpdater } = electronUpdater;

export const REPO = "ashpfife/paper-editor";
const RELEASES = `https://github.com/${REPO}/releases`;
const API_LATEST = `https://api.github.com/repos/${REPO}/releases/latest`;
/** How often to look for a new version while the app is open. */
const CHECK_EVERY_MS = 4 * 60 * 60 * 1000;
/** ...and again sooner when a release is out but this system's files aren't in it yet. */
const FILES_AGAIN_MS = 15 * 60 * 1000;
const isMac = process.platform === "darwin";

/**
 * Compares two versions like "0.2.10" and "v0.3.0-beta.1".
 * @returns {number} below 0 when a is older, 0 when the same, above 0 when newer
 */
export function compareVersions(a, b) {
  const parse = (v) => {
    const [core, pre = ""] = String(v).trim().replace(/^v/i, "").split("-", 2);
    return { nums: core.split(".").map((n) => Number.parseInt(n, 10) || 0), pre };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.nums.length, y.nums.length); i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d) return d;
  }
  // A pre-release comes before its release: 1.0.0-beta < 1.0.0.
  if (x.pre && !y.pre) return -1;
  if (!x.pre && y.pre) return 1;
  return x.pre < y.pre ? -1 : x.pre > y.pre ? 1 : 0;
}

// ---- state, shared with every window ----

const settingsFile = () => path.join(app.getPath("userData"), "updates.json");

function loadSettings() {
  try {
    return { autoCheck: true, ...JSON.parse(readFileSync(settingsFile(), "utf8")) };
  } catch {
    return { autoCheck: true };
  }
}

function saveSettings(s) {
  try {
    writeFileSync(settingsFile(), JSON.stringify(s));
  } catch {
    /* not important */
  }
}

/** @type {import("../src/lib/desktop").UpdateState} */
let state = { current: app.getVersion(), status: "idle", canInstall: false, autoCheck: true };
/** Mac: the unpacked new app, waiting for a restart. */
let macStaged = null;
/** Release assets from the last check (Mac picks its .zip from these). */
let assets = [];

function set(patch) {
  state = { ...state, ...patch };
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send("update:state", state);
  }
}

/** Can this copy replace itself? */
function installable() {
  if (!app.isPackaged) return false;
  if (process.platform === "win32") return true;
  if (process.platform === "linux") return !!process.env.APPIMAGE;
  if (isMac) {
    const bundle = macBundle();
    if (!bundle || bundle.startsWith("/Volumes/") || bundle.includes("/AppTranslocation/")) return false;
    try {
      accessSync(path.dirname(bundle), constants.W_OK);
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

/** The running .app bundle on a Mac. */
function macBundle() {
  const m = /^(.*?\.app)\//.exec(app.getPath("exe"));
  return m ? m[1] : null;
}

// ---- checking ----

let checking = null;

/**
 * A release is public as soon as the first system's build is done, so this
 * one's files can come a few minutes later. Each build uploads this file last.
 */
export function hasFilesFor(names, platform, arch) {
  if (platform === "darwin") return names.some((n) => n.endsWith(`-${arch === "arm64" ? "arm64" : "x64"}.zip`));
  return names.includes(platform === "win32" ? "latest.yml" : "latest-linux.yml");
}

/** `quiet`: a look for something newer still, while a new version is already on offer. */
async function check(quiet = false) {
  if (checking) return checking;
  checking = (async () => {
    if (state.status === "downloading" || state.status === "ready") return state;
    if (!quiet) set({ status: "checking", error: undefined });
    try {
      const r = await fetch(API_LATEST, {
        headers: { accept: "application/vnd.github+json", "user-agent": "Paper-Editor-updater" },
        signal: AbortSignal.timeout(15_000),
      });
      if (!r.ok) throw new Error(r.status === 403 ? "GitHub is busy right now. Try again in a while." : `GitHub answered ${r.status}.`);
      const rel = await r.json();
      const version = String(rel.tag_name ?? "").replace(/^v/i, "");
      const files = Array.isArray(rel.assets) ? rel.assets : [];
      // Update now was pressed meanwhile: leave the download be.
      if (state.status === "downloading" || state.status === "ready") return state;
      const latest = {
        version,
        notes: String(rel.body ?? "").trim(),
        url: rel.html_url || `${RELEASES}/latest`,
        date: rel.published_at,
      };
      const newer = version && compareVersions(version, app.getVersion()) > 0;
      if (newer && state.canInstall && !hasFilesFor(files.map((a) => String(a.name)), process.platform, process.arch)) {
        if (state.autoCheck) setTimeout(() => void check(state.status === "available"), FILES_AGAIN_MS).unref?.();
        throw new Error(`Inkling ${version} has just come out, and its files are still being added. Try again in a few minutes.`);
      }
      assets = files;
      set({ status: newer ? "available" : "none", latest, checkedAt: Date.now() });
    } catch (err) {
      if (!quiet) set({ status: "error", error: friendly(err), checkedAt: Date.now() });
    }
    return state;
  })();
  try {
    return await checking;
  } finally {
    checking = null;
  }
}

function friendly(err) {
  const msg = err instanceof Error ? err.message : String(err);
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|ETIMEDOUT|network|timeout|aborted/i.test(msg)) {
    return "Couldn't reach GitHub. Check your internet connection.";
  }
  return msg;
}

// ---- downloading ----

async function download() {
  if (state.status === "ready") return state;
  if (state.status !== "available") await check();
  if (state.status !== "available") return state;
  if (!state.canInstall) {
    // Can't replace itself: take the writer to the download page.
    void shell.openExternal(state.latest?.url || `${RELEASES}/latest`);
    return state;
  }
  set({ status: "downloading", percent: 0, error: undefined });
  try {
    if (isMac) await downloadMac();
    else await downloadWithElectronUpdater();
    set({ status: "ready", percent: 100 });
  } catch (err) {
    set({ status: "error", error: `The download didn't finish: ${friendly(err)}` });
  }
  return state;
}

async function downloadWithElectronUpdater() {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = null;
  const onProgress = (p) => set({ percent: Math.round(p.percent ?? 0) });
  autoUpdater.on("download-progress", onProgress);
  try {
    const r = await autoUpdater.checkForUpdates();
    if (!r?.updateInfo || compareVersions(r.updateInfo.version, app.getVersion()) <= 0) {
      throw new Error("the new version's files aren't ready yet. Try again in a few minutes.");
    }
    await autoUpdater.downloadUpdate();
  } finally {
    autoUpdater.removeListener("download-progress", onProgress);
  }
}

async function downloadMac() {
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  const asset = assets.find((a) => typeof a.name === "string" && a.name.endsWith(`-${arch}.zip`));
  if (!asset) throw new Error("this release has no Mac update file yet. Try again in a few minutes.");
  const dir = path.join(os.tmpdir(), `paper-editor-update-${state.latest.version}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const zip = path.join(dir, "update.zip");
  const res = await fetch(asset.browser_download_url, { headers: { "user-agent": "Paper-Editor-updater" } });
  if (!res.ok || !res.body) throw new Error(`GitHub answered ${res.status}.`);
  const total = Number(res.headers.get("content-length")) || asset.size || 0;
  let got = 0;
  const body = Readable.fromWeb(res.body);
  body.on("data", (chunk) => {
    got += chunk.length;
    if (total) set({ percent: Math.min(99, Math.round((got / total) * 100)) });
  });
  await pipeline(body, createWriteStream(zip));
  const out = path.join(dir, "app");
  const unzip = spawnSync("/usr/bin/ditto", ["-x", "-k", zip, out]);
  if (unzip.status !== 0) throw new Error("the update file couldn't be unpacked.");
  const found = readdirSync(out).find((n) => n.endsWith(".app"));
  if (!found) throw new Error("the update file had no app in it.");
  macStaged = path.join(out, found);
}

// ---- installing ----

function install() {
  if (state.status !== "ready") return false;
  if (isMac) {
    const bundle = macBundle();
    if (!bundle || !macStaged || !existsSync(macStaged)) return false;
    // Waits for this copy to quit, swaps the app (under the new version's own
    // name, e.g. "Paper Editor.app" became "Inkling.app"), then opens it.
    const script = path.join(path.dirname(path.dirname(macStaged)), "install.sh");
    const dest = path.join(path.dirname(bundle), path.basename(macStaged));
    writeFileSync(
      script,
      [
        "#!/bin/sh",
        `PID=${process.pid}`,
        `OLD=${shellQuote(bundle)}`,
        `DEST=${shellQuote(dest)}`,
        `NEW=${shellQuote(macStaged)}`,
        'while kill -0 "$PID" 2>/dev/null; do sleep 0.3; done',
        'rm -rf "$OLD.old"',
        'if mv "$OLD" "$OLD.old"; then',
        '  if [ "$DEST" != "$OLD" ]; then rm -rf "$DEST"; fi',
        '  if mv "$NEW" "$DEST"; then rm -rf "$OLD.old"; else mv "$OLD.old" "$OLD"; DEST="$OLD"; fi',
        'fi',
        'xattr -cr "$DEST" 2>/dev/null',
        'open "$DEST"',
      ].join("\n"),
      { mode: 0o755 },
    );
    spawn("/bin/sh", [script], { detached: true, stdio: "ignore" }).unref();
    app.quit();
    return true;
  }
  // Windows and Linux: run the installer silently and start the new version.
  setImmediate(() => autoUpdater.quitAndInstall(true, true));
  return true;
}

const shellQuote = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

// ---- wiring ----

/**
 * Sets up the updater: IPC for the page, a check soon after start and every
 * few hours (unless turned off), and "what's new" after an update.
 * @param {(url: string) => boolean} trusted whether a page may use these calls
 */
export function setUpUpdates(trusted) {
  const settings = loadSettings();
  // Remember which version ran last, to say "updated" once after an update.
  const previous = settings.lastVersion;
  const justUpdatedFrom = previous && compareVersions(app.getVersion(), previous) > 0 ? previous : undefined;
  saveSettings({ ...settings, lastVersion: app.getVersion() });
  state = { ...state, canInstall: installable(), autoCheck: settings.autoCheck !== false, justUpdatedFrom };

  const guard = (fn) => (e, ...args) => {
    if (!trusted(e.senderFrame?.url ?? "")) throw new Error("not allowed");
    return fn(...args);
  };
  ipcMain.handle("update:get", guard(() => state));
  ipcMain.handle("update:check", guard(() => check()));
  ipcMain.handle("update:download", guard(() => download()));
  ipcMain.handle("update:install", guard(() => install()));
  ipcMain.handle(
    "update:auto",
    guard((on) => {
      saveSettings({ ...loadSettings(), autoCheck: !!on });
      set({ autoCheck: !!on });
      return state;
    }),
  );
  ipcMain.handle(
    "update:seen",
    guard(() => {
      set({ justUpdatedFrom: undefined });
      return state;
    }),
  );

  const auto = () => {
    if (!state.autoCheck) return;
    if (state.status === "available") void check(true);
    else if (state.status === "idle" || state.status === "none" || state.status === "error") void check();
  };
  setTimeout(auto, 8_000);
  setInterval(auto, CHECK_EVERY_MS).unref?.();
}

/** For the menu: check now and bring the answer up in Settings. */
export function checkFromMenu(win) {
  win?.webContents.send("menu:action", "updates");
  void check();
}
