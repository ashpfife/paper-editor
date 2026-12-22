// The current document's sources, and a background queue that reads them one
// at a time. Each is read in full once, into a pool of quotable passages; when
// the thesis or points change, its best points are picked from the pool again
// (a small request), so they always match what the writer is arguing now.

import { useCallback, useEffect, useRef, useState } from "react";
import type { Doc, Source } from "../types";
import type { SourceDigest } from "../../shared/api";
import type { CiteDetails } from "../../shared/cite";
import { withEdits, type DigestEdits } from "../../shared/sources";
import * as api from "./api";
import * as store from "./storage";
import { onArrived } from "./sync";
import { extractText, fromPaste, ExtractError, type Extracted } from "./extract";

/** What a digest was ranked against. A change means "read it again". */
export function digestKeyOf(setup: Doc["setup"]): string {
  return JSON.stringify([setup.thesis.trim(), setup.points.map((p) => p.trim())]);
}

export type SourcesApi = {
  list: Source[];
  /** Files being opened right now. */
  opening: number;
  /** Why the sources folder can't be used, if it can't. */
  folderError: string | null;
  getList(): Source[];
  syncFolder(): Promise<void>;
  addFiles(files: File[]): Promise<string[]>;
  addText(name: string, text: string): Promise<string | null>;
  remove(id: string): Promise<void>;
  retry(id: string): void;
  /** Changes to what was read; a new `focus` picks the points again. */
  edit(id: string, edits: DigestEdits | undefined, digest?: SourceDigest): Promise<void>;
  /** Corrected details, for citations. */
  setDetails(id: string, d: CiteDetails): Promise<void>;
  /** A source with details only: nothing to read. Resolves to its id. */
  addManual(d: CiteDetails): Promise<string | null>;
};

/** What can be said of a source whose full text isn't here. */
export function partText(s: Source): string {
  const list = s.pool?.passages ?? s.digest?.points ?? [];
  return ["Its full text isn't here, only what was taken from it when it was read:", ...list.map((p) => `- ${p.text} "${p.quote}"${p.page ? ` (p. ${p.page})` : ""}`)].join("\n");
}

/**
 * `paused` holds the queue (used while the setup screen is open, so sources
 * added there are read once, against the thesis the writer is about to save).
 */
export function useSources(doc: Doc | null, paused: boolean): SourcesApi {
  const [list, setList] = useState<Source[]>([]);
  const [opening, setOpening] = useState(0);
  const listRef = useRef<Source[]>([]);
  const docRef = useRef<Doc | null>(doc);
  docRef.current = doc;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const queue = useRef<string[]>([]);
  const running = useRef<{ id: string; ctrl: AbortController } | null>(null);

  const setBoth = useCallback((fn: (all: Source[]) => Source[]) => {
    listRef.current = fn(listRef.current);
    setList(listRef.current);
  }, []);

  /** Saves a source and shows it, if it belongs to the open document. */
  const update = useCallback(
    async (s: Source) => {
      await store.putSource(s);
      if (s.docId !== docRef.current?.id) return;
      setBoth((all) => (all.some((x) => x.id === s.id) ? all.map((x) => (x.id === s.id ? s : x)) : [...all, s]));
    },
    [setBoth],
  );

  const pump = useCallback(async () => {
    if (running.current || pausedRef.current) return;
    const id = queue.current.shift();
    if (!id) return;
    // Claimed before anything waits, so the same source can't be queued and read twice.
    const ctrl = new AbortController();
    running.current = { id, ctrl };
    const src = await store.getSource(id);
    const owner = !src ? undefined : src.docId === docRef.current?.id ? docRef.current : await store.getDoc(src.docId);
    // Without its full text there's nothing to read again, only to pick from.
    if (!src || !owner || ctrl.signal.aborted || (src.partial && !src.pool)) {
      running.current = null;
      return void pump();
    }
    const key = digestKeyOf(owner.setup);
    await update({ ...src, status: "reading", error: undefined });
    // Stage one, once per source: the whole text, without the thesis.
    let pool = src.pool;
    let r: api.ApiResult<SourceDigest> | null = null;
    if (!pool) {
      const p = await api.sourcePool(
        { name: src.name, text: src.text, media: src.media, assignment: owner.setup.assignment },
        ctrl.signal,
      );
      if (p.ok) {
        pool = p.data;
        const cur = await store.getSource(id);
        // Kept even if stage two fails, so the retry is the cheap half.
        if (cur && !ctrl.signal.aborted) await update({ ...cur, pool });
      } else r = p;
    }
    // Stage two, on every thesis change: pick from the pool.
    if (pool && !ctrl.signal.aborted) {
      r = await api.sourceRank(
        { pool, setup: { assignment: owner.setup.assignment, thesis: owner.setup.thesis, points: owner.setup.points }, ...(src.edits?.focus ? { focus: src.edits.focus } : {}) },
        ctrl.signal,
      );
    }
    r ??= { ok: false, reason: "aborted" };
    running.current = null;
    const latest = await store.getSource(id);
    if (latest && !ctrl.signal.aborted) {
      if (r.ok) {
        await update({ ...latest, status: "ready", error: undefined, digest: withEdits(r.data, latest.edits), digestKey: key });
      } else {
        const error =
          r.reason === "timeout"
            ? "Reading took too long."
            : r.reason === "pdf"
              ? "Your AI provider can't open scanned PDFs. Add photos of its pages, or pick another provider in Settings."
            : "Couldn't read it" + (latest.digest ? " against your new thesis; showing the earlier reading." : ".");
        // A failed re-read keeps the earlier reading rather than losing it.
        await update({ ...latest, status: latest.digest ? "ready" : "failed", error });
      }
    }
    void pump();
  }, [update]);

  const enqueue = useCallback(
    (ids: string[]) => {
      for (const id of ids) {
        const busy = running.current?.id === id && !running.current.ctrl.signal.aborted;
        if (!queue.current.includes(id) && !busy) queue.current.push(id);
      }
      void pump();
    },
    [pump],
  );

  // Load the open document's sources; finish any reading a reload interrupted.
  const docId = doc?.id;
  /** The doc whose saved sources are loaded; the folder isn't checked before. */
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const loadedRef = useRef<string | null>(null);
  useEffect(() => {
    setBoth(() => []);
    loadedRef.current = null;
    setLoadedFor(null);
    if (!docId) return;
    let cancelled = false;
    void store.listSources(docId).then((all) => {
      if (cancelled) return;
      setBoth(() => all);
      loadedRef.current = docId;
      setLoadedFor(docId);
      const k = docRef.current ? digestKeyOf(docRef.current.setup) : "";
      const stale = (s: Source) =>
        s.kind !== "manual" && (s.status === "queued" || s.status === "reading" || (s.status === "ready" && s.digestKey !== k));
      enqueue(all.filter(stale).map((s) => s.id));
    });
    return () => {
      cancelled = true;
    };
  }, [docId, enqueue, setBoth]);

  // Another device added, read or removed some.
  useEffect(
    () =>
      onArrived(({ parts }) => {
        const id = docRef.current?.id;
        if (!id || id !== loadedRef.current || !parts.includes(id)) return;
        void store.listSources(id).then((all) => {
          if (docRef.current?.id !== id) return;
          setBoth(() => all);
          enqueue(all.filter((s) => s.status === "queued" && s.kind !== "manual").map((s) => s.id));
        });
      }),
    [enqueue, setBoth],
  );

  // Thesis or points changed: read the ready sources again against them.
  const key = doc ? digestKeyOf(doc.setup) : "";
  useEffect(() => {
    if (!key) return;
    enqueue(listRef.current.filter((s) => s.kind !== "manual" && s.status === "ready" && s.digestKey !== key).map((s) => s.id));
  }, [key, enqueue]);

  useEffect(() => {
    if (!paused) void pump();
  }, [paused, pump]);

  const add = useCallback(
    async (name: string, ex: Extracted, folder?: Source["folder"]) => {
      const d = docRef.current;
      if (!d) return;
      const s: Source = {
        id: crypto.randomUUID(),
        docId: d.id,
        name,
        kind: ex.kind,
        text: ex.text,
        media: ex.media,
        truncated: ex.truncated,
        addedAt: Date.now(),
        status: "queued",
        folder,
      };
      await update(s);
      enqueue([s.id]);
    },
    [enqueue, update],
  );

  const addFiles = useCallback(
    async (files: File[]) => {
      const errors: string[] = [];
      setOpening((n) => n + files.length);
      for (const f of files) {
        try {
          if (listRef.current.some((s) => s.name === f.name)) {
            errors.push(`${f.name}: already added.`);
            continue;
          }
          await add(f.name, await extractText(f));
        } catch (e) {
          errors.push(`${f.name}: ${e instanceof ExtractError ? e.message : "couldn't be opened."}`);
        } finally {
          setOpening((n) => n - 1);
        }
      }
      return errors;
    },
    [add],
  );

  const addText = useCallback(
    async (name: string, text: string) => {
      const ex = fromPaste(text);
      if (ex.text.length < 40) return "Paste at least a paragraph.";
      await add(name.trim() || "Pasted source", ex);
      return null;
    },
    [add],
  );

  const remove = useCallback(
    async (id: string) => {
      queue.current = queue.current.filter((x) => x !== id);
      if (running.current?.id === id) running.current.ctrl.abort();
      await store.deleteSource(id);
      setBoth((all) => all.filter((s) => s.id !== id));
    },
    [setBoth],
  );

  // ---- the paper's sources folder: mirror it every few seconds ----
  const [folderError, setFolderError] = useState<string | null>(null);
  const syncing = useRef(false);

  /**
   * New files are added, changed files (size or time) are opened and read
   * again, and files taken out of the folder are removed from the sources.
   * Sources added by picker or paste are left alone.
   */
  const sync = useCallback(async () => {
    const d = docRef.current;
    const dir = d?.sourceFolder;
    if (!d || !dir || syncing.current || loadedRef.current !== d.id) return;
    syncing.current = true;
    try {
      // A new folder is made on first use. Once it has given us sources, a
      // missing folder is reported instead (it was moved or renamed), so the
      // sources and their readings are kept rather than mirrored away.
      const mirrored = listRef.current.filter((s) => s.folder);
      const r = await api.listFolder(dir, mirrored.length === 0);
      if (docRef.current?.id !== d.id || docRef.current.sourceFolder !== dir) return;
      if ("error" in r) return setFolderError(r.error);
      setFolderError(null);
      const inFolder = new Map(r.files.map((f) => [f.name, f]));
      for (const s of mirrored) if (!inFolder.has(s.folder!.name)) await remove(s.id);
      for (const f of r.files) {
        const existing = mirrored.find((s) => s.folder!.name === f.name);
        if (existing && existing.folder!.mtimeMs === f.mtimeMs && existing.folder!.size === f.size) continue;
        // Already added by hand under the same name: don't list it twice.
        if (!existing && listRef.current.some((s) => !s.folder && s.name === f.name)) continue;
        const file = await api.folderFile(dir, f);
        if (!file || docRef.current?.id !== d.id) continue;
        setOpening((n) => n + 1);
        try {
          const ex = await extractText(file);
          if (existing) {
            // Being read right now from the old text: stop that reading.
            if (running.current?.id === existing.id) running.current.ctrl.abort();
            const changed: Source = {
              ...existing,
              ...ex,
              media: ex.media,
              folder: f,
              status: "queued",
              error: undefined,
              pool: undefined,
              digest: undefined,
              digestKey: undefined,
            };
            await update(changed);
            enqueue([changed.id]);
          } else {
            await add(f.name, ex, f);
          }
        } catch (e) {
          // Kept in the list as "failed" so the writer sees why; tried again
          // when the file changes.
          const error = e instanceof ExtractError ? e.message : "The file couldn't be opened.";
          const base: Source = existing ?? {
            id: crypto.randomUUID(),
            docId: d.id,
            name: f.name,
            kind: "text",
            text: "",
            truncated: false,
            addedAt: Date.now(),
            status: "failed",
          };
          await update({
            ...base,
            text: "",
            media: undefined,
            folder: f,
            status: "failed",
            error,
            pool: undefined,
            digest: undefined,
            digestKey: undefined,
          });
        } finally {
          setOpening((n) => n - 1);
        }
      }
    } finally {
      syncing.current = false;
    }
  }, [add, enqueue, remove, update]);

  const folder = doc?.sourceFolder;
  useEffect(() => {
    setFolderError(null);
    if (!folder || loadedFor !== docId) return;
    void sync();
    const tick = () => document.visibilityState === "visible" && void sync();
    const timer = setInterval(tick, FOLDER_POLL_MS);
    window.addEventListener("focus", tick);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", tick);
    };
  }, [docId, folder, loadedFor, sync]);

  const retry = useCallback(
    (id: string) => {
      const s = listRef.current.find((x) => x.id === id);
      if (!s || s.status === "reading" || s.status === "queued" || (s.partial && !s.pool)) return;
      if (s.folder && !s.text && !s.media) {
        // Never opened: forget its file stamp so the next sync opens it again.
        void update({ ...s, folder: { ...s.folder, mtimeMs: 0 } }).then(() => sync());
        return;
      }
      void update({ ...s, status: "queued", error: undefined }).then(() => enqueue([id]));
    },
    [enqueue, sync, update],
  );

  const edit = useCallback(
    async (id: string, edits: DigestEdits | undefined, digest?: SourceDigest) => {
      const s = await store.getSource(id);
      if (!s) return;
      const again = (edits?.focus ?? "") !== (s.edits?.focus ?? "") && !!s.pool;
      const base = digest ?? s.digest;
      await update({ ...s, edits, digest: base && (digest ? base : withEdits(base, edits)), ...(again ? { status: "queued" as const } : {}) });
      if (again) enqueue([id]);
    },
    [enqueue, update],
  );

  const setDetails = useCallback(
    async (id: string, details: CiteDetails) => {
      // From storage: a reading may have saved it since.
      const s = await store.getSource(id);
      if (s) await update({ ...s, details });
    },
    [update],
  );
  const addManual = useCallback(
    async (details: CiteDetails) => {
      const d = docRef.current;
      if (!d) return null;
      const id = crypto.randomUUID();
      await update({ id, docId: d.id, name: details.title, kind: "manual", text: "", truncated: false, addedAt: Date.now(), status: "ready", details });
      return id;
    },
    [update],
  );

  const getList = useCallback(() => listRef.current, []);

  return { list, opening, folderError, getList, addFiles, addText, remove, retry, edit, setDetails, addManual, syncFolder: sync };
}

/** How often the sources folder is checked. */
const FOLDER_POLL_MS = 3000;
