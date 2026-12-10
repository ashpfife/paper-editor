import { describe, expect, it } from "vitest";
import { filterRephrase } from "./rules";

describe("filterRephrase", () => {
  const target = "have made the decision to cut";

  it("keeps good rewordings in order, dropping the original and repeats", () => {
    expect(
      filterRephrase(["have chosen to cut", "Have made the decision to cut", "have chosen to cut", "are cutting"], target),
    ).toEqual(["have chosen to cut", "are cutting"]);
  });

  it("strips wrapping quotes and a full stop the highlight didn't have", () => {
    expect(filterRephrase(['"have decided to cut."', "have cut."], target)).toEqual(["have decided to cut", "have cut"]);
  });

  it("drops options much longer than the highlight", () => {
    const long = "have, after a great deal of careful and lengthy deliberation, finally decided to cut";
    expect(filterRephrase([long, "have cut"], target)).toEqual(["have cut"]);
  });

  it("keeps at most five", () => {
    expect(filterRephrase(["a b", "c d", "e f", "g h", "i j", "k l"], target)).toHaveLength(5);
  });
});
