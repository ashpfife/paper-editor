import { describe, expect, it } from "vitest";
import { thinkingOff } from "./llm";
import { cleanBase } from "./config";
import { defaultModels, PROVIDER_BY_ID, PROVIDERS, thinking } from "../shared/providers";

describe("turning thinking off", () => {
  it("sends each Claude model only what it accepts", () => {
    const got = Object.fromEntries(PROVIDER_BY_ID.anthropic.models.map((m) => [m.id, thinkingOff(m.id)?.type]));
    expect(got).toEqual({
      "claude-haiku-5-5": "disabled",
      "claude-sonnet-5-5": "between_tools",
      "claude-sonnet-5-6": undefined,
      "claude-opus-5-6": undefined,
      "claude-opus-5-5": undefined,
      "claude-fable-5-2": undefined,
    });
    for (const old of ["claude-opus-5", "claude-sonnet-5", "claude-opus-4-8", "claude-sonnet-4-6", "claude-haiku-4-5"]) expect(thinkingOff(old)?.type).toBe("disabled");
    expect(thinkingOff("claude-something-new")).toBeUndefined();
  });
  it("asks the others for the least each allows", () => {
    const off = (p: Parameters<typeof thinking>[0], m: string) => thinking(p, m, "off").fields;
    expect(off("openai", "gpt-6-luna")).toEqual({ reasoning: { effort: "none" } });
    expect(off("openai", "gpt-6.3-astra")).toEqual({ reasoning: { effort: "low" } });
    expect(off("xai", "grok-4.7")).toEqual({ reasoning: { effort: "low" } });
    expect(off("gemini", "gemini-3.5-flash-lite")).toEqual({ reasoning_effort: "minimal" });
    expect(off("gemini", "gemini-3.8-flash")).toEqual({ reasoning_effort: "low" });
    expect(off("deepseek", "deepseek-flash")).toEqual({ thinking: { type: "disabled" } });
    expect(off("custom", "llama")).toEqual({});
  });
});

it("every provider's defaults are in its list", () => {
  for (const p of PROVIDERS.filter((x) => x.id !== "custom")) for (const m of Object.values(defaultModels(p.id))) expect(p.models.map((x) => x.id)).toContain(m);
});

it("tidies an address, and refuses what isn't one", () => {
  expect(cleanBase(" http://localhost:11434/v1/ ")).toBe("http://localhost:11434/v1");
  expect(cleanBase("https://x.example/v1/chat/completions")).toBe("https://x.example/v1");
  for (const bad of ["localhost", "file:///c:/x", "javascript:alert(1)", "https://user:pass@x.example/v1", ""]) expect(cleanBase(bad)).toBeNull();
});
