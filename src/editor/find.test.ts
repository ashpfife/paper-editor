import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { history, undo } from "@tiptap/pm/history";
import { findMatches, findPlugin, getFind, replaceAll, replaceCurrent, setQuery, step } from "./find";

const schema = getSchema([StarterKit]);
type Run = { text: string; bold?: boolean };
const para = (...runs: (string | Run)[]) => ({
  type: "paragraph",
  content: runs.map((r) => {
    const { text, bold } = typeof r === "string" ? { text: r, bold: false } : r;
    return { type: "text", text, ...(bold ? { marks: [{ type: "bold" }] } : {}) };
  }),
});

/** A stand-in for the editor view: a state that dispatch moves on. */
function editor(...paras: ReturnType<typeof para>[]) {
  let state = EditorState.create({
    doc: schema.nodeFromJSON({ type: "doc", content: paras }),
    plugins: [history(), findPlugin()],
  });
  const view = {
    get state() {
      return state;
    },
    dispatch(tr: EditorState["tr"]) {
      state = state.apply(tr);
    },
  };
  return {
    view,
    get state() {
      return state;
    },
    getText: () => state.doc.textBetween(0, state.doc.content.size, "\n"),
    cursor(pos: number) {
      view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, pos)));
    },
    undo: () => undo(state, view.dispatch),
  };
}

describe("find and replace", () => {
  it("finds every match, case-insensitively unless asked", () => {
    const ed = editor(para("The cat and the hat."), para("THE end"));
    const text = (m: { from: number; to: number }) => ed.state.doc.textBetween(m.from, m.to);
    expect(findMatches(ed.state.doc, "the", false).map(text)).toEqual(["The", "the", "THE"]);
    expect(findMatches(ed.state.doc, "the", true).map(text)).toEqual(["the"]);
    expect(findMatches(ed.state.doc, "", false)).toEqual([]);
  });

  it("matches across bold and italic", () => {
    const ed = editor(para("a ", { text: "bo", bold: true }, "ld move"));
    const [m] = findMatches(ed.state.doc, "bold", false);
    expect(ed.state.doc.textBetween(m.from, m.to)).toBe("bold");
  });

  it("steps through matches, wrapping round", () => {
    const ed = editor(para("one two one two one"));
    ed.cursor(1);
    setQuery(ed.view, "one", false);
    expect(getFind(ed.state)).toMatchObject({ current: 0 });
    expect(getFind(ed.state).matches).toHaveLength(3);
    step(ed.view, 1);
    step(ed.view, 1);
    expect(getFind(ed.state).current).toBe(2);
    step(ed.view, 1);
    expect(getFind(ed.state).current).toBe(0);
    step(ed.view, -1);
    expect(getFind(ed.state).current).toBe(2);
  });

  it("replaces one, then all, in undoable steps", () => {
    const ed = editor(para("cat cat cat"));
    ed.cursor(1);
    setQuery(ed.view, "cat", false);
    replaceCurrent(ed.view, "dog");
    expect(ed.getText()).toBe("dog cat cat");
    expect(getFind(ed.state).matches).toHaveLength(2);
    expect(replaceAll(ed.view, "cow")).toBe(2);
    expect(ed.getText()).toBe("dog cow cow");
    ed.undo();
    expect(ed.getText()).toBe("dog cat cat");
  });
});
