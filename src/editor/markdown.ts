// Getting the paper out: Markdown from the editor's JSON, and rich-text copy.

type Mark = { type: string; attrs?: Record<string, unknown> };
type Node = { type: string; text?: string; marks?: Mark[]; attrs?: Record<string, unknown>; content?: Node[] };

const escapeMd = (s: string) => s.replace(/([\\*_`#\[\]~])/g, "\\$1");
/** A citation's or a works-cited entry's words, titles in italics. */
const runsMd = (runs: unknown) =>
  ((runs as { text: string; italic?: boolean }[]) ?? []).map((r) => (r.italic ? `*${escapeMd(r.text)}*` : escapeMd(r.text))).join("");

function inline(nodes: Node[] = []): string {
  return nodes
    .map((n) => {
      if (n.type === "hardBreak") return "  \n";
      if (n.type === "citation") return runsMd(n.attrs?.runs);
      if (n.type === "image") return `![${String(n.attrs?.alt ?? "")}](${String(n.attrs?.src ?? "")})`;
      let t = (n.text ?? "").replace(/([\\*_`#\[\]~])/g, "\\$1");
      const marks = n.marks ?? [];
      const has = (type: string) => marks.some((m) => m.type === type);
      if (!t.trim()) return t;
      // Keep surrounding spaces outside the markers so Markdown parses them.
      const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(t)!;
      t = core;
      if (has("strike")) t = `~~${t}~~`;
      if (has("italic")) t = `*${t}*`;
      if (has("bold")) t = `**${t}**`;
      const link = marks.find((m) => m.type === "link");
      if (link) t = `[${t}](${String(link.attrs?.href ?? "")})`;
      return lead + t + trail;
    })
    .join("");
}

/** One table cell's text, on one line. */
const cellText = (cell: Node) => (cell.content ?? []).map((b) => inline(b.content).replace(/\|/g, "\\|").replace(/ {2}\n/g, " ")).join(" ");

function blocks(nodes: Node[] = [], indent = ""): string[] {
  const out: string[] = [];
  for (const b of nodes) {
    switch (b.type) {
      case "heading":
        out.push(`${indent}${"#".repeat(Number(b.attrs?.level ?? 1))} ${inline(b.content)}`);
        break;
      case "bulletList":
      case "orderedList":
      case "taskList": {
        const start = Number(b.attrs?.start ?? 1) || 1;
        const lines = (b.content ?? []).map((item, i) => {
          const marker =
            b.type === "orderedList" ? `${start + i}. ` : b.type === "taskList" ? `- [${item.attrs?.checked ? "x" : " "}] ` : "- ";
          const inner = blocks(item.content, indent + " ".repeat(marker.length));
          const first = (inner[0] ?? "").slice(indent.length + marker.length);
          return [indent + marker + first, ...inner.slice(1)].join("\n");
        });
        out.push(lines.join("\n"));
        break;
      }
      case "blockquote":
        out.push(
          blocks(b.content)
            .join("\n\n")
            .split("\n")
            .map((l) => `${indent}> ${l}`.trimEnd())
            .join("\n"),
        );
        break;
      case "horizontalRule":
      case "pageBreak":
        out.push(`${indent}---`);
        break;
      case "worksCited":
        out.push(`## ${String(b.attrs?.title ?? "Works Cited")}`, ...((b.attrs?.entries as { runs: unknown }[]) ?? []).map((e) => runsMd(e.runs)));
        break;
      case "image":
        out.push(indent + inline([b]));
        break;
      case "table": {
        const rows = (b.content ?? []).map((r) => (r.content ?? []).map(cellText));
        if (!rows.length) break;
        const cols = Math.max(...rows.map((r) => r.length));
        const line = (r: string[]) => `${indent}| ${Array.from({ length: cols }, (_, i) => r[i] ?? "").join(" | ")} |`;
        out.push([line(rows[0]), `${indent}|${" --- |".repeat(cols)}`, ...rows.slice(1).map(line)].join("\n"));
        break;
      }
      default:
        out.push(indent + inline(b.content));
    }
  }
  return out;
}

export function toMarkdown(doc: Node): string {
  return blocks(doc.content).join("\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export async function copyRichText(html: string, text: string): Promise<boolean> {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        "text/html": new Blob([html], { type: "text/html" }),
        "text/plain": new Blob([text], { type: "text/plain" }),
      }),
    ]);
    return true;
  } catch {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }
}

export function downloadFile(name: string, contents: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function fileSafe(title: string): string {
  return (title.replace(/[^\p{L}\p{N} _-]+/gu, "").trim().slice(0, 60) || "paper").replace(/\s+/g, "-");
}
