import { describe, expect, it } from "vitest";
import * as onboarding from "./onboarding";

type Fields = { url: string; key: string; model: string };
type Start = { enabled: boolean; hint: string };
const api = onboarding as unknown as {
  onboardingStartState: (provider: string, fields: Fields) => Start;
  buildOnboardingLlmSettings: (provider: string, fields: Fields) => Record<string, unknown>;
};
const f = (o: Partial<Fields> = {}): Fields => ({ url: "", key: "", model: "", ...o });

describe("T59-A1 Start con Custom endpoint", () => {
  it.each(["", "   ", "api.example.com/v1", "ftp://x.org", "localhost:8080"])(
    "T59-A1 URL %j disabilita Start e spiega cosa manca",
    (url) => {
      const s = api.onboardingStartState("openai-compatible", f({ url }));
      expect(s.enabled).toBe(false);
      expect(s.hint.trim().length).toBeGreaterThan(0);
    },
  );

  it.each(["http://localhost:8080/v1", "https://api.example.com/v1"])(
    "T59-A1 URL %j abilita Start senza avviso",
    (url) => {
      const s = api.onboardingStartState("openai-compatible", f({ url }));
      expect(s.enabled).toBe(true);
      expect(s.hint).toBe("");
    },
  );
});

describe("T59-A2 campo modello", () => {
  it("T59-A2 il modello scritto finisce nelle impostazioni salvate", () => {
    const s = api.buildOnboardingLlmSettings(
      "openai-compatible",
      f({ url: "https://api.example.com/v1", key: "k1", model: "my-model" }),
    );
    expect(s).toMatchObject({
      provider: "openai-compatible",
      baseUrl: "https://api.example.com/v1",
      model: "my-model",
      apiKey: "k1",
    });
  });

  it("T59-A2 il modello e facoltativo: vuoto abilita Start e salva stringa vuota", () => {
    const fields = f({ url: "https://api.example.com/v1" });
    expect(api.onboardingStartState("openai-compatible", fields).enabled).toBe(true);
    expect(api.buildOnboardingLlmSettings("openai-compatible", fields).model).toBe("");
  });

  it("T59-A2 il markup del passo contiene il campo del modello", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync(new URL("./onboarding.ts", import.meta.url), "utf8");
    expect(src).toContain("onb-model");
  });
});

describe("T59-A3 altri provider invariati", () => {
  it.each(["openrouter", "ollama", "none"])("T59-A3 %s: Start abilitato con campi vuoti", (p) => {
    const s = api.onboardingStartState(p, f());
    expect(s.enabled).toBe(true);
    expect(s.hint).toBe("");
  });

  it("T59-A3 OpenRouter salva il modello predefinito", () => {
    expect(api.buildOnboardingLlmSettings("openrouter", f({ key: "sk" }))).toMatchObject({
      provider: "openrouter", baseUrl: "", model: "google/gemma-4-31b-it", apiKey: "sk",
    });
  });

  it("T59-A3 Ollama salva il modello predefinito", () => {
    expect(api.buildOnboardingLlmSettings("ollama", f())).toMatchObject({
      provider: "ollama", model: "qwen2.5:7b-instruct",
    });
  });

  it("T59-A3 nessuno salva modello vuoto", () => {
    expect(api.buildOnboardingLlmSettings("none", f())).toMatchObject({ provider: "none", model: "" });
  });
});
