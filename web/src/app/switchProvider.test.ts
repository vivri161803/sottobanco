import { describe, expect, it } from "vitest";
import { loadLlmSettings, saveLlmSettings, type LlmSettings } from "../core/llm";
import { forgetLlmSettings, setLlmSettings, state, switchProvider, type Provider } from "./state";

const model = (p: Provider) => `default-${p}`;
const openrouter: LlmSettings = { provider: "openrouter", baseUrl: "", model: "m1", apiKey: "secret" };
const fields = (s: LlmSettings) => ({ provider: s.provider, baseUrl: s.baseUrl, model: s.model, apiKey: s.apiKey });

const memory = () => {
  const data = new Map<string, string>();
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
};

describe("switching provider", () => {
  it("T29-A2 turning the model off and on keeps the key", () => {
    const off = switchProvider(openrouter, "none", model);
    expect(off.provider).toBe("none");
    expect(fields(switchProvider(off, "openrouter", model))).toEqual(fields(openrouter));
  });

  it("T29-A2 going to another provider and back restores each one", () => {
    const ollama = switchProvider(openrouter, "ollama", model);
    expect(fields(ollama)).toEqual({ provider: "ollama", baseUrl: "", model: "default-ollama", apiKey: "" });
    const back = switchProvider({ ...ollama, model: "qwen" }, "openrouter", model);
    expect(fields(back)).toEqual(fields(openrouter));
    expect(fields(switchProvider(back, "ollama", model))).toEqual({ provider: "ollama", baseUrl: "", model: "qwen", apiKey: "" });
  });

  it("T29-A2 after a reload with the model off, turning it on brings the key back", () => {
    const storage = memory();
    saveLlmSettings(storage, switchProvider(openrouter, "none", model));
    const reloaded = loadLlmSettings(storage);
    expect(reloaded.provider).toBe("none");
    expect(fields(switchProvider(reloaded, "openrouter", model))).toEqual(fields(openrouter));
  });

  it("T29-A2 each provider keeps its own fields across a reload", () => {
    const storage = memory();
    const custom = { ...switchProvider(openrouter, "openai-compatible", model), baseUrl: "https://api.example.com/v1", apiKey: "k2" };
    saveLlmSettings(storage, custom);
    const reloaded = loadLlmSettings(storage);
    expect(fields(reloaded)).toEqual(fields(custom));
    expect(fields(switchProvider(reloaded, "openrouter", model))).toEqual(fields(openrouter));
  });

  it("T29-A2 after forgetting, choosing the provider again brings no key back", () => {
    setLlmSettings(openrouter);
    setLlmSettings(switchProvider(state.llm, "ollama", model));
    forgetLlmSettings({ removeItem: () => {} });
    expect(fields(switchProvider(state.llm, "openrouter", model))).toEqual({ provider: "openrouter", baseUrl: "", model: "default-openrouter", apiKey: "" });
  });

  it("T29-A2 the active provider's key lives only in the active fields", () => {
    const back = switchProvider(switchProvider(openrouter, "ollama", model), "openrouter", model);
    expect(back.saved?.openrouter).toBeUndefined();
    expect(back.saved?.ollama).toBeDefined();
  });
});
