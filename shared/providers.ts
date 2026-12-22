// The AI providers Inkling can use, and the models offered for each. Checked
// against each provider's documentation in December 2026; any other model id
// can be typed in, so a list that has gone out of date still works.

import { TASKS, type AiTask } from "./api";

export type ProviderId = "anthropic" | "openai" | "gemini" | "xai" | "mistral" | "deepseek" | "openrouter" | "custom";
export type ModelChoice = { id: string; label: string; note: string };

export type Provider = {
  id: ProviderId;
  label: string;
  /** Who gets the text, in a sentence: "sent only to …". */
  company: string;
  /** How requests are written: Anthropic's own, OpenAI's Responses, or the Chat Completions most others copy. */
  wire: "anthropic" | "responses" | "chat";
  /** Without a slash at the end. Empty for "custom", where the writer gives it. */
  base: string;
  /** Where to get a key. */
  keys: string;
  /** What a key starts with, for the box. */
  starts?: string;
  /** Read when no key is saved. */
  env?: string;
  /** Scanned PDFs can be sent as they are. Pictures can everywhere, if the model takes them. */
  pdf: boolean;
  models: ModelChoice[];
  /** The defaults: for a word in 2 s, for quick help, and for reading and chat. */
  defaults: { quick: string; fast: string; deep: string };
};

export const PROVIDERS: Provider[] = [
  {
    id: "anthropic",
    label: "Anthropic (Claude)",
    company: "Anthropic",
    wire: "anthropic",
    base: "https://api.anthropic.com",
    keys: "https://platform.claude.com/settings/keys",
    starts: "sk-ant-",
    env: "ANTHROPIC_API_KEY",
    pdf: true,
    models: [
      { id: "claude-haiku-5-5", label: "Claude Haiku 5.5", note: "fastest, cheapest" },
      { id: "claude-sonnet-5-5", label: "Claude Sonnet 5.5", note: "quick answers, no thinking first" },
      { id: "claude-sonnet-5-6", label: "Claude Sonnet 5.6", note: "newest Sonnet; thinks first" },
      { id: "claude-opus-5-6", label: "Claude Opus 5.6", note: "newest Opus; smarter, costs more" },
      { id: "claude-opus-5-5", label: "Claude Opus 5.5", note: "the earlier Opus" },
      { id: "claude-fable-5-2", label: "Claude Fable 5.2", note: "most capable, slowest, costs the most" },
    ],
    defaults: { quick: "claude-haiku-5-5", fast: "claude-sonnet-5-5", deep: "claude-sonnet-5-6" },
  },
  {
    id: "openai",
    label: "OpenAI (GPT)",
    company: "OpenAI",
    wire: "responses",
    base: "https://api.openai.com/v1",
    keys: "https://platform.openai.com/api-keys",
    starts: "sk-",
    env: "OPENAI_API_KEY",
    pdf: true,
    models: [
      { id: "gpt-6-luna", label: "GPT-6 Luna", note: "fastest, cheapest" },
      { id: "gpt-6.1-terra", label: "GPT-6.1 Terra", note: "quick, a little smarter" },
      { id: "gpt-6.2-sol", label: "GPT-6.2 Sol", note: "balanced; thinks first" },
      { id: "gpt-6.3-astra", label: "GPT-6.3 Astra", note: "most capable, costs the most" },
    ],
    defaults: { quick: "gpt-6-luna", fast: "gpt-6.1-terra", deep: "gpt-6.2-sol" },
  },
  {
    id: "gemini",
    label: "Google (Gemini)",
    company: "Google",
    wire: "chat",
    base: "https://generativelanguage.googleapis.com/v1beta/openai",
    keys: "https://aistudio.google.com/apikey",
    env: "GEMINI_API_KEY",
    pdf: false,
    models: [
      { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite", note: "fastest, cheapest" },
      { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash", note: "quick and capable" },
      { id: "gemini-4-neon", label: "Gemini 4 Neon", note: "smarter, costs more" },
      { id: "gemini-4-carbon", label: "Gemini 4 Carbon", note: "most capable; not on the free tier" },
    ],
    defaults: { quick: "gemini-3.5-flash-lite", fast: "gemini-3.5-flash-lite", deep: "gemini-3.8-flash" },
  },
  {
    id: "xai",
    label: "xAI (Grok)",
    company: "xAI",
    wire: "responses",
    base: "https://api.x.ai/v1",
    keys: "https://console.x.ai",
    starts: "xai-",
    env: "XAI_API_KEY",
    pdf: false,
    models: [
      { id: "grok-4.3", label: "Grok 4.3", note: "cheaper, and can answer without thinking first" },
      { id: "grok-4.7", label: "Grok 4.7", note: "most capable; thinks first" },
    ],
    defaults: { quick: "grok-4.3", fast: "grok-4.3", deep: "grok-4.7" },
  },
  {
    id: "mistral",
    label: "Mistral",
    company: "Mistral",
    wire: "chat",
    base: "https://api.mistral.ai/v1",
    keys: "https://console.mistral.ai/api-keys",
    env: "MISTRAL_API_KEY",
    pdf: false,
    models: [
      { id: "mistral-small-latest", label: "Mistral Small", note: "quick, cheap" },
      { id: "mistral-large-latest", label: "Mistral Large", note: "most capable; thinks first" },
    ],
    defaults: { quick: "mistral-small-latest", fast: "mistral-small-latest", deep: "mistral-large-latest" },
  },
  {
    id: "deepseek",
    label: "DeepSeek",
    company: "DeepSeek",
    wire: "chat",
    base: "https://api.deepseek.com",
    keys: "https://platform.deepseek.com/api_keys",
    starts: "sk-",
    env: "DEEPSEEK_API_KEY",
    pdf: false,
    models: [
      { id: "deepseek-flash", label: "DeepSeek Flash", note: "quick, cheap, reads pictures" },
      { id: "deepseek-v4-pro", label: "DeepSeek V4 Pro", note: "costs more; text only" },
    ],
    defaults: { quick: "deepseek-flash", fast: "deepseek-flash", deep: "deepseek-flash" },
  },
  {
    id: "openrouter",
    label: "OpenRouter (many models, one key)",
    company: "OpenRouter and the company whose model you pick",
    wire: "chat",
    base: "https://openrouter.ai/api/v1",
    keys: "https://openrouter.ai/settings/keys",
    starts: "sk-or-",
    env: "OPENROUTER_API_KEY",
    pdf: true,
    models: [
      { id: "~anthropic/claude-haiku-latest", label: "Claude Haiku (newest)", note: "fast, cheap" },
      { id: "~anthropic/claude-sonnet-latest", label: "Claude Sonnet (newest)", note: "thinks first" },
      { id: "~anthropic/claude-opus-latest", label: "Claude Opus (newest)", note: "smarter, costs more" },
      { id: "~openai/gpt-luna-latest", label: "GPT Luna (newest)", note: "fast, cheap" },
      { id: "~openai/gpt-sol-latest", label: "GPT Sol (newest)", note: "balanced" },
      { id: "~google/gemini-flash-latest", label: "Gemini Flash (newest)", note: "quick and capable" },
      { id: "~x-ai/grok-latest", label: "Grok (newest)", note: "thinks first" },
      { id: "~deepseek/deepseek-flash-latest", label: "DeepSeek Flash (newest)", note: "cheap" },
    ],
    defaults: { quick: "~anthropic/claude-haiku-latest", fast: "~anthropic/claude-haiku-latest", deep: "~anthropic/claude-sonnet-latest" },
  },
  {
    id: "custom",
    label: "Another one, or a model on this computer",
    company: "the address you gave",
    wire: "chat",
    base: "",
    keys: "",
    pdf: false,
    models: [],
    defaults: { quick: "", fast: "", deep: "" },
  },
];

export const PROVIDER_BY_ID = Object.fromEntries(PROVIDERS.map((p) => [p.id, p])) as Record<ProviderId, Provider>;
export const isProvider = (id: unknown): id is ProviderId => typeof id === "string" && Object.hasOwn(PROVIDER_BY_ID, id);

const DEPTH: Record<AiTask, keyof Provider["defaults"]> = {
  synonym: "quick",
  rephrase: "fast",
  opener: "fast",
  next: "fast",
  proofread: "fast",
  coverage: "fast",
  setup: "deep",
  source: "deep",
  chat: "deep",
  inky: "fast",
};
export const defaultModel = (p: ProviderId, task: AiTask): string => PROVIDER_BY_ID[p].defaults[DEPTH[task]];
export const defaultModels = (p: ProviderId): Record<AiTask, string> => Object.fromEntries(TASKS.map((t) => [t.id, defaultModel(p, t.id)])) as Record<AiTask, string>;

export type Effort = "off" | "low" | "medium" | "high";

/**
 * The fields that set how much a model thinks first, by provider and model.
 * Each takes different values and refuses the others. "off" is the least a
 * model allows. A model that isn't known here may still refuse them; the
 * request is then sent again without (server/wire.ts).
 */
export function thinking(provider: ProviderId, model: string, want: Effort): { fields: Record<string, unknown>; off: boolean } {
  const least = (canStop: boolean, none = "none") => (want === "off" ? (canStop ? none : "low") : want);
  switch (provider) {
    case "openai": {
      const effort = least(/luna|terra/.test(model));
      return { fields: { reasoning: { effort } }, off: effort === "none" };
    }
    case "xai": {
      const old = /grok-4\.(3|20)/.test(model);
      const effort = old && want === "high" ? "medium" : least(old);
      return { fields: { reasoning: { effort } }, off: effort === "none" };
    }
    case "gemini": {
      const effort = least(/lite|3\.5-flash|helium/.test(model), "minimal");
      return { fields: { reasoning_effort: effort }, off: false };
    }
    case "mistral": {
      if (/large/.test(model)) return { fields: { reasoning_effort: least(false) }, off: false };
      if (!/small|medium/.test(model)) return { fields: {}, off: true };
      const off = want === "off" || want === "low";
      return { fields: { reasoning_effort: off ? "none" : "high" }, off };
    }
    case "deepseek":
      if (want === "off") return { fields: { thinking: { type: "disabled" } }, off: true };
      return { fields: { reasoning_effort: want === "low" ? "low" : "high" }, off: false };
    case "openrouter": {
      const effort = least(/haiku|luna|terra|deepseek|grok-4\.3|mini/.test(model));
      return { fields: { reasoning: { effort } }, off: effort === "none" };
    }
    default:
      return { fields: {}, off: false };
  }
}
