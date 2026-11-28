import { describe, expect, it } from "vitest";
import type { LlmSettings } from "../core/llm";
import { forgetLlmSettings, setLlmSettings, state, switchProvider, type Provider } from "./state";

const model = (p: Provider) => `default-${p}`;
const openrouter: LlmSettings = { provider: "openrouter", baseUrl: "", model: "m1", apiKey: "secret" };

describe("switching provider", () => {
  it("T29-A2 turning the model off and on keeps the key", () => {
    const memory = new Map<Provider, LlmSettings>();
    const off = switchProvider(openrouter, "none", model, memory);
    expect(off).toEqual({ ...openrouter, provider: "none" });
    expect(switchProvider(off, "openrouter", model, memory)).toEqual(openrouter);
  });

  it("T29-A2 going to another provider and back restores each one", () => {
    const memory = new Map<Provider, LlmSettings>();
    const ollama = switchProvider(openrouter, "ollama", model, memory);
    expect(ollama).toEqual({ provider: "ollama", baseUrl: "", model: "default-ollama", apiKey: "" });
    expect(switchProvider({ ...ollama, model: "qwen" }, "openrouter", model, memory)).toEqual(openrouter);
    expect(switchProvider(openrouter, "ollama", model, memory)).toEqual({ ...ollama, model: "qwen" });
  });

  it("T29-A2 after forgetting, choosing the provider again brings no key back", () => {
    setLlmSettings(openrouter);
    setLlmSettings(switchProvider(state.llm, "ollama", model));
    forgetLlmSettings({ removeItem: () => {} });
    expect(switchProvider(state.llm, "openrouter", model)).toEqual({ provider: "openrouter", baseUrl: "", model: "default-openrouter", apiKey: "" });
  });
});
