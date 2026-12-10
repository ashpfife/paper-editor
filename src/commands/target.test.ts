import { describe, expect, it } from "vitest";
import { matchCase, resolveTarget, sentenceAround } from "./target";

const at = (s: string) => {
  // "|" marks the cursor in these fixtures.
  const cursor = s.indexOf("|");
  return { text: s.replace("|", ""), cursor };
};

describe("target resolver", () => {
  it("takes the word just before the cursor", () => {
    const { text, cursor } = at("The team was happy|");
    expect(resolveTarget(text, cursor)).toMatchObject({ text: "happy", from: 13, to: 18, skippedSpace: false, kind: "word" });
  });

  it("skips one trailing space", () => {
    const { text, cursor } = at("The team was happy |");
    expect(resolveTarget(text, cursor)).toMatchObject({ text: "happy", skippedSpace: true });
  });

  it("does not skip two spaces", () => {
    const { text, cursor } = at("happy  |");
    expect(resolveTarget(text, cursor)).toBeNull();
  });

  it("leaves punctuation out of the word", () => {
    const { text, cursor } = at("He was (happy|");
    expect(resolveTarget(text, cursor)).toMatchObject({ text: "happy", from: 8 });
    const t2 = at("It was good.|");
    expect(resolveTarget(t2.text, t2.cursor)).toBeNull();
  });

  it("keeps contractions and hyphenated words whole", () => {
    const { text, cursor } = at("a well-known|");
    expect(resolveTarget(text, cursor)?.text).toBe("well-known");
    const t2 = at("they didn't|");
    expect(resolveTarget(t2.text, t2.cursor)?.text).toBe("didn't");
  });

  it("prefers a bracketed phrase ending right before the cursor", () => {
    const { text, cursor } = at("She was [very happy]|");
    expect(resolveTarget(text, cursor)).toMatchObject({ text: "very happy", from: 8, to: 20, kind: "bracket" });
  });

  it("prefers the selection over everything", () => {
    const text = "She was [very happy] today";
    expect(resolveTarget(text, 26, [21, 26])).toMatchObject({ text: "today", kind: "selection" });
  });

  it("trims punctuation and spaces at the edges of a selection", () => {
    const text = "made the team happy, then";
    expect(resolveTarget(text, 20, [9, 20])).toMatchObject({ text: "team happy", from: 9, to: 19 });
  });

  it("returns null with nothing to act on", () => {
    expect(resolveTarget("", 0)).toBeNull();
    expect(resolveTarget("Hello. ", 7)).toBeNull();
    expect(resolveTarget("a b", 3, [1, 2])).toBeNull();
  });

  it("handles a word at the very start", () => {
    expect(resolveTarget("Happy", 5)).toMatchObject({ text: "Happy", from: 0, to: 5 });
  });
});

describe("matchCase", () => {
  it("copies a capital first letter", () => expect(matchCase("Happy", "thrilled")).toBe("Thrilled"));
  it("copies all caps", () => expect(matchCase("HAPPY", "thrilled")).toBe("THRILLED"));
  it("lowercases a capitalized option for a lowercase word", () => expect(matchCase("happy", "Thrilled")).toBe("thrilled"));
  it("leaves lowercase alone", () => expect(matchCase("happy", "over the moon")).toBe("over the moon"));
  it("keeps acronyms in options", () => expect(matchCase("big", "NASA-sized")).toBe("NASA-sized"));
});

describe("sentenceAround", () => {
  const p = "Remote work grew. Costs fell for employers! Did workers pay?";
  it("finds the sentence and the one before", () => {
    expect(sentenceAround(p, 25)).toEqual({ sentence: "Costs fell for employers!", previous: "Remote work grew." });
  });
  it("handles the first sentence", () => {
    expect(sentenceAround(p, 3)).toEqual({ sentence: "Remote work grew.", previous: "" });
  });
  it("handles an unfinished last sentence", () => {
    expect(sentenceAround("One. The team was happy", 20)).toEqual({ sentence: "The team was happy", previous: "One." });
  });
});
