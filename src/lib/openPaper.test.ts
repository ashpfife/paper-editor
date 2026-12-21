import { describe, expect, it } from "vitest";
import { markdownHtml, OpenError, paperHtml, textHtml } from "./openPaper";

describe("opening Markdown", () => {
  it("reads headings, emphasis, links and escapes", () => {
    expect(markdownHtml("# My *paper*\n\nIt is **bold**, _italic_ and snake_case_name.\nSame paragraph. 2 \\* 3")).toBe(
      "<h1>My <em>paper</em></h1><p>It is <strong>bold</strong>, <em>italic</em> and snake_case_name. Same paragraph. 2 * 3</p>",
    );
    expect(markdownHtml("[site](https://a.org) [bad](javascript:alert)")).toBe('<p><a href="https://a.org">site</a> [bad](javascript:alert)</p>');
  });
  it("reads lists, with lists inside them", () => {
    expect(markdownHtml("- one\n- two\n  - deep\n\n3. three\n4. four")).toBe(
      '<ul><li><p>one</p></li><li><p>two</p><ul><li><p>deep</p></li></ul></li></ul><ol start="3"><li><p>three</p></li><li><p>four</p></li></ol>',
    );
  });
  it("reads quotes, rules and tables, and never lets HTML through", () => {
    expect(markdownHtml("> said\n\n---\n\n| A | B |\n|---|---|\n| 1 | 2 |")).toBe(
      "<blockquote><p>said</p></blockquote><hr><table><tr><th><p>A</p></th><th><p>B</p></th></tr><tr><td><p>1</p></td><td><p>2</p></td></tr></table>",
    );
    expect(markdownHtml("<script>x</script>")).toBe("<p>&lt;script&gt;x&lt;/script&gt;</p>");
  });
  it("skips front matter", () => {
    expect(markdownHtml("---\ntitle: X\n---\nText")).toBe("<p>Text</p>");
  });
});

describe("opening files", () => {
  const file = (name: string, body: BlobPart) => new File([body], name);
  it("splits plain text into paragraphs", () => {
    expect(textHtml("One\nstill one\n\nTwo")).toBe("<p>One<br>still one</p><p>Two</p>");
    expect(textHtml("One\nTwo")).toBe("<p>One</p><p>Two</p>");
  });
  it("says why when it can't", async () => {
    await expect(paperHtml(file("a.pdf", "x"))).rejects.toThrow(/PDF can't be edited/);
    await expect(paperHtml(file("a.docx", "not a zip"))).rejects.toThrow(OpenError);
    await expect(paperHtml(file("a.txt", "  "))).rejects.toThrow(/nothing in it/);
  });
});
