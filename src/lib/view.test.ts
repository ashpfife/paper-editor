import { describe, expect, it } from "vitest";
import { DEFAULT_VIEW, dragPage, fitWidth, MAIN_MIN, normalizeView, stepText, stepZoom } from "./view";
import { nextIndent } from "../editor/indent";

describe("view", () => {
  it("steps zoom through the list and stops at the ends", () => {
    expect(stepZoom(1, 1)).toBe(1.1);
    expect(stepZoom(1, -1)).toBe(0.9);
    expect(stepZoom(1.2, 1)).toBe(1.25);
    expect(stepZoom(2, 1)).toBe(2);
    expect(stepZoom(0.5, -1)).toBe(0.5);
  });

  it("keeps text size in range", () => {
    expect(stepText(19, 1)).toBe(20);
    expect(stepText(32, 1)).toBe(32);
    expect(stepText(13, -1)).toBe(13);
  });

  it("repairs a stored view", () => {
    expect(normalizeView(null)).toEqual(DEFAULT_VIEW);
    expect(normalizeView({ zoom: 9, textSize: "x", chatWidth: 10, panelWidth: 5000, indentAll: true })).toEqual({
      ...DEFAULT_VIEW,
      zoom: 2,
      textSize: DEFAULT_VIEW.textSize,
      chatWidth: 260,
      panelWidth: 600,
      pageWidth: DEFAULT_VIEW.pageWidth,
      indentAll: true,
    });
  });

  it("drags the page edges symmetrically, scaled by zoom", () => {
    expect(dragPage(665, 50, "right", 1)).toBe(765);
    expect(dragPage(665, 50, "left", 1)).toBe(565);
    expect(dragPage(665, 50, "right", 2)).toBe(715);
    expect(dragPage(665, -1000, "right", 1)).toBe(320);
  });

  it("leaves the page its room when a side is dragged wide", () => {
    expect(fitWidth("chat", 500, 1600, 280)).toBe(500);
    expect(fitWidth("chat", 900, 1600, 280)).toBe(760);
    expect(fitWidth("panel", 600, 1200, 360)).toBe(1200 - 360 - MAIN_MIN);
    expect(fitWidth("panel", 50, 1200, 0)).toBe(200);
  });
});

describe("nextIndent", () => {
  const none = { firstLine: false, indent: 0 };
  it("indents the first line, then the whole paragraph", () => {
    const a = nextIndent(none, 1, false);
    expect(a).toEqual({ firstLine: true, indent: 0 });
    expect(nextIndent(a, 1, false)).toEqual({ firstLine: true, indent: 1 });
    expect(nextIndent({ firstLine: true, indent: 4 }, 1, false).indent).toBe(4);
  });
  it("Shift+Tab undoes in reverse", () => {
    expect(nextIndent({ firstLine: true, indent: 1 }, -1, false)).toEqual({ firstLine: true, indent: 0 });
    expect(nextIndent({ firstLine: true, indent: 0 }, -1, false)).toEqual(none);
  });
  it("skips the first-line step when every paragraph is indented already", () => {
    expect(nextIndent(none, 1, true)).toEqual({ firstLine: false, indent: 1 });
  });

  it("keeps known appearance choices and drops unknown ones", () => {
    const v = normalizeView({ theme: "dark", font: "times", spacing: "double", sheet: false, toolbar: false });
    expect(v).toMatchObject({ theme: "dark", font: "times", spacing: "double", sheet: false, toolbar: false });
    const bad = normalizeView({ theme: "purple", font: "comic", spacing: 3, sheet: "yes" });
    expect(bad).toMatchObject({ theme: "system", font: "book", spacing: "comfortable", sheet: true, toolbar: true });
  });
});
