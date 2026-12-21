// Opens a Word, Markdown or text file as a paper to write in. The file itself
// is only read, never changed. Word keeps its headings, bold, lists, tables,
// links and pictures (via mammoth, loaded when first needed).

export const PAPER_ACCEPT =
  ".docx,.md,.markdown,.txt,.text,text/plain,text/markdown,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export class OpenError extends Error {}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export const canOpen = (name: string) => /\.(?:docx|md|markdown|txt|text)$/i.test(name);

/** The file as HTML the editor reads. */
export async function paperHtml(file: File): Promise<string> {
  const ext = /\.([a-z0-9]+)$/i.exec(file.name)?.[1].toLowerCase() ?? "";
  if (ext === "doc") throw new OpenError("Old .doc files can't be opened. Save it as .docx first.");
  if (ext === "pdf") throw new OpenError("A PDF can't be edited. Open the Word file it came from, or add the PDF as a source.");
  if (!canOpen(file.name)) throw new OpenError("Only Word (.docx), Markdown and text files can be opened as papers.");
  let html: string;
  if (ext === "docx") {
    try {
      const mammoth = (await import("mammoth")).default;
      html = (
        await mammoth.convertToHtml(
          { arrayBuffer: await file.arrayBuffer() },
          { styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh", "u => u", "strike => s"] },
        )
      ).value;
    } catch {
      throw new OpenError(`“${file.name}” couldn't be opened. It may be damaged or have a password.`);
    }
  } else {
    const text = (await file.text()).replace(/^\ufeff/, "").replace(/\r\n?/g, "\n");
    html = ext === "md" || ext === "markdown" ? markdownHtml(text) : textHtml(text);
  }
  if (!html.replace(/<(?!img)[^>]*>/g, "").trim()) throw new OpenError(`“${file.name}” has nothing in it.`);
  return html.replace(/<(\/?)h[4-6]\b/g, "<$1h3");
}

/** Plain text: a blank line starts a new paragraph; so does each line when there are no blank ones. */
export function textHtml(text: string): string {
  const t = text.trim();
  const paras = /\n[ \t]*\n/.test(t) ? t.split(/\n(?:[ \t]*\n)+/) : t.split("\n");
  return paras.map((p) => `<p>${esc(p.trim()).replace(/\n/g, "<br>")}</p>`).join("");
}

function inlineHtml(s: string): string {
  // Set code and escaped characters aside, so nothing in them is formatting.
  const kept: string[] = [];
  const keep = (html: string) => `\u0000${kept.push(html) - 1}\u0000`;
  let t = s.replace(/\\([\\`*_{}[\]()#+.!~>|-])/g, (_, c: string) => keep(esc(c))).replace(/`([^`]+)`/g, (_, c: string) => keep(esc(c)));
  t = esc(t)
    .replace(/!\[([^\]]*)\]\((data:image\/[^)\s]+)\)/g, '<img alt="$1" src="$2">')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+|mailto:[^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/(\*\*|__)(?=\S)(.+?)(?<=\S)\1/g, "<strong>$2</strong>")
    .replace(/\*(?=\S)(.+?)(?<=\S)\*/g, "<em>$1</em>")
    .replace(/(?<![\p{L}\p{N}_])_(?=\S)(.+?)(?<=\S)_(?![\p{L}\p{N}_])/gu, "<em>$1</em>")
    .replace(/~~(?=\S)(.+?)(?<=\S)~~/g, "<s>$1</s>")
    .replace(/(?: {2,}|\\)\n/g, "<br>")
    .replace(/\n/g, " ");
  return t.replace(/\u0000(\d+)\u0000/g, (_, i: string) => kept[Number(i)]);
}

const ITEM = /^(\s*)(?:([-*+])|(\d+)[.)])\s+(.*)$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;

/** The Markdown students' papers use: headings, emphasis, links, lists, quotes, tables, rules. */
export function markdownHtml(text: string): string {
  const lines = text.split("\n");
  const out: string[] = [];
  let i = 0;
  // Front matter from other apps isn't part of the paper.
  if (lines[0]?.trim() === "---") {
    const end = lines.findIndex((l, n) => n > 0 && l.trim() === "---");
    if (end > 0 && lines.slice(1, end).every((l) => !l.trim() || /^[\s-]*[\w-]+:|^\s*-\s/.test(l))) i = end + 1;
  }
  const cells = (l: string) => l.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.replace(/\\\|/g, "|").trim());
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) {
      i++;
      continue;
    }
    const h = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l);
    if (h) {
      const n = Math.min(3, h[1].length);
      out.push(`<h${n}>${inlineHtml(h[2])}</h${n}>`);
      i++;
    } else if (/^ {0,3}(?:```|~~~)/.test(l)) {
      const code: string[] = [];
      for (i++; i < lines.length && !/^ {0,3}(?:```|~~~)/.test(lines[i]); i++) code.push(lines[i]);
      i++;
      out.push(`<p>${code.map(esc).join("<br>")}</p>`);
    } else if (RULE.test(l)) {
      out.push("<hr>");
      i++;
    } else if (/^ {0,3}>/.test(l)) {
      const q: string[] = [];
      for (; i < lines.length && /^ {0,3}>/.test(lines[i]); i++) q.push(lines[i].replace(/^ {0,3}> ?/, ""));
      out.push(`<blockquote>${markdownHtml(q.join("\n"))}</blockquote>`);
    } else if (ITEM.test(l)) {
      const block: string[] = [];
      const top = ITEM.exec(l)!;
      // Bullets after numbers at the same depth are a new list.
      const other = (x: string) => {
        const m = ITEM.exec(x);
        return !!m && m[1].length <= top[1].length && !m[2] !== !top[2];
      };
      while (i < lines.length && !other(lines[i]) && (ITEM.test(lines[i]) || (lines[i].trim() && /^\s+/.test(lines[i])) || (!lines[i].trim() && /^\s*(?:[-*+]|\d+[.)])\s|^\s{2,}\S/.test(lines[i + 1] ?? ""))))
        block.push(lines[i++]);
      out.push(listHtml(block));
    } else if (l.includes("|") && /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/.test(lines[i + 1] ?? "") && (lines[i + 1] ?? "").includes("-")) {
      const head = cells(l);
      const rows: string[] = [];
      for (i += 2; i < lines.length && lines[i].includes("|"); i++) {
        const r = cells(lines[i]);
        rows.push(`<tr>${head.map((_, n) => `<td><p>${inlineHtml(r[n] ?? "")}</p></td>`).join("")}</tr>`);
      }
      out.push(`<table><tr>${head.map((c) => `<th><p>${inlineHtml(c)}</p></th>`).join("")}</tr>${rows.join("")}</table>`);
    } else {
      const p = [l];
      for (i++; i < lines.length && lines[i].trim() && !/^ {0,3}(?:#{1,6}\s|>|```|~~~)/.test(lines[i]) && !RULE.test(lines[i]) && !ITEM.test(lines[i]); i++) p.push(lines[i]);
      out.push(`<p>${inlineHtml(p.map((x) => x.trimStart()).join("\n"))}</p>`);
    }
  }
  return out.join("");
}

function listHtml(lines: string[]): string {
  const first = ITEM.exec(lines[0])!;
  const depth = first[1].length;
  const items: string[][] = [];
  for (const l of lines) {
    const m = ITEM.exec(l);
    if (m && m[1].length <= depth) items.push([m[4]]);
    else if (l.trim()) items.at(-1)!.push(l);
  }
  const html = items.map((it) => {
    const at = it.findIndex((l, n) => n > 0 && ITEM.test(l));
    const own = (at < 0 ? it : it.slice(0, at)).map((l) => l.trim()).join("\n");
    return `<li><p>${inlineHtml(own.replace(/^\[[ xX]\]\s+/, ""))}</p>${at < 0 ? "" : listHtml(it.slice(at))}</li>`;
  });
  return first[2] ? `<ul>${html.join("")}</ul>` : `<ol start="${Number(first[3])}">${html.join("")}</ol>`;
}
