import { describe, expect, it } from "vitest";
import { CITE, revise, reviseStats, sentencesOf, type ReviseKind } from "./revise";

const one = (text: string, topic = "") => revise([{ from: 1, text }], topic);
const of = (kind: ReviseKind, text: string, topic = "") => one(text, topic).filter((i) => i.kind === kind);

describe("sentences", () => {
  it("knows where they are, and that abbreviations don't end one", () => {
    const s = sentencesOf({ from: 1, text: "Chen et al. found it. Dr. Lee agreed! “Did they?” she asked." });
    expect(s.map((x) => x.text)).toEqual(["Chen et al. found it.", "Dr. Lee agreed!", "“Did they?” she asked."].flatMap((x) => (x.startsWith("“") ? ["“Did they?”", "she asked."] : [x])));
    expect(s[1].from).toBe(1 + "Chen et al. found it. ".length);
  });
});

describe("revise", () => {
  it("marks long sentences", () => {
    const long = `${"word ".repeat(36).trim()}.`;
    expect(of("long", long)[0]).toMatchObject({ note: "36 words", from: 1 });
    expect(of("long", "Short one.")).toEqual([]);
  });
  it("marks three sentences in a row with one start", () => {
    expect(of("starts", "The cost rose. The rent fell. The staff left. Nobody knew.")[0]).toMatchObject({ note: "3 in a row" });
    expect(of("starts", "The cost rose. Rent fell. The staff left.")).toEqual([]);
  });
  it("counts repeated words, but not what the paper is about", () => {
    const t = "Savings matter. Savings grow. A saving helps, and savings last.";
    expect(of("repeat", t)[0]).toMatchObject({ text: "savings", note: "4 times" });
    expect(of("repeat", t, "Savings in remote work")).toEqual([]);
  });
  it("offers the short form, keeping a capital", () => {
    expect(of("wordy", "In order to save, firms cut rent due to the fact that it rose.").map((i) => [i.text, i.fix])).toEqual([
      ["In order to", "To"],
      ["due to the fact that", "because"],
    ]);
  });
  it("finds passives, not descriptions", () => {
    expect(of("passive", "The office was quickly closed by the firm.")[0].text).toBe("was quickly closed");
    expect(of("passive", "Workers are interested in it.")).toEqual([]);
  });
  it("spells out contractions, but leaves quotes and possessives alone", () => {
    expect(of("casual", "They don't pay. It’s Chen's view.").map((i) => i.fix)).toEqual(["do not", "It is"]);
    expect(of("casual", "One said “we don't pay” (Chen 3).")).toEqual([]);
  });
  it("asks for a citation on a quote", () => {
    expect(of("uncited", "One study says “costs moved to the worker” in passing.")).toHaveLength(1);
    expect(of("uncited", `One study says “costs moved to the worker” ${CITE}.`)).toEqual([]);
    expect(of("uncited", "One study says “costs moved to the worker” (Chen 12).")).toEqual([]);
    expect(of("uncited", "According to Chen (2023), “costs moved to the worker.”")).toEqual([]);
    expect(of("uncited", "The word “hybrid” is new.")).toEqual([]);
  });
  it("ignores headings and points at the right place", () => {
    const items = revise([{ from: 1, text: "Very big", heading: true }, { from: 11, text: "It is very big." }]);
    expect(items).toEqual([{ kind: "vague", from: 17, to: 21, text: "very" }]);
  });
  it("sums up", () => {
    const st = reviseStats([{ from: 1, text: "One two three. Four five." }]);
    expect(st).toMatchObject({ words: 5, average: 2.5, grade: null });
  });
});
