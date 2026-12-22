// Papers on the website. Each paper, source, chat list, named version and
// scanned file is one record, kept as the app wrote it and never looked into.
// A device sends a record with the number it last saw for it; if another device
// has changed it since, it's refused, and the device sorts it out (src/lib/sync.ts).

import type { Hono } from "hono";
import { RECORD_KINDS, type Changes, type RecordKind, type RemoteRecord } from "../shared/account";
import { bodyOf, signedIn, type C, type Site } from "./accounts";

type Row = { kind: RecordKind; id: string; doc_id: string; seq: number; gone: number; size: number; body: string | null; file: string | null };
type Target = { kind: RecordKind; id: string; doc: string };

/** Bigger than this goes to R2. */
const INLINE = 64_000;
const MOST = 60_000_000;
const PAGE_ROWS = 200;
const PAGE_BYTES = 400_000;
const ID = /^[\w-]{1,80}$/;

function target(q: { kind?: unknown; id?: unknown; doc?: unknown }): Target | null {
  const { kind, id, doc } = q;
  if (!RECORD_KINDS.includes(kind as RecordKind) || typeof id !== "string" || typeof doc !== "string" || !ID.test(id) || !ID.test(doc)) return null;
  return { kind: kind as RecordKind, id, doc };
}

const find = (c: C, t: Pick<Target, "kind" | "id">) =>
  c.env.DB.prepare("SELECT * FROM records WHERE user_id = ? AND kind = ? AND id = ?").bind(c.var.user.id, t.kind, t.id).first<Row>();

/** Writes a record if it's still the one the device saw. Resolves to its new number, or null. */
async function write(c: C, t: Target, base: number, oldSize: number, next: { gone: boolean; size: number; body: string | null; file: string | null }) {
  const user = c.var.user.id;
  const db = c.env.DB;
  const r = await db.batch<{ seq: number }>([
    db.prepare("UPDATE users SET seq = seq + 1 WHERE id = ?").bind(user),
    db
      .prepare(
        `INSERT INTO records (user_id, kind, id, doc_id, seq, gone, size, body, file)
         SELECT ?1, ?2, ?3, ?4, seq, ?5, ?6, ?7, ?8 FROM users WHERE id = ?1
         ON CONFLICT (user_id, kind, id) DO UPDATE
         SET doc_id = excluded.doc_id, seq = excluded.seq, gone = excluded.gone, size = excluded.size, body = excluded.body, file = excluded.file
         WHERE records.seq = ?9
         RETURNING seq`,
      )
      .bind(user, t.kind, t.id, t.doc, next.gone ? 1 : 0, next.size, next.body, next.file, base),
    // Only if the write above took: then the record has the newest number.
    db
      .prepare(
        `UPDATE users SET bytes = MAX(0, bytes + ?1)
         WHERE id = ?2 AND EXISTS (SELECT 1 FROM records r WHERE r.user_id = ?2 AND r.kind = ?3 AND r.id = ?4 AND r.seq = users.seq)`,
      )
      .bind(next.size - oldSize, user, t.kind, t.id),
  ]);
  return r[1].results[0]?.seq ?? null;
}

export function syncRoutes(app: Hono<Site>) {
  app.use("/api/sync/*", signedIn);

  /** What has changed since `after`, oldest first. Big ones come without their body. */
  app.post("/api/sync/changes", async (c) => {
    const after = Number((await bodyOf(c)).after) || 0;
    const user = c.var.user.id;
    // How far a page reaches first, so no more is read than is sent.
    const ahead = await c.env.DB.prepare("SELECT seq, CASE WHEN body IS NULL THEN 0 ELSE size END AS size FROM records WHERE user_id = ? AND seq > ? ORDER BY seq LIMIT ?")
      .bind(user, after, PAGE_ROWS + 1)
      .all<{ seq: number; size: number }>();
    let last = after;
    let n = 0;
    for (let bytes = 0; n < ahead.results.length && n < PAGE_ROWS; n++) {
      bytes += ahead.results[n].size;
      if (n && bytes > PAGE_BYTES) break;
      last = ahead.results[n].seq;
    }
    const { results } = n
      ? await c.env.DB.prepare("SELECT kind, id, doc_id, seq, gone, body FROM records WHERE user_id = ? AND seq > ? AND seq <= ? ORDER BY seq").bind(user, after, last).all<Row>()
      : { results: [] };
    const records = results.map(
      (r): RemoteRecord => ({ kind: r.kind, id: r.id, doc: r.doc_id, seq: r.seq, ...(r.gone ? { gone: true } : {}), ...(r.body === null ? {} : { body: r.body }) }),
    );
    return c.json<Changes>({ records, upTo: last, more: n < ahead.results.length, bytes: c.var.user.bytes });
  });

  /** One record's body, with its number in a header. */
  app.post("/api/sync/get", async (c) => {
    const t = target({ ...(await bodyOf(c)), doc: "any" });
    const r = t && (await find(c, t));
    if (!r) return c.json({ error: "not found" }, 404);
    const headers = { "x-seq": String(r.seq), "x-doc": r.doc_id };
    if (r.gone) return c.body(null, 204, headers);
    if (r.body !== null) return c.body(r.body, 200, { ...headers, "content-type": "application/json" });
    const file = r.file && (await c.env.FILES.get(r.file));
    // Replaced a moment ago: ask again and the new one is there.
    if (!file) return c.json({ error: "try again" }, 503);
    return c.body(file.body, 200, { ...headers, "content-type": "application/json" });
  });

  app.post("/api/sync/put", async (c) => {
    const t = target(c.req.query());
    const base = Number(c.req.query("base"));
    const size = Number(c.req.header("content-length"));
    if (!t || !Number.isInteger(base) || base < 0 || !(size > 0) || !c.req.raw.body) return c.json({ error: "bad request" }, 400);
    if (size > MOST) return c.json({ error: "too big", full: true }, 413);
    const u = c.var.user;
    const old = await find(c, t);
    if ((old?.seq ?? 0) !== base) return c.json({ changed: true }, 409);
    const more = size - (old?.size ?? 0);
    if (more > 0 && u.bytes + more > Number(c.env.ROOM_EACH_MB) * 1_000_000) return c.json({ error: "full", full: true }, 413);
    let file: string | null = null;
    if (size > INLINE) {
      const all = (await c.env.DB.prepare("SELECT SUM(bytes) AS n FROM users").first<number>("n")) ?? 0;
      if (all + more > Number(c.env.ROOM_ALL_MB) * 1_000_000) return c.json({ error: "full", full: true }, 413);
      file = `${u.id}/${t.kind}/${crypto.randomUUID()}`;
      await c.env.FILES.put(file, c.req.raw.body);
    }
    const seq = await write(c, t, base, old?.size ?? 0, { gone: false, size, body: file ? null : await c.req.text(), file });
    const unused = seq === null ? file : old?.file;
    if (unused) c.executionCtx.waitUntil(c.env.FILES.delete(unused));
    return seq === null ? c.json({ changed: true }, 409) : c.json({ seq });
  });

  /** Leaves a note that it's gone, so other devices take it out too. */
  app.post("/api/sync/remove", async (c) => {
    const b = await bodyOf(c);
    const t = target(b);
    if (!t) return c.json({ error: "bad request" }, 400);
    const old = await find(c, t);
    if (!old || old.gone) return c.json({ seq: old?.seq ?? 0 });
    const seq = old.seq === b.base ? await write(c, t, old.seq, old.size, { gone: true, size: 0, body: null, file: null }) : null;
    if (seq !== null && old.file) c.executionCtx.waitUntil(c.env.FILES.delete(old.file));
    return seq === null ? c.json({ changed: true }, 409) : c.json({ seq });
  });
}
