import { describe, expect, it } from "vitest";
import { step, type CmdState, type KeyInput } from "./parser";
import { defaultSettings, validateSettings } from "./registry";

const S = defaultSettings();
const run = (keys: (string | KeyInput)[], start: CmdState = { mode: "idle" }, settings = S) => {
  let state = start;
  const effects = [];
  const handled: boolean[] = [];
  for (const k of keys) {
    const r = step(state, typeof k === "string" ? { key: k } : k, settings);
    state = r.state;
    effects.push(...r.effects);
    handled.push(r.handled);
  }
  return { state, effects, handled };
};

describe("command parser", () => {
  it("passes ordinary typing through", () => {
    const r = run(["a", "b", " "]);
    expect(r.state).toEqual({ mode: "idle" });
    expect(r.effects).toEqual([]);
    expect(r.handled).toEqual([false, false, false]);
  });

  it("arms on the trigger without typing it", () => {
    const r = run(["|"]);
    expect(r.state).toEqual({ mode: "armed" });
    expect(r.handled).toEqual([true]);
    expect(r.effects).toEqual([]);
  });

  it("runs a bound letter at once", () => {
    expect(run(["|", "s"]).effects).toEqual([{ type: "run", command: "synonym" }]);
    expect(run(["|", "n"]).effects).toEqual([{ type: "run", command: "next" }]);
    expect(run(["|", ","]).effects).toEqual([{ type: "run", command: "settings" }]);
  });

  it("T T types one literal trigger", () => {
    const r = run(["|", "|"]);
    expect(r.effects).toEqual([{ type: "insert", text: "|" }]);
    expect(r.state.mode).toBe("idle");
  });

  it("Esc and Backspace cancel with nothing typed", () => {
    expect(run(["|", "Escape"]).effects).toEqual([]);
    expect(run(["|", "Backspace"]).effects).toEqual([]);
    expect(run(["|", "Backspace"]).state.mode).toBe("idle");
  });

  it("an unbound character leaves both characters as typed", () => {
    const r = run(["|", "x"]);
    expect(r.effects).toEqual([{ type: "insert", text: "|x" }]);
    expect(r.handled).toEqual([true, true]);
  });

  it("a non-character key keeps the trigger and then acts", () => {
    const r = run(["|", "Enter"]);
    expect(r.effects).toEqual([{ type: "insert", text: "|" }]);
    expect(r.handled).toEqual([true, false]);
  });

  it("Shift alone does not cancel (pipe and > need Shift)", () => {
    const r = run(["|", "Shift", "s"]);
    expect(r.effects).toEqual([{ type: "run", command: "synonym" }]);
  });

  it("> while pending re-runs with intensity", () => {
    const pending: CmdState = { mode: "pending", command: "synonym" };
    const r = run([">"], pending);
    expect(r.effects).toEqual([{ type: "abort" }, { type: "run", command: "synonym", modifier: ">", direct: true }]);
    expect(r.handled).toEqual([true]);
  });

  it("> on a command without modifiers just cancels and types", () => {
    const r = run([">"], { mode: "pending", command: "next" });
    expect(r.effects).toEqual([{ type: "abort" }]);
    expect(r.handled).toEqual([false]);
  });

  it("typing while pending cancels and types the key", () => {
    const r = run([" "], { mode: "pending", command: "synonym" });
    expect(r.effects).toEqual([{ type: "abort" }]);
    expect(r.handled).toEqual([false]);
    expect(r.state.mode).toBe("idle");
  });

  it("picker: number keys accept", () => {
    const picker: CmdState = { mode: "picker", command: "synonym", count: 5, index: 0 };
    expect(run(["2"], picker).effects).toEqual([{ type: "accept", index: 1 }]);
    expect(run(["6"], picker).effects).toEqual([]);
  });

  it("picker: a number past the list does nothing", () => {
    const picker: CmdState = { mode: "picker", command: "next", count: 3, index: 0 };
    const r = run(["4"], picker);
    expect(r.effects).toEqual([]);
    expect(r.state).toEqual(picker);
  });

  it("picker: arrows, Tab and Shift+Tab move the highlight; Enter accepts", () => {
    const picker: CmdState = { mode: "picker", command: "synonym", count: 3, index: 0 };
    expect(run(["ArrowDown", "ArrowDown", "Enter"], picker).effects).toEqual([{ type: "accept", index: 2 }]);
    expect(run(["ArrowUp", "Enter"], picker).effects).toEqual([{ type: "accept", index: 2 }]);
    expect(run(["Tab", { key: "Tab", shift: true }, "Tab", "Enter"], picker).effects).toEqual([{ type: "accept", index: 1 }]);
  });

  it("picker: Esc dismisses; other characters dismiss and are typed", () => {
    const picker: CmdState = { mode: "picker", command: "synonym", count: 3, index: 0 };
    expect(run(["Escape"], picker)).toMatchObject({ effects: [{ type: "close" }], handled: [true] });
    expect(run([" "], picker)).toMatchObject({ effects: [{ type: "close" }], handled: [false] });
  });

  it("picker: < re-runs synonym with lower intensity", () => {
    const picker: CmdState = { mode: "picker", command: "antonym", count: 5, index: 0 };
    const r = run(["<"], picker);
    expect(r.effects).toEqual([{ type: "close" }, { type: "run", command: "antonym", modifier: "<", direct: true }]);
    expect(r.state).toEqual({ mode: "pending", command: "antonym", modifier: "<" });
  });

  it("select: arrows (Shift too) keep waiting while the writer highlights", () => {
    const start: CmdState = { mode: "select", command: "synonym" };
    const r = run([{ key: "ArrowLeft", shift: true }, { key: "ArrowLeft", shift: true, ctrl: true }, "Home", "Shift"], start);
    expect(r.state).toEqual(start);
    expect(r.handled).toEqual([false, false, false, false]);
    expect(r.effects).toEqual([]);
  });

  it("select: > and < set the intensity; Enter runs on the highlight", () => {
    const r = run([">", "Enter"], { mode: "select", command: "synonym" });
    expect(r.effects).toEqual([{ type: "run", command: "synonym", modifier: ">", direct: true }]);
    expect(r.handled).toEqual([true, true]);
  });

  it("select: Esc cancels; typing gives up and is typed", () => {
    expect(run(["Escape"], { mode: "select", command: "antonym" })).toMatchObject({ state: { mode: "idle" }, handled: [true] });
    expect(run(["x"], { mode: "select", command: "antonym" })).toMatchObject({ state: { mode: "idle" }, handled: [false], effects: [] });
  });

  it("Ctrl+Z in the picker dismisses and lets undo through", () => {
    const picker: CmdState = { mode: "picker", command: "synonym", count: 3, index: 0 };
    expect(run([{ key: "z", ctrl: true }], picker)).toMatchObject({ effects: [{ type: "close" }], handled: [false] });
  });

  it("follows a remapped trigger and keys", () => {
    const settings = { ...S, trigger: "\\", keys: { ...S.keys, synonym: "y" } };
    expect(run(["|"], { mode: "idle" }, settings).state.mode).toBe("idle");
    expect(run(["\\", "y"], { mode: "idle" }, settings).effects).toEqual([{ type: "run", command: "synonym" }]);
    expect(run(["\\", "s"], { mode: "idle" }, settings).effects).toEqual([{ type: "insert", text: "\\s" }]);
  });
});

describe("settings validation", () => {
  it("accepts the defaults", () => expect(validateSettings(S)).toBeNull());
  it("rejects a letter trigger", () => expect(validateSettings({ ...S, trigger: "q" })).toMatch(/letter/));
  it("rejects > or < as the trigger", () => expect(validateSettings({ ...S, trigger: ">" })).toMatch(/intensity/));
  it("rejects duplicate keys", () =>
    expect(validateSettings({ ...S, keys: { ...S.keys, antonym: "s" } })).toMatch(/both/));
  it("rejects a key equal to the trigger", () =>
    expect(validateSettings({ ...S, keys: { ...S.keys, next: "|" } })).toMatch(/trigger/));
});
