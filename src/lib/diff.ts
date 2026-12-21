// What changed between two versions of a paper, word by word.

export type DiffPart = { kind: "same" | "added" | "removed"; text: string };

const tokens = (s: string) => s.match(/\n+|[^\S\n]+|[\p{L}\p{N}'’-]+|[^\s\p{L}\p{N}]/gu) ?? [];

/** Myers' diff over words. Past `limit` changes it gives up on the detail: all out, all in. */
export function diffWords(before: string, after: string, limit = 4000): DiffPart[] {
  const a = tokens(before);
  const b = tokens(after);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) endA--, endB--;

  const out: DiffPart[] = [];
  const add = (kind: DiffPart["kind"], text: string) => {
    if (!text) return;
    const last = out.at(-1);
    if (last?.kind === kind) last.text += text;
    else out.push({ kind, text });
  };
  add("same", a.slice(0, start).join(""));
  for (const [kind, t] of middle(a.slice(start, endA), b.slice(start, endB), limit)) add(kind, t);
  add("same", a.slice(endA).join(""));
  return tidy(out);
}

const wordsOf = (s: string) => s.match(/[\p{L}\p{N}]+/gu)?.length ?? 0;

/**
 * Two rewritten sentences share the odd space, "a" or "the". Showing those as
 * kept makes confetti, so they join the change around them: all that went,
 * then all that came.
 */
function tidy(parts: DiffPart[]): DiffPart[] {
  const gap = (p: DiffPart) => p.kind === "same" && !p.text.trim() && !p.text.includes("\n");
  const changed = (i: number, step: 1 | -1) => {
    let n = 0;
    for (let j = i + step; parts[j] && (parts[j].kind !== "same" || gap(parts[j])); j += step) n += wordsOf(parts[j].text);
    return n;
  };
  const stray = (p: DiffPart, i: number) => {
    if (p.kind !== "same" || i === 0 || i === parts.length - 1 || p.text.includes("\n")) return false;
    const w = wordsOf(p.text);
    return w === 0 ? !p.text.trim() : w <= 2 && changed(i, -1) > 0 && changed(i, 1) > 0 && changed(i, -1) + changed(i, 1) >= w * 6;
  };
  const strays = parts.map(stray);
  const out: DiffPart[] = [];
  let gone = "";
  let came = "";
  const flush = () => {
    if (gone) out.push({ kind: "removed", text: gone });
    if (came) out.push({ kind: "added", text: came });
    gone = came = "";
  };
  parts.forEach((p, i) => {
    if (p.kind === "same" && !strays[i]) {
      flush();
      out.push(p);
      return;
    }
    if (p.kind !== "added") gone += p.text;
    if (p.kind !== "removed") came += p.text;
  });
  flush();
  return out;
}

function middle(a: string[], b: string[], limit: number): [DiffPart["kind"], string][] {
  const n = a.length;
  const m = b.length;
  const all = (): [DiffPart["kind"], string][] => [["removed", a.join("")], ["added", b.join("")]];
  if (!n || !m) return all();
  const max = Math.min(n + m, limit);
  const off = max + 1;
  let v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && a[x] === b[y]) x++, y++;
      v[off + k] = x;
      if (x < n || y < m) continue;
      // Walk back from the end.
      const out: [DiffPart["kind"], string][] = [];
      let cx = n;
      let cy = m;
      for (let e = d; e >= 0; e--) {
        const pv = trace[e];
        const ck = cx - cy;
        const pk = ck === -e || (ck !== e && pv[off + ck - 1] < pv[off + ck + 1]) ? ck + 1 : ck - 1;
        const px = e ? pv[off + pk] : 0;
        const py = e ? px - pk : 0;
        while (cx > px && cy > py) out.push(["same", a[--cx]]), cy--;
        if (!e) break;
        if (cx > px) out.push(["removed", a[--cx]]);
        else if (cy > py) out.push(["added", b[--cy]]);
      }
      return out.reverse();
    }
  }
  return all();
}

export const changedWords = (parts: DiffPart[]) => {
  const count = (kind: DiffPart["kind"]) => parts.filter((p) => p.kind === kind).reduce((n, p) => n + (p.text.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu)?.length ?? 0), 0);
  return { added: count("added"), removed: count("removed") };
};
