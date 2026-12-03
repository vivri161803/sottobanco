import { describe, expect, it } from "vitest";
import { CONSENT_KEY, forgetConsent, loadConsent, needsConsent, saveConsent, state } from "../app/state";
import { withdrawConsentView } from "./settings";

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    data,
  };
};

const openrouter = { provider: "openrouter", baseUrl: "" } as never;
const custom = { provider: "openai-compatible", baseUrl: "https://api.example.com/v1" } as never;
const localCustom = { provider: "openai-compatible", baseUrl: "http://localhost:8080/v1" } as never;
const consent = { accepted_at: "2026-03-04T10:00:00.000Z", provider: "openrouter" } as never;

describe("T58 ritiro del consenso", () => {
  it("T58-A1 la sezione nomina il servizio e la data e offre Withdraw consent", () => {
    const view = withdrawConsentView(consent, openrouter);
    expect(view).not.toBeNull();
    expect(view!.text).toContain("OpenRouter");
    expect(view!.text).toContain("2026");
    expect(view!.button).toBe("Withdraw consent");
  });

  it("T58-A1 per un endpoint personalizzato il servizio e Custom endpoint", () => {
    const view = withdrawConsentView({ accepted_at: "2026-03-04T10:00:00.000Z", provider: "openai-compatible" } as never, custom);
    expect(view!.text).toContain("Custom endpoint");
    expect(view!.button).toBe("Withdraw consent");
  });

  it("T58-A2 il ritiro toglie la chiave da localStorage e dallo stato", () => {
    const storage = memory();
    state.consent = saveConsent(storage, "openrouter", () => "2026-03-04T10:00:00.000Z");
    expect(storage.data.has(CONSENT_KEY)).toBe(true);
    forgetConsent(storage);
    expect(storage.data.has(CONSENT_KEY)).toBe(false);
    expect(loadConsent(storage)).toBeNull();
    expect(state.consent).toBeNull();
  });

  it("T58-A2 dopo il ritiro il prossimo run remoto richiede di nuovo il dialog", () => {
    const storage = memory();
    state.consent = saveConsent(storage, "openrouter");
    expect(needsConsent(openrouter, state.consent, true)).toBe(false);
    forgetConsent(storage);
    expect(needsConsent(openrouter, state.consent, true)).toBe(true);
  });

  it("T58-A3 senza consenso salvato il pulsante non c'e", () => {
    expect(withdrawConsentView(null, openrouter)).toBeNull();
  });

  it("T58-A3 con provider non remoto il pulsante non c'e", () => {
    expect(withdrawConsentView(consent, { provider: "ollama", baseUrl: "" } as never)).toBeNull();
    expect(withdrawConsentView(consent, { provider: "none", baseUrl: "" } as never)).toBeNull();
    expect(withdrawConsentView({ accepted_at: "2026-03-04T10:00:00.000Z", provider: "openai-compatible" } as never, localCustom)).toBeNull();
  });
});
