import { describe, expect, it } from "vitest";
import { Schema } from "@tiptap/pm/model";
import { EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { fixClear, issuesFor, proofText } from "./check";
import { knownIn, namesIn } from "./known";
import type { ProofreadIssue } from "../../shared/api";

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "inline*" },
    blockquote: { group: "block", content: "paragraph+" },
    text: { group: "inline" },
    citation: { group: "inline", inline: true, atom: true },
    hardBreak: { group: "inline", inline: true },
  },
  marks: { italic: {} },
});
const t = (s: string, italic = false) => schema.text(s, italic ? [schema.marks.italic.create()] : []);
const p = (...c: ReturnType<typeof t>[]) => schema.node("paragraph", null, c);
const found = (text: string, wrong: string, fix: string, sure = true): ProofreadIssue => ({ paragraph: 0, start: text.indexOf(wrong), end: text.indexOf(wrong) + wrong.length, fix, why: "why", sure });

describe("AI proofreading on the page", () => {
  it("reads the writer's paragraphs, and leaves quotations out", () => {
    expect(proofText(p(t("Rents fell again "), schema.node("citation"), t(".")))).toBe("Rents fell again †.");
    expect(proofText(p(t("Too short")))).toBeNull();
    const doc = schema.node("doc", null, [schema.node("blockquote", null, [p(t("They was very happy."))]), p(t("They was very happy."))]);
    const { issues } = issuesFor(doc, () => [], { ai: (x) => [found(x, "was", "were")] });
    expect(issues.map((i) => [i.type, i.problem, i.from > 23])).toEqual([["ai", "was", true]]);
  });
  it("never spans a citation or a line break, or repeats the computer's own check", () => {
    const doc = schema.node("doc", null, [p(t("Rents fell again "), schema.node("citation"), t(" and was"), schema.node("hardBreak"), t("low."))]);
    const text = proofText(doc.firstChild!)!;
    const ai = () => [found(text, "again † and", "again and"), found(text, "was\nlow", "were low"), found(text, "fell", "fall", false)];
    expect(issuesFor(doc, () => [], { ai }).issues.map((i) => i.problem)).toEqual(["fell"]);
    const local = [{ start: 6, end: 10, kind: "Grammar", title: "Agreement", message: "m", fixes: [] }];
    expect(issuesFor(doc, () => local, { ai }).issues.map((i) => i.type)).toEqual(["grammar"]);
    // One clear answer to a grammar slip takes its place; a misspelling keeps the card with the dictionary in it.
    const sure = () => [found(text, "fell", "fall")];
    expect(issuesFor(doc, () => local, { ai: sure }).issues.map((i) => i.type)).toEqual(["ai"]);
    expect(issuesFor(doc, () => [{ ...local[0], kind: "Spelling" }], { ai: sure }).issues.map((i) => i.type)).toEqual(["spelling"]);
  });
  it("makes several fixes at once, each in its place", () => {
    const text = "They could of gone, but the costs was to high.";
    const doc = schema.node("doc", null, [p(t(text)), p(t(text))]);
    const { issues } = issuesFor(doc, () => [], { ai: () => [found(text, "of", "have"), found(text, "was", "were"), found(text, "to high", "too high")] });
    const view = { state: EditorState.create({ doc }), dispatch(tr: any) { this.state = this.state.apply(tr); } };
    expect(fixClear(view as unknown as EditorView, issues)).toBe(6);
    view.state.doc.forEach((n) => expect(n.textContent).toBe("They could have gone, but the costs were too high."));
  });
});

describe("words that are right though no dictionary has them", () => {
  const doc = schema.node("doc", null, [p(t("As Riggan says (Ricapito 45), the "), t("pícaro", true), t(" and the pícaro met at Chamounix. Chamounix again, with Zorblatt."))]);
  const known = knownIn(doc, namesIn("Riggan's clowns"));
  const at = (w: string, nth = 0) => {
    const text = doc.firstChild!.textContent;
    const i = nth ? text.lastIndexOf(w) : text.indexOf(w);
    return known(w, i + 1, i + 1 + w.length);
  };
  it("knows names from sources and citations, repeated names and italic foreign words", () => {
    expect(["Riggan", "Ricapito", "pícaro", "Chamounix"].map((w) => at(w))).toEqual([true, true, true, true]);
    expect(known("qtd", 1, 2)).toBe(true);
  });
  it("still marks a one-off name, and a foreign word that isn't in italics", () => {
    expect(at("Zorblatt")).toBe(false);
    expect(at("pícaro", 1)).toBe(false);
    expect(known("recieved", 1, 2)).toBe(false);
  });
});
