import { describe, expect, it } from "vitest";
import { changedWords, diffWords } from "./diff";

const show = (a: string, b: string) => diffWords(a, b).map((p) => (p.kind === "same" ? p.text : `[${p.kind === "added" ? "+" : "-"}${p.text}]`)).join("");
/** Either side can be rebuilt from the parts. */
const holds = (a: string, b: string) => {
  const parts = diffWords(a, b);
  expect(parts.filter((p) => p.kind !== "added").map((p) => p.text).join("")).toBe(a);
  expect(parts.filter((p) => p.kind !== "removed").map((p) => p.text).join("")).toBe(b);
};

describe("diffWords", () => {
  it("marks the words that changed", () => {
    expect(show("Costs moved home.", "Costs moved home.")).toBe("Costs moved home.");
    expect(show("Costs moved home.", "Costs quietly moved home.")).toBe("Costs [+quietly ]moved home.");
    expect(show("", "New text")).toBe("[+New text]");
    expect(changedWords(diffWords("one two three", "one 2 three four"))).toEqual({ added: 2, removed: 1 });
  });
  it("shows a rewritten sentence as one change", () => {
    expect(show("To save money, firms closed a floor.", "Starting over with a few words.")).toBe("[-To save money, firms closed a floor][+Starting over with a few words].");
  });
  it("always rebuilds both sides", () => {
    holds("The rent fell and the staff left.\n\nNobody knew why.", "The rent rose.\n\nThe staff left, and nobody knew exactly why.");
    let seed = 7;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const words = ["a", "b", "c", "d", "\n\n", "."];
    for (let i = 0; i < 60; i++) {
      const make = () => Array.from({ length: Math.floor(rnd() * 25) }, () => words[Math.floor(rnd() * words.length)]).join(" ");
      holds(make(), make());
    }
  });
});
