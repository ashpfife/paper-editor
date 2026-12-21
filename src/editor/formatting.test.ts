import { describe, expect, it } from "vitest";
import { getSchema } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { fontNameFrom, hexOf, normalizeHref, parseRgb, ptFromCss, stepPt } from "./formatting";
import { blockText, issuesFor } from "./check";
import type { RawIssue } from "../lib/checkTypes";
import { toMarkdown } from "./markdown";
import { toPlainText, toDocx } from "../lib/exporters";
import { DEFAULT_VIEW } from "../lib/view";

describe("text sizes", () => {
  it("reads sizes from pasted CSS as points", () => {
    expect(ptFromCss("11pt")).toBe(11);
    expect(ptFromCss("16px")).toBe(12);
    expect(ptFromCss("1.5em")).toBe(18);
    expect(ptFromCss("150%")).toBe(18);
    expect(ptFromCss("large")).toBeNull();
    expect(ptFromCss("")).toBeNull();
    expect(ptFromCss("9999pt")).toBe(200);
  });
  it("steps up and down the size ladder", () => {
    expect(stepPt(12, 1)).toBe(14);
    expect(stepPt(12, -1)).toBe(11);
    expect(stepPt(13, 1)).toBe(14);
    expect(stepPt(13, -1)).toBe(12);
    expect(stepPt(72, 1)).toBe(84);
    expect(stepPt(8, -1)).toBe(7);
  });
});

describe("colours and fonts", () => {
  it("reads colours", () => {
    expect(parseRgb("#c62828")).toEqual([198, 40, 40]);
    expect(parseRgb("#fff")).toEqual([255, 255, 255]);
    expect(parseRgb("rgb(1, 2, 3)")).toEqual([1, 2, 3]);
    expect(parseRgb("rgba(1, 2, 3, 0)")).toBeNull();
    expect(parseRgb("transparent")).toBeNull();
    expect(hexOf("rgb(198, 40, 40)")).toBe("c62828");
  });
  it("names the font a CSS stack starts with", () => {
    expect(fontNameFrom("'Times New Roman', serif")).toBe("Times New Roman");
    expect(fontNameFrom("arial, sans-serif")).toBe("Arial");
    expect(fontNameFrom('"Roboto", sans-serif')).toBe("Roboto");
    expect(fontNameFrom("sans-serif")).toBeNull();
    expect(fontNameFrom("-apple-system, BlinkMacSystemFont")).toBeNull();
  });
});

describe("link addresses", () => {
  it("adds what's missing and refuses what isn't a web address", () => {
    expect(normalizeHref("example.com/study")).toBe("https://example.com/study");
    expect(normalizeHref("http://a.org")).toBe("http://a.org");
    expect(normalizeHref("me@school.edu")).toBe("mailto:me@school.edu");
    expect(normalizeHref("javascript:alert(1)")).toBeNull();
    expect(normalizeHref("not a link")).toBeNull();
    expect(normalizeHref("  ")).toBeNull();
  });
});

describe("spelling and grammar marks", () => {
  const schema = getSchema([StarterKit]);
  const doc = schema.nodeFromJSON({
    type: "doc",
    content: [
      { type: "paragraph", content: [{ type: "text", text: "I recieved it." }] },
      { type: "paragraph", content: [{ type: "text", text: "Line" }, { type: "hardBreak" }, { type: "text", text: "teh end" }] },
    ],
  });
  const results: Record<string, RawIssue[]> = {
    "I recieved it.": [{ start: 2, end: 10, kind: "Spelling", title: "Spelling", message: "Did you mean `received`?", fixes: [{ kind: "replace", text: "received" }] }],
    "Line\nteh end": [{ start: 5, end: 8, kind: "Typo", title: "Typo", message: "Did you mean the?", fixes: [{ kind: "replace", text: "the" }] }],
  };
  it("gives one character per position", () => {
    expect(blockText(doc.child(1))).toBe("Line\nteh end");
  });
  it("puts each problem on its words", () => {
    const { issues } = issuesFor(doc, (t) => results[t] ?? []);
    expect(issues.map((i) => [i.type, i.problem, doc.textBetween(i.from, i.to)])).toEqual([
      ["spelling", "recieved", "recieved"],
      ["spelling", "teh", "teh"],
    ]);
  });
  it("waits on the word being typed, and leaves out what was ignored", () => {
    const first = issuesFor(doc, (t) => results[t] ?? []).issues[0];
    const held = issuesFor(doc, (t) => results[t] ?? [], { hold: first.to });
    expect(held.held).toBe(true);
    expect(held.issues).toHaveLength(1);
    const ignored = issuesFor(doc, (t) => results[t] ?? [], { ignored: new Set([first.key]) });
    expect(ignored.issues.map((i) => i.problem)).toEqual(["teh"]);
  });
  it("skips paragraphs not checked yet", () => {
    expect(issuesFor(doc, () => null).issues).toEqual([]);
  });
});

// A paper with one of everything, as the editor saves it.
type J = { type: string; [k: string]: unknown };
const t = (text: string, marks?: { type: string; attrs?: Record<string, unknown> }[]) => ({ type: "text", text, ...(marks ? { marks } : {}) });
const p = (...content: J[]) => ({ type: "paragraph", content });
const li = (...content: J[]) => ({ type: "listItem", content });
const paper: { type: string; content: J[] } = {
  type: "doc",
  content: [
    { type: "heading", attrs: { level: 1, textAlign: "center" }, content: [t("Title")] },
    p(
      t("Plain "),
      t("bold", [{ type: "bold" }]),
      t(" "),
      t("link", [{ type: "link", attrs: { href: "https://example.com" } }]),
      t(" "),
      t("red", [{ type: "textStyle", attrs: { color: "#c62828", fontFamily: "Georgia", fontSize: 16 } }]),
      t(" "),
      t("struck", [{ type: "strike" }]),
    ),
    { type: "bulletList", content: [li(p(t("One"))), li(p(t("Two")), { type: "bulletList", content: [li(p(t("Two a")))] })] },
    { type: "orderedList", attrs: { start: 1 }, content: [li(p(t("First"))), li(p(t("Second")))] },
    {
      type: "taskList",
      content: [
        { type: "taskItem", attrs: { checked: true }, content: [p(t("Done"))] },
        { type: "taskItem", attrs: { checked: false }, content: [p(t("To do"))] },
      ],
    },
    { type: "blockquote", content: [p(t("Quoted"))] },
    { type: "horizontalRule" },
    {
      type: "table",
      content: [
        { type: "tableRow", content: [{ type: "tableHeader", content: [p(t("Cost"))] }, { type: "tableHeader", content: [p(t("Who"))] }] },
        { type: "tableRow", content: [{ type: "tableCell", content: [p(t("Office"))] }, { type: "tableCell", content: [p(t("Worker"))] }] },
      ],
    },
    { type: "pageBreak" },
    p(t("After the break")),
  ],
};

describe("exports", () => {
  it("writes Markdown with lists, tables and links", () => {
    expect(toMarkdown(paper)).toBe(
      [
        "# Title",
        "Plain **bold** [link](https://example.com) red ~~struck~~",
        "- One\n- Two\n  - Two a",
        "1. First\n2. Second",
        "- [x] Done\n- [ ] To do",
        "> Quoted",
        "---",
        "| Cost | Who |\n| --- | --- |\n| Office | Worker |",
        "---",
        "After the break",
      ].join("\n\n") + "\n",
    );
  });
  it("writes plain text with one list item a line", () => {
    expect(toPlainText(paper)).toBe(
      [
        "Title",
        "Plain bold link red struck",
        "• One\n• Two\n   • Two a",
        "1. First\n2. Second",
        "☑ Done\n☐ To do",
        "    Quoted",
        "———",
        "Cost\tWho\nOffice\tWorker",
        "After the break",
      ].join("\n\n") + "\n",
    );
  });
  it("writes a Word document with real lists, a table, a link and the text styles", async () => {
    const blob = await toDocx(paper, DEFAULT_VIEW);
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const xml = await zip.file("word/document.xml")!.async("string");
    const numbering = await zip.file("word/numbering.xml")!.async("string");
    const rels = await zip.file("word/_rels/document.xml.rels")!.async("string");
    expect(xml).toContain("<w:numPr>");
    expect(numbering).toContain('w:val="lowerLetter"');
    expect(xml).toContain("<w:tbl>");
    expect(xml).toContain("<w:tblHeader");
    expect(xml).toContain("<w:hyperlink");
    expect(rels).toContain("https://example.com");
    expect(xml).toContain('w:color w:val="c62828"');
    expect(xml).toContain('w:ascii="Georgia"');
    expect(xml).toContain('<w:sz w:val="32"/>');
    expect(xml).toContain("<w:strike/>");
    expect(xml).toContain('<w:br w:type="page"/>');
    expect(xml).toContain("☒");
    expect(xml).toContain('<w:jc w:val="center"/>');
  });
});
