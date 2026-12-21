import { describe, expect, it } from "vitest";
import { blankFront, dateFor, frontOf, headerName, nameIn, pageCss, titleIn } from "./front";

const me = { author: "Li Chen", instructor: "Dr. Ruiz", course: "English 101", school: "State College", date: "3 May 2026" };
const texts = (f: ReturnType<typeof frontOf>) => f?.lines.map((l) => l.text);

describe("the first page", () => {
  it("is a heading in MLA and a page of its own in APA and Chicago", () => {
    const mla = frontOf({ ...blankFront("mla"), ...me, front: true }, "Home Offices");
    expect(mla?.kind).toBe("heading");
    expect(texts(mla)).toEqual(["Li Chen", "Dr. Ruiz", "English 101", "3 May 2026"]);
    const apa = frontOf({ ...blankFront("apa"), ...me, front: true }, "Home Offices");
    expect(apa?.kind).toBe("page");
    expect(texts(apa)).toEqual(["Home Offices", "Li Chen", "State College", "English 101", "Dr. Ruiz", "3 May 2026"]);
  });
  it("leaves out what's blank, and is nothing when off", () => {
    expect(texts(frontOf({ ...blankFront("mla"), front: true, author: "Li Chen" }, ""))).toEqual(["Li Chen"]);
    expect(frontOf({ ...blankFront("mla"), front: true }, "")).toBeNull();
    expect(frontOf({ ...blankFront("apa"), ...me }, "T")).toBeNull();
  });
  it("writes dates each style's way", () => {
    const d = new Date(2026, 11, 21);
    expect(dateFor("mla", d)).toBe("21 December 2026");
    expect(dateFor("apa", d)).toBe("December 21, 2026");
  });
});

describe("page numbers", () => {
  it("have the surname in MLA", () => {
    expect(headerName({ ...blankFront("mla"), author: "Martin Luther King Jr." })).toBe("King");
    expect(headerName({ ...blankFront("mla"), author: "Chen, Li" })).toBe("Chen");
    expect(headerName({ ...blankFront("apa"), author: "Li Chen" })).toBe("");
  });
  it("become print CSS, off Chicago's title page", () => {
    expect(pageCss(undefined, "", "serif")).toBe("");
    expect(pageCss({ ...blankFront("mla"), author: 'Li "Ace" Che"n', pageNumbers: true }, "", "serif")).toContain('content: "Chen " counter(page)');
    expect(pageCss({ ...blankFront("chicago"), ...me, front: true, pageNumbers: true }, "T", "serif")).toContain("@page :first");
    expect(pageCss({ ...blankFront("apa"), ...me, front: true, pageNumbers: true }, "T", "serif")).not.toContain(":first");
  });
});

it("finds the title in the opening heading only", () => {
  const p = { type: "paragraph", content: [{ type: "text", text: "Costs moved." }] };
  const h = { type: "heading", content: [{ type: "text", text: "Home " }, { type: "text", text: "Offices" }] };
  expect(titleIn({ type: "doc", content: [h, p] })).toBe("Home Offices");
  expect(titleIn({ type: "doc", content: [p, h] })).toBe("");
  expect(titleIn(null)).toBe("");
});

describe("what a paper is called", () => {
  const h = (text: string, level = 2) => ({ type: "heading", attrs: { level }, content: [{ type: "text", text }] });
  const p = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
  const doc = (...content: object[]) => ({ type: "doc", content });
  it("takes the opening heading, but not a section's", () => {
    expect(titleIn(doc(h("Frames", 1), h("Introduction"), p("One.")))).toBe("Frames");
    expect(titleIn(doc(h("Frames"), p("One.")))).toBe("Frames");
    expect(titleIn(doc(h("Introduction"), p("One.")))).toBe("");
    expect(titleIn(doc(h("Three types"), p("One."), h("The clown"), p("Two.")))).toBe("");
  });
  it("falls back on the first words", () => {
    expect(nameIn(doc(h("Introduction"), p("One."), h("Methods")))).toBe("One.");
    expect(nameIn(doc(h("Introduction"), p("")))).toBe("Untitled");
    expect(nameIn(doc(p("Hello there")))).toBe("Hello there");
  });
});
