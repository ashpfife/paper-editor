// The bridge between the app's page and the desktop app: updates, the menu,
// saving a PDF and the window theme. The page sees it as `window.paperEditorDesktop`
// (typed in src/lib/desktop.ts); in a browser it isn't there.

const { contextBridge, ipcRenderer } = require("electron");

const listen = (channel) => (cb) => {
  const h = (_e, value) => cb(value);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld("paperEditorDesktop", {
  getUpdate: () => ipcRenderer.invoke("update:get"),
  checkForUpdates: () => ipcRenderer.invoke("update:check"),
  downloadUpdate: () => ipcRenderer.invoke("update:download"),
  installUpdate: () => ipcRenderer.invoke("update:install"),
  setAutoCheck: (on) => ipcRenderer.invoke("update:auto", !!on),
  dismissUpdated: () => ipcRenderer.invoke("update:seen"),
  onUpdate: listen("update:state"),
  onMenu: listen("menu:action"),
  savePdf: (name) => ipcRenderer.invoke("pdf:save", String(name)),
  showFile: (file) => ipcRenderer.invoke("file:show", String(file)),
  setTheme: (theme) => ipcRenderer.invoke("theme:set", String(theme)),
});
