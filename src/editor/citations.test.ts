import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { EditorState, TextSelection, type Transaction } from "@tiptap/pm/state";
import { history, undo } from "@tiptap/pm/history";
import type { EditorView } from "@tiptap/pm/view";
import { Plugin } from "@tiptap/pm/state";
import { Citation, WorksCited, citationsIn, citeKey, insertCitation, syncCitations, type CiteContext } from "./citations";
import { blankDetails, parseNames, plain, type Work, type WorkEntry } from "../../shared/cite";
import { toMarkdown } from "./markdown";
import { toPlainText } from "../lib/exporters";

const schema = getSchema([StarterKit, Citation, WorksCited]);
const work = (id: string, author: string, title: string, year: string): Work => ({
  id,
  details: { ...blankDetails(), kind: "book", authors: parseNames(author), title, year, publisher: "Ace" },
});
const chen = work("c", "Chen, Li", "Remote Work", "2023");
const ruiz = work("r", "Ruiz, Ana", "Hybrid Days", "2022");

/** A stand-in view: enough for the insert functions. */
function setup(text: string, ctx: CiteContext, at = text.length) {
  const doc = schema.node("doc", null, [schema.node("paragraph", null, text ? [schema.text(text)] : [])]);
  let state = EditorState.create({
    doc,
    plugins: [
      history(),
      new Plugin({ key: citeKey, appendTransaction: (trs, _o, s) => (trs.some((t) => t.docChanged || t.getMeta(citeKey)) ? syncCitations(s, ctx) : null) }),
    ],
  });
  state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, at + 1)));
  const view = {
    get state() {
      return state;
    },
    dispatch: (tr: Transaction) => (state = state.apply(tr)),
    focus: () => {},
  };
  return view as unknown as EditorView;
}
const text = (v: EditorView) => v.state.doc.child(0).textContent;
const entries = (v: EditorView) => (citationsIn(v.state.doc).list!.node.attrs.entries as WorkEntry[]).map((e) => plain(e.runs));

describe("citations in the draft", () => {
  it("goes before the period, and brings the list of works", () => {
    const v = setup("Costs moved home.", { style: "mla", works: [chen, ruiz] });
    expect(insertCitation(v, [{ id: "c", page: "12" }])).toBe(true);
    expect(text(v)).toBe("Costs moved home (Chen 12).");
    expect(v.state.selection.from).toBe(v.state.doc.child(0).nodeSize - 1);
    expect(entries(v)).toEqual(["Chen, Li. Remote Work. Ace, 2023."]);
    // The second doesn't add another list, and only cited works are in it.
    expect(insertCitation(v, [{ id: "r", page: "" }])).toBe(false);
    expect(entries(v)).toHaveLength(2);
  });
  it("leaves abbreviations alone", () => {
    const v = setup("As in Chen et al.", { style: "mla", works: [chen] });
    insertCitation(v, [{ id: "c", page: "3" }]);
    expect(text(v)).toBe("As in Chen et al. (Chen 3)");
  });
  it("puts a quote in quotation marks", () => {
    const v = setup("One study says", { style: "apa", works: [chen] });
    insertCitation(v, [{ id: "c", page: "12" }], { quote: "costs moved" });
    expect(text(v)).toBe("One study says “costs moved” (Chen, 2023, p. 12)");
  });
  it("moves a quoted sentence's period after the citation", () => {
    const v = setup("One study says", { style: "mla", works: [chen] });
    insertCitation(v, [{ id: "c", page: "12" }], { quote: "Costs moved." });
    expect(text(v)).toBe("One study says “Costs moved” (Chen 12).");
  });
  it("is one undo", () => {
    const v = setup("Costs moved.", { style: "mla", works: [chen] });
    insertCitation(v, [{ id: "c", page: "" }]);
    undo(v.state, v.dispatch);
    expect(v.state.doc.childCount).toBe(1);
    expect(text(v)).toBe("Costs moved.");
  });
  it("follows the style, and keeps its words when the source goes", () => {
    const ctx: CiteContext = { style: "mla", works: [chen] };
    const v = setup("Costs moved.", ctx);
    insertCitation(v, [{ id: "c", page: "12" }]);
    ctx.style = "apa";
    v.dispatch(v.state.tr.setMeta(citeKey, true));
    expect(text(v)).toBe("Costs moved (Chen, 2023, p. 12).");
    expect(citationsIn(v.state.doc).list!.node.attrs.title).toBe("References");
    ctx.works = [];
    ctx.style = "mla";
    v.dispatch(v.state.tr.setMeta(citeKey, true));
    expect(text(v)).toBe("Costs moved (Chen, 2023, p. 12).");
    expect(entries(v)).toEqual(["Chen, L. (2023). Remote Work. Ace."]);
  });
  it("is in Markdown and plain text", () => {
    const v = setup("Costs moved.", { style: "mla", works: [chen] });
    insertCitation(v, [{ id: "c", page: "12" }]);
    const json = v.state.doc.toJSON();
    expect(toMarkdown(json)).toContain("Costs moved (Chen 12).");
    expect(toMarkdown(json)).toContain("## Works Cited\n\nChen, Li. *Remote Work*. Ace, 2023.");
    expect(toPlainText(json)).toContain("Works Cited\n\nChen, Li. Remote Work. Ace, 2023.");
  });
  it("doesn't count the list as part of the paper's text", () => {
    const v = setup("Costs moved.", { style: "mla", works: [chen] });
    insertCitation(v, [{ id: "c", page: "12" }]);
    expect(v.state.doc.textBetween(0, v.state.doc.content.size, "\n\n")).toBe("Costs moved (Chen 12).");
  });
});
