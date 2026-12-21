import { describe, expect, it } from "vitest";
import { placeIssues, realWords, type RawProof } from "./proofread";

const raw = (wrong: string, fix: string, before = "", p = 1): RawProof => ({ p, wrong, before, fix, why: "why", sure: true });
const run = (text: string, ...r: RawProof[]) => placeIssues([text], r).map((i) => `${text.slice(0, i.start)}[${text.slice(i.start, i.end)}>${i.fix}]${text.slice(i.end)}`);

describe("placing the AI's fixes", () => {
  it("finds the words, and marks only what changes", () => {
    expect(run("The costs was high.", raw("costs was", "costs were", "The "))).toEqual(["The costs [was>were] high."]);
    expect(run("There were less workers here.", raw("less workers", "fewer workers"))).toEqual(["There were [less>fewer] workers here."]);
    expect(run("It was a apple.", raw("a apple", "an apple"))).toEqual(["It was [a>an] apple."]);
    expect(run("It was a very the good day.", raw("the", "", "very "))).toEqual(["It was a very [the >]good day."]);
    expect(run("They could of gone.", raw("could of", "could have"))).toEqual(["They could [of>have] gone."]);
  });
  it("needs to know which one, when a word comes twice", () => {
    expect(run("It was. It was.", raw("was", "is"))).toEqual([]);
    expect(run("It was. It was.", raw("was", "is", ". It "))).toEqual(["It was. It [is>is]".replace("[is>is]", "[was>is]") + "."]);
  });
  it("never touches quotations or citations", () => {
    expect(run('He "were sad" there', raw("were", "was"))).toEqual([]);
    expect(run("He said “they was here” and left", raw("was", "were"))).toEqual([]);
    expect(run("So it goes (Shelly 222).", raw("Shelly", "Shelley"))).toEqual([]);
  });
  it("drops rewrites, made-up words and parts of words", () => {
    expect(run("Costs fell.", raw("fell", "declined sharply over the whole of the period"))).toEqual([]);
    expect(run("Costs fell.", raw("rose", "fell"))).toEqual([]);
    expect(run("Another one.", raw("other", "others"))).toEqual([]);
    expect(run("Costs fell.", raw("fell", "fell"), raw("fell", "x", "", 9))).toEqual([]);
  });
});

describe("words for the dictionary", () => {
  it("takes only words that were asked about, in the case the answer gives", () => {
    expect(realWords(["Heteroglossia", "Riggan", "recieved"], ["heteroglossia", " Riggan ", "Riggan", "received", "and"])).toEqual(["heteroglossia", "Riggan"]);
  });
});
