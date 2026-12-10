// Paper Editor as a desktop app. The app's own server (the same one `npm start`
// runs) starts inside this process on a fixed local port, and the window
// shows the built app from it. Pop-out windows (chat, side panel) are real
// app windows. Settings and the API key are shared with the browser version
// (~/.paper-editor/settings.json); papers live in this app's own storage.

import { app, BrowserWindow, Menu, dialog, nativeTheme, shell, screen } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
/** Fixed, so the app's storage (which belongs to its address) is the same every time. */
const PORT = Number(process.env.PAPER_EDITOR_PORT || 47615);
const URL_BASE = `http://127.0.0.1:${PORT}`;
const isMac = process.platform === "darwin";

app.setName("Paper Editor");
if (process.env.PAPER_EDITOR_USER_DATA) app.setPath("userData", process.env.PAPER_EDITOR_USER_DATA);

// One copy at a time: a second launch brings the first one forward.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const w = mainWindow;
    if (w) {
      if (w.isMinimized()) w.restore();
      w.focus();
    }
  });
  app.whenReady().then(start);
}

/** @type {BrowserWindow | null} */
let mainWindow = null;

// ---- the server ----

async function health() {
  try {
    const r = await fetch(`${URL_BASE}/api/health`, { signal: AbortSignal.timeout(1000) });
    return r.ok ? await r.json() : "other";
  } catch {
    return null;
  }
}

async function startServer() {
  const already = await health();
  if (already === "other" || (already && !already.app)) {
    throw new Error(`Port ${PORT} on this computer is used by another program.`);
  }
  if (already) return; // our own server, from a copy still closing
  process.env.SERVE_CLIENT = "1";
  process.env.API_PORT = String(PORT);
  process.env.PAPER_EDITOR_DIST = path.join(root, "dist");
  // Bundled by scripts/build-electron.mjs; the dev fallback runs the TypeScript.
  const bundled = path.join(root, "electron-dist", "server.mjs");
  if (!existsSync(bundled)) throw new Error("The server isn't built. Run: npm run electron:build");
  await import(pathToUrl(bundled));
  for (let i = 0; i < 100; i++) {
    if (await health()) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error("The app's server didn't start.");
}

const pathToUrl = (p) => new URL(`file:///${p.replace(/\\/g, "/").replace(/^\/+/, "")}`).href;

// ---- window size and place, remembered ----

const stateFile = () => path.join(app.getPath("userData"), "window.json");

function loadState() {
  try {
    const s = JSON.parse(readFileSync(stateFile(), "utf8"));
    const visible = screen.getAllDisplays().some((d) => {
      const a = d.workArea;
      return s.x < a.x + a.width - 100 && s.x + s.width > a.x + 100 && s.y >= a.y - 20 && s.y < a.y + a.height - 100;
    });
    return visible ? s : { width: s.width, height: s.height, maximized: s.maximized };
  } catch {
    return { width: 1400, height: 900 };
  }
}

function saveState(w) {
  try {
    const b = w.getNormalBounds();
    writeFileSync(stateFile(), JSON.stringify({ ...b, maximized: w.isMaximized() }));
  } catch {
    /* not important */
  }
}

// ---- windows ----

/** The page's own background, so a new window doesn't flash white. */
const background = () => (nativeTheme.shouldUseDarkColors ? "#1b1a18" : "#f7f5f0");

function webPreferences() {
  return { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true };
}

function wire(win) {
  // Links to other sites open in the normal browser.
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith(URL_BASE)) {
      e.preventDefault();
      void shell.openExternal(url);
    }
  });
  // Pop-outs (window.open with no address) become app windows; links go to the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url === "" || url === "about:blank") {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          backgroundColor: background(),
          minWidth: 240,
          minHeight: 240,
          webPreferences: webPreferences(),
        },
      };
    }
    if (/^https?:/.test(url) && !url.startsWith(URL_BASE)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("did-create-window", (child) => {
    wire(child);
  });
  contextMenu(win);
}

/** Right-click: spelling suggestions, then cut / copy / paste. */
function contextMenu(win) {
  win.webContents.on("context-menu", (_e, p) => {
    const items = [];
    if (p.misspelledWord) {
      for (const s of p.dictionarySuggestions.slice(0, 6)) {
        items.push({ label: s, click: () => win.webContents.replaceMisspelling(s) });
      }
      if (!p.dictionarySuggestions.length) items.push({ label: "No suggestions", enabled: false });
      items.push({
        label: "Add to dictionary",
        click: () => win.webContents.session.addWordToSpellCheckerDictionary(p.misspelledWord),
      });
      items.push({ type: "separator" });
    }
    if (p.isEditable) items.push({ role: "cut", enabled: p.editFlags.canCut });
    if (p.isEditable || p.selectionText) items.push({ role: "copy", enabled: p.editFlags.canCopy });
    if (p.isEditable) items.push({ role: "paste", enabled: p.editFlags.canPaste }, { role: "selectAll" });
    if (p.linkURL && !p.linkURL.startsWith(URL_BASE)) {
      items.push({ type: "separator" }, { label: "Open link in browser", click: () => shell.openExternal(p.linkURL) });
    }
    if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
  });
}

function createMainWindow() {
  const s = loadState();
  const win = new BrowserWindow({
    x: s.x,
    y: s.y,
    width: s.width,
    height: s.height,
    minWidth: 640,
    minHeight: 400,
    title: "Paper Editor",
    backgroundColor: background(),
    autoHideMenuBar: !isMac,
    show: false,
    icon: path.join(root, "build", "icon.png"),
    webPreferences: webPreferences(),
  });
  if (s.maximized) win.maximize();
  win.once("ready-to-show", () => win.show());
  win.on("close", () => saveState(win));
  wire(win);
  void win.loadURL(URL_BASE);
  return win;
}

function buildMenu() {
  // No zoom items: Ctrl+= / Ctrl+- / Ctrl+0 are the app's own page zoom.
  /** @type {Electron.MenuItemConstructorOptions[]} */
  const template = [
    ...(isMac ? [{ role: "appMenu" }] : []),
    {
      label: "File",
      submenu: [
        {
          label: "Home",
          // The page handles Ctrl+Shift+H itself; this is the same thing from the menu.
          accelerator: "CmdOrCtrl+Shift+H",
          registerAccelerator: false,
          click: () => {
            mainWindow?.focus();
            void mainWindow?.webContents.executeJavaScript('window.dispatchEvent(new Event("paper-editor:home"))');
          },
        },
        { type: "separator" },
        isMac ? { role: "close" } : { role: "quit" },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "selectAll" },
      ],
    },
    {
      label: "View",
      submenu: [{ role: "reload" }, { role: "togglefullscreen" }, { type: "separator" }, { role: "toggleDevTools" }],
    },
    {
      label: "Help",
      submenu: [
        { label: "Paper Editor on GitHub", click: () => shell.openExternal("https://github.com/ashpfife/paper-editor") },
        { label: "Get an Anthropic API key", click: () => shell.openExternal("https://platform.claude.com/settings/keys") },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function start() {
  buildMenu();
  try {
    await startServer();
  } catch (err) {
    dialog.showErrorBox("Paper Editor couldn't start", `${err instanceof Error ? err.message : err}`);
    app.quit();
    return;
  }
  mainWindow = createMainWindow();
  // Closing the main window ends the app, pop-outs and all.
  mainWindow.on("closed", () => {
    mainWindow = null;
    app.quit();
  });
}

// Closing the main window closes its pop-outs (the page does that) and quits.
app.on("window-all-closed", () => app.quit());
