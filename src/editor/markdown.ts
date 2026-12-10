// Getting the paper out: Markdown from the editor's JSON, and rich-text copy.

type Mark = { type: string };
type Node = { type: string; text?: string; marks?: Mark[]; attrs?: Record<string, unknown>; content?: Node[] };

function inline(nodes: Node[] = []): string {
  return nodes
    .map((n) => {
      if (n.type === "hardBreak") return "  \n";
      let t = (n.text ?? "").replace(/([\\*_`#\[\]])/g, "\\$1");
      const marks = new Set((n.marks ?? []).map((m) => m.type));
      if (!t.trim()) return t;
      // Keep surrounding spaces outside the markers so Markdown parses them.
      const [, lead, core, trail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(t)!;
      t = core;
      if (marks.has("italic")) t = `*${t}*`;
      if (marks.has("bold")) t = `**${t}**`;
      return lead + t + trail;
    })
    .join("");
}

export function toMarkdown(doc: Node): string {
  const blocks = (doc.content ?? []).map((b) => {
    if (b.type === "heading") return `${"#".repeat(Number(b.attrs?.level ?? 1))} ${inline(b.content)}`;
    return inline(b.content);
  });
  return blocks.join("\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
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
