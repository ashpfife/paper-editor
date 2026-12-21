// Sources folders: each paper can have a folder on this computer; the client
// lists it every few seconds and reads new or changed files from it.
//
// These routes touch the local disk, so they answer only this app: requests
// must come to 127.0.0.1/localhost (no DNS-rebinding hosts), from a localhost
// page if they carry an Origin, as JSON (so other sites can't send them without
// a CORS preflight this server never approves), and only for top-level files
// of the source types in the folder that was named.

import { execFileSync, spawn } from "node:child_process";
import { mkdir, readdir, readFile, stat } from "node:fs/promises";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import type { Context, Hono, Next } from "hono";

// .heic is listed so the writer is told how to convert it, rather than it
// being silently skipped.
const EXTENSIONS = new Set([
  ".pdf",
  ".docx",
  ".txt",
  ".md",
  ".markdown",
  ".text",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".heic",
]);
const MAX_FILE_BYTES = 100 * 1024 * 1024;

/**
 * The writer's Documents folder. On Windows it is often moved (to OneDrive, or
 * another drive), so ask the registry where Explorer's "Documents" really is.
 */
function documentsFolder(): string {
  const fallback = path.join(homedir(), "Documents");
  if (process.platform !== "win32") return fallback;
  try {
    const out = execFileSync(
      "reg",
      ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders", "/v", "Personal"],
      { encoding: "utf8", timeout: 3000, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] },
    );
    const raw = /Personal\s+REG_(?:EXPAND_)?SZ\s+(.+)/.exec(out)?.[1]?.trim();
    if (!raw) return fallback;
    const p = raw.replace(/%([^%]+)%/g, (m, v: string) => process.env[v] ?? m);
    return path.isAbsolute(p) && !p.includes("%") ? p : fallback;
  } catch {
    return fallback;
  }
}

/** Where new papers' folders go unless the writer picks another place. */
/** Where new papers' sources folders go. A folder from before the rename (Paper Editor) is kept. */
export const SOURCES_ROOT =
  process.env.SOURCES_ROOT ||
  (existsSync(path.join(documentsFolder(), "Paper Editor Sources"))
    ? path.join(documentsFolder(), "Paper Editor Sources")
    : path.join(documentsFolder(), "Inkling Sources"));

export type FolderFile = { name: string; size: number; mtimeMs: number };

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

export async function localOnly(c: Context, next: Next) {
  const host = c.req.header("host") ?? "";
  const origin = c.req.header("origin");
  const json = (c.req.header("content-type") ?? "").startsWith("application/json");
  const originOk = !origin || /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
  if (!LOCAL.test(host) || !originOk || !json) return c.json({ error: "forbidden" }, 403);
  await next();
}

/** An absolute folder path, or an error message. */
function folderOf(raw: unknown): string | { error: string } {
  if (typeof raw !== "string" || !raw.trim()) return { error: "No folder given." };
  const p = raw.trim().replace(/^"(.*)"$/, "$1");
  if (!path.isAbsolute(p)) return { error: "Give the full folder path, starting with a drive like C:\\." };
  return path.normalize(p);
}

const usable = (name: string) =>
  EXTENSIONS.has(path.extname(name).toLowerCase()) && !name.startsWith("~$") && !name.startsWith(".");

export function folderRoutes(app: Hono) {
  app.use("/api/folder/*", localOnly);

  app.post("/api/folder/default", (c) => c.json({ root: SOURCES_ROOT }));

  // Lists the source files in a folder. A missing folder is an error, not an
  // empty folder (so a renamed folder never empties the sources list), unless
  // the caller asks for it to be made.
  app.post("/api/folder/list", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const dir = folderOf(body?.path);
    if (typeof dir !== "string") return c.json(dir, 400);
    try {
      if (body?.create === true) await mkdir(dir, { recursive: true });
      const files: FolderFile[] = [];
      for (const e of await readdir(dir, { withFileTypes: true })) {
        if (!e.isFile() || !usable(e.name)) continue;
        const s = await stat(path.join(dir, e.name));
        files.push({ name: e.name, size: s.size, mtimeMs: Math.round(s.mtimeMs) });
      }
      return c.json({ path: dir, files });
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      const msg =
        code === "ENOENT"
          ? "The folder isn't there. Was it moved or renamed? Put it back, or give the new path in setup (|e)."
          : code === "EACCES" || code === "EPERM"
            ? "No permission to use that folder."
            : code === "ENOTDIR"
              ? "That path is a file, not a folder."
              : "That folder can't be opened.";
      return c.json({ error: msg }, 400);
    }
  });

  // One file's bytes. Only a plain name inside the folder: no paths.
  app.post("/api/folder/file", async (c) => {
    const body = await c.req.json().catch(() => ({}));
    const dir = folderOf(body?.path);
    const name = body?.name;
    if (typeof dir !== "string") return c.json(dir, 400);
    if (typeof name !== "string" || name !== path.basename(name) || !usable(name)) return c.json({ error: "bad name" }, 400);
    try {
      const full = path.join(dir, name);
      if ((await stat(full)).size > MAX_FILE_BYTES) return c.json({ error: "File is over 100 MB." }, 400);
      const bytes = await readFile(full);
      return c.body(new Uint8Array(bytes), 200, { "content-type": "application/octet-stream" });
    } catch {
      return c.json({ error: "missing" }, 404);
    }
  });

  // Shows the folder in File Explorer (or Finder / the file manager).
  app.post("/api/folder/open", async (c) => {
    const dir = folderOf((await c.req.json().catch(() => ({})))?.path);
    if (typeof dir !== "string") return c.json(dir, 400);
    try {
      await mkdir(dir, { recursive: true });
      const cmd = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
      spawn(cmd, [dir], { detached: true, stdio: "ignore" }).unref();
      return c.json({ ok: true });
    } catch {
      return c.json({ error: "That folder can't be opened." }, 400);
    }
  });
}
