import { Extension } from "@tiptap/core";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { closeHistory } from "@tiptap/pm/history";

/** How far the whole paragraph can move in (each step is one indent). */
export const MAX_INDENT = 4;

type IndentAttrs = { firstLine: boolean; indent: number };

/**
 * One step in (dir 1) or out (dir -1). In: indent the first line, then move
 * the whole paragraph in. Out undoes that in reverse. When every paragraph's
 * first line is already indented (the view setting), Tab goes straight to
 * moving the whole paragraph.
 */
export function nextIndent(a: IndentAttrs, dir: 1 | -1, indentAll: boolean): IndentAttrs {
  if (dir > 0) {
    if (!a.firstLine && !indentAll) return { ...a, firstLine: true };
    return { ...a, indent: Math.min(MAX_INDENT, a.indent + 1) };
  }
  if (a.indent > 0) return { ...a, indent: a.indent - 1 };
  return { ...a, firstLine: false };
}

/** Applies one step to every paragraph the selection touches. */
export function indentParagraphs(state: EditorState, dir: 1 | -1, indentAll: boolean): Transaction | null {
  const { from, to } = state.selection;
  const tr = state.tr;
  let changed = false;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name !== "paragraph") return true;
    const cur: IndentAttrs = { firstLine: !!node.attrs.firstLine, indent: Number(node.attrs.indent) || 0 };
    const next = nextIndent(cur, dir, indentAll);
    if (next.firstLine !== cur.firstLine || next.indent !== cur.indent) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...next });
      changed = true;
    }
    return false;
  });
  // Its own undo step, apart from the typing around it.
  return changed ? closeHistory(tr) : null;
}

/**
 * Paragraph indents. Tab indents the paragraph the cursor is in (first line,
 * then the whole paragraph), Shift+Tab takes it back out. The command popups
 * see keys first, so Tab still moves through a picker.
 */
export function indentExtension(getIndentAll: () => boolean) {
  return Extension.create({
    name: "paragraphIndent",
    // After lists and tables, which use Tab for themselves (a level in, the next cell).
    priority: 50,
    addGlobalAttributes() {
      return [
        {
          types: ["paragraph"],
          attributes: {
            firstLine: {
              default: false,
              parseHTML: (el) => el.getAttribute("data-first-line") === "true",
              renderHTML: (attrs) => (attrs.firstLine ? { "data-first-line": "true" } : {}),
            },
            indent: {
              default: 0,
              parseHTML: (el) => Math.min(MAX_INDENT, Math.max(0, Number(el.getAttribute("data-indent")) || 0)),
              renderHTML: (attrs) => (attrs.indent ? { "data-indent": String(attrs.indent) } : {}),
            },
          },
        },
      ];
    },
    addKeyboardShortcuts() {
      const run = (dir: 1 | -1) => () => {
        // In a list or table that couldn't take the key: keep it in the page, change nothing.
        if (["listItem", "taskItem", "tableCell", "tableHeader"].some((t) => this.editor.isActive(t))) return true;
        const tr = indentParagraphs(this.editor.state, dir, getIndentAll());
        // Tab is always taken in the page, so it never jumps out of the editor.
        if (tr) this.editor.view.dispatch(tr);
        return true;
      };
      return { Tab: run(1), "Shift-Tab": run(-1) };
    },
  });
}

/**
 * Turns the indent markers into inline styles in inches, for pasting into
 * Word or Google Docs (they don't know this page's CSS).
 */
export function indentsForPaste(html: string, indentAll: boolean): string {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  doc.body.querySelectorAll("p").forEach((p) => {
    const level = Number(p.getAttribute("data-indent")) || 0;
    const first = indentAll || p.getAttribute("data-first-line") === "true";
    if (level) p.style.marginLeft = `${level * 0.5}in`;
    if (first) p.style.textIndent = "0.5in";
    p.removeAttribute("data-indent");
    p.removeAttribute("data-first-line");
  });
  return doc.body.innerHTML;
}
