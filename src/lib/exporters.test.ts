import { describe, expect, it } from "vitest";
import { textStats, toPlainText } from "./exporters";
import { compareVersions } from "./desktop";
import { ACTIONS, ACTION_BY_ID, keysFor, matches } from "./actions";
import { defaultSettings } from "../commands/registry";
import { whenLabel } from "../components/HomeScreen";

describe("exports and stats", () => {
  it("writes plain text with a blank line between paragraphs", () => {
    const doc = {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Title" }] },
        { type: "paragraph", content: [{ type: "text", text: "One " }, { type: "text", text: "two", marks: [{ type: "bold" }] }] },
        { type: "paragraph", content: [{ type: "text", text: "Line" }, { type: "hardBreak" }, { type: "text", text: "break" }] },
      ],
    };
    expect(toPlainText(doc)).toBe("Title\n\nOne two\n\nLine\nbreak\n");
  });

  it("counts characters, paragraphs, sentences and time", () => {
    const st = textStats("One two three. Four five!\n\nSix seven eight nine ten.");
    expect(st).toMatchObject({ words: 10, paragraphs: 2, sentences: 3 });
    expect(st.charactersNoSpaces).toBe("Onetwothree.Fourfive!Sixseveneightnineten.".length);
    expect(textStats("")).toMatchObject({ words: 0, paragraphs: 0, sentences: 0 });
  });
});

describe("versions", () => {
  it("compares versions the way releases are numbered", () => {
    expect(compareVersions("0.2.0", "0.1.9")).toBeGreaterThan(0);
    expect(compareVersions("v0.10.0", "0.9.9")).toBeGreaterThan(0);
    expect(compareVersions("1.0.0", "1.0.0")).toBe(0);
    expect(compareVersions("1.0.0-beta.1", "1.0.0")).toBeLessThan(0);
    expect(compareVersions("1.0", "1.0.1")).toBeLessThan(0);
  });
});

describe("actions", () => {
  it("every action has a unique id and a label", () => {
    expect(new Set(ACTIONS.map((a) => a.id)).size).toBe(ACTIONS.length);
    for (const a of ACTIONS) expect(a.label.length).toBeGreaterThan(2);
  });
  it("shows the keys as they are set now", () => {
    const s = defaultSettings();
    expect(keysFor("synonym", s)).toBe("| s");
    expect(keysFor("synonym-stronger", { ...s, trigger: "\\" })).toBe("\\ s >");
    expect(keysFor("export-docx", s)).toBe("");
  });
  it("the palette matches any order of words, and keywords", () => {
    expect(matches(ACTION_BY_ID["export-docx"], "word download")).toBe(true);
    expect(matches(ACTION_BY_ID["export-docx"], "submit")).toBe(true);
    expect(matches(ACTION_BY_ID["export-docx"], "pdf")).toBe(false);
  });
});

describe("home", () => {
  it("says when a paper was last edited in plain words", () => {
    const now = new Date(2026, 11, 21, 15, 0).getTime();
    expect(whenLabel(now - 20_000, now)).toBe("Just now");
    expect(whenLabel(now - 5 * 60_000, now)).toBe("5 minutes ago");
    expect(whenLabel(now - 3 * 3_600_000, now)).toMatch(/^Today /);
    expect(whenLabel(now - 20 * 3_600_000, now)).toMatch(/^Yesterday /);
    expect(whenLabel(new Date(2026, 2, 3).getTime(), now)).toMatch(/2026/);
  });
});
