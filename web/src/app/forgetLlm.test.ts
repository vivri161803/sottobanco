import { describe, expect, it } from "vitest";
import { LLM_SETTINGS_KEY } from "../core/llm";
import { forgetLlmSettings, setLlmSettings, state } from "./state";

describe("forget the model settings", () => {
  it("T29-A2 forgetting removes the key from the state and from storage", () => {
    setLlmSettings({ provider: "openrouter", baseUrl: "", model: "m", apiKey: "secret" });
    const removed: string[] = [];
    forgetLlmSettings({ removeItem: (k: string) => { removed.push(k); } });
    expect(removed).toEqual([LLM_SETTINGS_KEY]);
    expect(state.llm).toEqual({ provider: "none", baseUrl: "", model: "", apiKey: "" });
  });
});
