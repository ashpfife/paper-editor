// Inkling (formerly Paper Editor) as a desktop app. The app's own server (the same one `npm start`
// runs) starts inside this process on a fixed local port, and the window
// shows the built app from it. Pop-out windows (chat, side panel) are real
// app windows. Settings and the API key are shared with the browser version
// (~/.paper-editor/settings.json); papers live in this app's own storage.

import { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, shell, screen } from "electron";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
/** Fixed, so the app's storage (which belongs to its address) is the same every time. */
const PORT = Number(process.env.PAPER_EDITOR_PORT || 47615);
const URL_BASE = `http://127.0.0.1:${PORT}`;
const isMac = process.platform === "darwin";

// The app was called "Paper Editor" before it became Inkling: its papers stay
// in the folder of that name, so nothing is lost by the rename.
app.setPath("userData", process.env.PAPER_EDITOR_USER_DATA || path.join(app.getPath("appData"), "Paper Editor"));
app.setName("Inkling");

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
  return {
    contextIsolation: true,
    nodeIntegration: false,
    sandbox: true,
    spellcheck: true,
    preload: path.join(here, "preload.cjs"),
  };
}

/** Only the app's own pages may use the desktop bridge. */
const trusted = (url) => url === URL_BASE || url.startsWith(URL_BASE + "/");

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
    title: "Inkling",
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

/** Asks the page to do something from the menu (see onMenu in src/App.tsx). */
function send(action) {
  const w = mainWindow;
  if (!w) return;
  if (w.isMinimized()) w.restore();
  w.focus();
  w.webContents.send("menu:action", action);
}

/**
 * A menu item the page carries out. Shortcuts marked `page` are handled by
 * the page itself (they work in the browser version too), so the menu only
 * shows them.
 */
const item = (label, action, accelerator, page = true) => ({
  label,
  accelerator,
  registerAccelerator: accelerator ? !page : undefined,
  click: () => send(action),
});

function buildMenu() {
  // No zoom items: Ctrl+= / Ctrl+- / Ctrl+0 are the app's own page zoom.
  /** @type {Electron.MenuItemConstructorOptions[]} */
  const template = [
    ...(isMac
      ? [
          {
            role: "appMenu",
            submenu: [
              { role: "about" },
              { label: "Check for Updates…", click: () => updates?.checkFromMenu(mainWindow) },
              { type: "separator" },
              item("Settings…", "settings", "Cmd+,"),
              { type: "separator" },
              { role: "services" },
              { type: "separator" },
              { role: "hide" },
              { role: "hideOthers" },
              { role: "unhide" },
              { type: "separator" },
              { role: "quit" },
            ],
          },
        ]
      : []),
    {
      label: "File",
      submenu: [
        item("New Paper", "new", "CmdOrCtrl+N", false),
        // The page handles Ctrl+Shift+H itself; this is the same thing from the menu.
        item("Open…", "open-file", "CmdOrCtrl+O"),
        item("Bring In a Plan…", "plan-import"),
        item("Kind of Writing…", "mode"),
        item("All Papers (Home)", "home", "CmdOrCtrl+Shift+H"),
        { type: "separator" },
        {
          label: "Export",
          submenu: [
            item("Word Document (.docx)…", "export-docx"),
            item("PDF…", "export-pdf"),
            item("Markdown (.md)…", "export-md"),
            item("Plain Text (.txt)…", "export-txt"),
            { type: "separator" },
            item("Copy as Rich Text", "copy-rich"),
          ],
        },
        {
          label: "Print…",
          accelerator: "CmdOrCtrl+P",
          click: () => mainWindow?.webContents.print({}),
        },
        { type: "separator" },
        item("Save This Version", "save-version"),
        item("Earlier Versions…", "versions"),
        item("Back Up All Papers…", "backup"),
        { type: "separator" },
        ...(isMac ? [{ role: "close" }] : [item("Settings…", "settings", "Ctrl+,"), { type: "separator" }, { role: "quit" }]),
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
        { type: "separator" },
        item("Find…", "find", "CmdOrCtrl+F"),
        item("Find and Replace…", "replace", isMac ? "Cmd+Alt+F" : "Ctrl+H"),
        { type: "separator" },
        item("Next Spelling or Grammar Issue", "check-next", "F7"),
        item("Check Spelling and Grammar", "check-toggle"),
        {
          label: "AI Proofreading",
          submenu: [item("Off", "proof-off"), item("Suggest Fixes", "proof-suggest"), item("Fix Clear Mistakes as I Write", "proof-fix")],
        },
        item("Revise", "revise"),
        item("Read Aloud", "read-aloud"),
        item("Spelling Language and Dictionary…", "check-settings"),
      ],
    },
    {
      label: "Insert",
      submenu: [
        item("Citation…", "cite", "CmdOrCtrl+Alt+C"),
        item("Works Cited or References", "works-cited"),
        { type: "separator" },
        item("Link…", "link", "CmdOrCtrl+K"),
        item("Picture…", "image"),
        item("Table", "table-insert"),
        { type: "separator" },
        item("Horizontal Line", "hr"),
        item("Page Break", "page-break", "CmdOrCtrl+Enter"),
      ],
    },
    {
      label: "Format",
      submenu: [
        item("Paper Format (MLA, APA, Chicago)…", "paper-format"),
        { type: "separator" },
        item("Bold", "bold", "CmdOrCtrl+B"),
        item("Italic", "italic", "CmdOrCtrl+I"),
        item("Underline", "underline", "CmdOrCtrl+U"),
        item("Strikethrough", "strike", "CmdOrCtrl+Shift+S"),
        item("Superscript", "superscript", "CmdOrCtrl+."),
        item("Subscript", "subscript"),
        { type: "separator" },
        item("Bigger Text", "size-up", "CmdOrCtrl+Shift+."),
        item("Smaller Text", "size-down", "CmdOrCtrl+Shift+,"),
        { type: "separator" },
        {
          label: "Paragraph Style",
          submenu: [
            item("Normal Text", "paragraph", "CmdOrCtrl+Alt+0"),
            item("Title (Heading 1)", "h1", "CmdOrCtrl+Alt+1"),
            item("Heading 2", "h2", "CmdOrCtrl+Alt+2"),
            item("Heading 3", "h3", "CmdOrCtrl+Alt+3"),
            item("Quote", "quote", "CmdOrCtrl+Shift+B"),
          ],
        },
        {
          label: "Align",
          submenu: [
            item("Left", "align-left", "CmdOrCtrl+Shift+L"),
            item("Centre", "align-center", "CmdOrCtrl+Shift+E"),
            item("Right", "align-right", "CmdOrCtrl+Shift+R"),
            item("Justify", "align-justify", "CmdOrCtrl+Shift+J"),
          ],
        },
        {
          label: "Lists",
          submenu: [
            item("Bulleted List", "bullet-list", "CmdOrCtrl+Shift+8"),
            item("Numbered List", "ordered-list", "CmdOrCtrl+Shift+7"),
            item("Checklist", "task-list", "CmdOrCtrl+Shift+9"),
            { type: "separator" },
            item("Indent More", "indent"),
            item("Indent Less", "outdent"),
          ],
        },
        {
          label: "Table",
          submenu: [
            item("Insert Table", "table-insert"),
            { type: "separator" },
            item("Row Above", "table-row-above"),
            item("Row Below", "table-row-below"),
            item("Column Left", "table-col-left"),
            item("Column Right", "table-col-right"),
            { type: "separator" },
            item("Header Row On or Off", "table-header"),
            item("Delete Row", "table-row-delete"),
            item("Delete Column", "table-col-delete"),
            item("Delete Table", "table-delete"),
          ],
        },
        { type: "separator" },
        item("Clear Formatting", "clear-format", "CmdOrCtrl+\\"),
      ],
    },
    {
      label: "View",
      submenu: [
        item("Command Palette…", "palette", "CmdOrCtrl+/"),
        { type: "separator" },
        item("Side Panel", "panel"),
        item("Outline", "outline"),
        item("Chat", "chat"),
        item("Toolbar", "toolbar"),
        item("Focus Mode", "focus", "CmdOrCtrl+Shift+F"),
        { type: "separator" },
        { role: "togglefullscreen" },
        { type: "separator" },
        { role: "reload" },
        { role: "toggleDevTools" },
      ],
    },
    {
      label: "Help",
      submenu: [
        item("Guide and Keyboard Shortcuts", "shortcuts", "F1"),
        ...(isMac ? [] : [{ label: "Check for Updates…", click: () => updates?.checkFromMenu(mainWindow) }]),
        { label: "What's New", click: () => shell.openExternal("https://github.com/ashpfife/paper-editor/releases") },
        { type: "separator" },
        { label: "Inkling on GitHub", click: () => shell.openExternal("https://github.com/ashpfife/paper-editor") },
        { label: "Get an Anthropic API key", click: () => shell.openExternal("https://platform.claude.com/settings/keys") },
        ...(isMac
          ? []
          : [
              { type: "separator" },
              {
                label: "About Inkling",
                click: () =>
                  dialog.showMessageBox(mainWindow, {
                    type: "info",
                    title: "About Inkling",
                    message: `Inkling ${app.getVersion()}`,
                    detail: "You write the paper. It helps you think.\n\nElectron " + process.versions.electron,
                  }),
              },
            ]),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

// ---- the page's desktop calls (electron/preload.cjs) ----

/** @type {null | typeof import("./updater.mjs")} */
let updates = null;

function bridge() {
  const guard = (fn) => (e, ...args) => {
    if (!trusted(e.senderFrame?.url ?? "")) throw new Error("not allowed");
    return fn(e, ...args);
  };
  // Saves the paper as a PDF, using the page's print layout.
  ipcMain.handle(
    "pdf:save",
    guard(async (e, name) => {
      const win = BrowserWindow.fromWebContents(e.sender);
      const safe = String(name || "paper").replace(/[\\/:*?"<>|]+/g, "").slice(0, 80) || "paper";
      const r = await dialog.showSaveDialog(win, {
        title: "Save as PDF",
        defaultPath: path.join(app.getPath("documents"), `${safe}.pdf`),
        filters: [{ name: "PDF", extensions: ["pdf"] }],
      });
      if (r.canceled || !r.filePath) return null;
      const pdf = await e.sender.printToPDF({ printBackground: false, preferCSSPageSize: true });
      writeFileSync(r.filePath, pdf);
      return r.filePath;
    }),
  );
  ipcMain.handle(
    "file:show",
    guard((_e, file) => {
      if (typeof file === "string" && existsSync(file)) shell.showItemInFolder(file);
    }),
  );
  ipcMain.handle(
    "theme:set",
    guard((_e, theme) => {
      nativeTheme.themeSource = theme === "light" || theme === "dark" ? theme : "system";
    }),
  );
}

async function start() {
  bridge();
  try {
    // Bundled by scripts/build-electron.mjs (it carries electron-updater with it).
    updates = await import(pathToUrl(path.join(root, "electron-dist", "updater.mjs")));
    updates.setUpUpdates(trusted);
  } catch (err) {
    console.error("Updates are off:", err);
  }
  buildMenu();
  try {
    await startServer();
  } catch (err) {
    dialog.showErrorBox("Inkling couldn't start", `${err instanceof Error ? err.message : err}`);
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
