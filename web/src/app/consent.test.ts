import { describe, expect, it } from "vitest";
import { CONSENT_KEY, loadConsent, needsConsent, privacyState, runUsesLlm, saveConsent } from "./state";

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    data,
  };
};

const remote = { provider: "openai-compatible", baseUrl: "https://api.example.com/v1" } as never;
const localhost = { provider: "openai-compatible", baseUrl: "http://localhost:8080/v1" } as never;
const openrouter = { provider: "openrouter", baseUrl: "" } as never;

describe("T32 stato privacy", () => {
  it("T32-A1 endpoint remoto poi locale", () => {
    expect(privacyState(remote)).toBe("remote");
    expect(privacyState(localhost)).toBe("local-llm");
  });

  it("T32-A1 ollama e webllm locali, nessun provider sul dispositivo", () => {
    expect(privacyState({ provider: "ollama", baseUrl: "" } as never)).toBe("local-llm");
    expect(privacyState({ provider: "webllm", baseUrl: "" } as never)).toBe("local-llm");
    expect(privacyState({ provider: "none", baseUrl: "" } as never)).toBe("device");
  });
});

describe("T32 consenso prima delle chiamate", () => {
  it("T32-A2 runUsesLlm per algoritmo e provider", () => {
    expect(runUsesLlm("pixie", "openrouter")).toBe(true);
    expect(runUsesLlm("pixie", "none")).toBe(false);
    expect(runUsesLlm("tog", "openrouter")).toBe(true);
    expect(runUsesLlm("both", "openrouter")).toBe(true);
  });

  it("T32-A2 OpenRouter senza consenso chiede il dialog per Pixie con explainer e per ToG", () => {
    expect(needsConsent(openrouter, null, runUsesLlm("pixie", "openrouter"))).toBe(true);
    expect(needsConsent(openrouter, null, runUsesLlm("tog", "openrouter"))).toBe(true);
    expect(needsConsent(openrouter, null, runUsesLlm("both", "openrouter"))).toBe(true);
  });

  it("T32-A2 Use Pixie only non fa chiamate e non chiede consenso", () => {
    expect(runUsesLlm("pixie", "none")).toBe(false);
    expect(needsConsent(openrouter, null, false)).toBe(false);
    expect(needsConsent({ provider: "none", baseUrl: "" } as never, null, runUsesLlm("pixie", "none"))).toBe(false);
  });

  it("T32-A2 provider locali non chiedono consenso", () => {
    expect(needsConsent({ provider: "ollama", baseUrl: "" } as never, null, true)).toBe(false);
    expect(needsConsent({ provider: "webllm", baseUrl: "" } as never, null, true)).toBe(false);
    expect(needsConsent(localhost, null, true)).toBe(false);
  });

  it("T32-A3 il consenso salvato vale per il provider e si rilegge", () => {
    const storage = memory();
    const saved = saveConsent(storage, "openrouter", () => "2026-01-02T03:04:05.000Z");
    expect(saved.provider).toBe("openrouter");
    expect(saved.accepted_at).toBe("2026-01-02T03:04:05.000Z");
    expect(JSON.parse(storage.data.get(CONSENT_KEY) as string)).toEqual({
      accepted_at: "2026-01-02T03:04:05.000Z",
      provider: "openrouter",
    });
    expect(loadConsent(storage)).toEqual(saved);
    expect(CONSENT_KEY).toBe("sottobanco.consent");
  });

  it("T32-A3 passando a un endpoint remoto il dialog si riapre", () => {
    const storage = memory();
    saveConsent(storage, "openrouter");
    const consent = loadConsent(storage);
    expect(needsConsent(openrouter, consent, true)).toBe(false);
    expect(needsConsent(remote, consent, true)).toBe(true);
    expect(needsConsent(localhost, consent, true)).toBe(false);
  });

  it("T32-A3 consenso mancante o illeggibile", () => {
    expect(loadConsent(memory())).toBeNull();
    const broken = { getItem: () => "{non json" };
    expect(loadConsent(broken)).toBeNull();
    const throwing = { getItem: () => { throw new Error("no storage"); } };
    expect(loadConsent(throwing)).toBeNull();
  });
});
