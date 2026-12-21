// The desktop app's extras (electron/preload.cjs): updates, the menu, PDFs.
// In the browser version `desktop` is null and these features step aside.

import { useEffect, useState } from "react";

export type UpdateState = {
  /** The version running now. */
  current: string;
  status: "idle" | "checking" | "none" | "available" | "downloading" | "ready" | "error";
  latest?: { version: string; notes: string; url: string; date?: string };
  /** Download progress, 0–100. */
  percent?: number;
  error?: string;
  checkedAt?: number;
  /** false: this copy can't replace itself (a development run), so "Update" opens the download page. */
  canInstall: boolean;
  /** Look for updates by itself (at start and every few hours). */
  autoCheck: boolean;
  /** Set once, on the first start after an update. */
  justUpdatedFrom?: string;
};

export type MenuAction =
  | "new"
  | "home"
  | "export-docx"
  | "export-pdf"
  | "export-md"
  | "export-txt"
  | "copy-rich"
  | "backup"
  | "find"
  | "replace"
  | "palette"
  | "panel"
  | "chat"
  | "toolbar"
  | "focus"
  | "settings"
  | "shortcuts"
  | "updates";

export type DesktopBridge = {
  getUpdate(): Promise<UpdateState>;
  checkForUpdates(): Promise<UpdateState>;
  downloadUpdate(): Promise<UpdateState>;
  installUpdate(): Promise<boolean>;
  setAutoCheck(on: boolean): Promise<UpdateState>;
  dismissUpdated(): Promise<UpdateState>;
  onUpdate(cb: (s: UpdateState) => void): () => void;
  onMenu(cb: (a: MenuAction) => void): () => void;
  /** Asks where to save, then saves the page's print layout as a PDF. Resolves to the file, or null if cancelled. */
  savePdf(name: string): Promise<string | null>;
  showFile(file: string): Promise<void>;
  setTheme(theme: string): Promise<void>;
};

export const desktop: DesktopBridge | null =
  (globalThis as unknown as { paperEditorDesktop?: DesktopBridge }).paperEditorDesktop ?? null;

/** Running in the desktop app (Electron), not a browser tab. */
export const IS_DESKTOP = /\bElectron\//.test(navigator.userAgent);

/** This build's version (from package.json, set by Vite). */
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? "dev";

export const RELEASES_URL = "https://github.com/ashpfife/paper-editor/releases";

/** The desktop app's update state, kept current. null in the browser. */
export function useUpdate(): UpdateState | null {
  const [s, setS] = useState<UpdateState | null>(null);
  useEffect(() => {
    if (!desktop) return;
    let live = true;
    void desktop.getUpdate().then((v) => live && setS(v));
    const off = desktop.onUpdate((v) => setS(v));
    return () => {
      live = false;
      off();
    };
  }, []);
  return s;
}

/** Compares versions like "0.2.10" and "v0.3.0-beta.1" (same rules as electron/updater.mjs). */
export function compareVersions(a: string, b: string): number {
  const parse = (v: string) => {
    const [core, pre = ""] = String(v).trim().replace(/^v/i, "").split("-", 2);
    return { nums: core.split(".").map((n) => Number.parseInt(n, 10) || 0), pre };
  };
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < Math.max(x.nums.length, y.nums.length); i++) {
    const d = (x.nums[i] ?? 0) - (y.nums[i] ?? 0);
    if (d) return d;
  }
  if (x.pre && !y.pre) return -1;
  if (!x.pre && y.pre) return 1;
  return x.pre < y.pre ? -1 : x.pre > y.pre ? 1 : 0;
}

/**
 * The browser version can't update itself (it runs from a downloaded folder),
 * but it can say a newer one is out. Resolves to the newer release, or null.
 */
export async function latestRelease(): Promise<{ version: string; url: string } | null> {
  try {
    const r = await fetch("https://api.github.com/repos/ashpfife/paper-editor/releases/latest", {
      headers: { accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!r.ok) return null;
    const rel = (await r.json()) as { tag_name?: string; html_url?: string };
    const version = String(rel.tag_name ?? "").replace(/^v/i, "");
    if (!version || APP_VERSION === "dev" || compareVersions(version, APP_VERSION) <= 0) return null;
    return { version, url: rel.html_url || `${RELEASES_URL}/latest` };
  } catch {
    return null;
  }
}
