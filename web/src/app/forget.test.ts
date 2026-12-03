import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { memStorage } from "../test/memStorage";
import { LLM_SETTINGS_KEY } from "../core/llm";
import { importSnapshot, type Execute, type Rows } from "../core/relateImport";
import { createRelateService } from "../core/relateService";
import { createUserStore } from "../core/userStore";
import { exportFile } from "./exportData";
import { forgetEverything } from "./forget";
import { CONSENT_KEY, setLlmSettings, state } from "./state";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

const noop = () => {};

function setup() {
  const db = new RelateDb();
  const execute: Execute = (cypher, params) => {
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as { rows?: Rows; error?: string };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
  importSnapshot(execute, fixtureSnapshot());
  const service = createRelateService({
    acquireLock: async () => true,
    openStore: async () => execute,
    loadSnapshot: async () => fixtureSnapshot(),
    backup: memStorage(),
  });
  const relate = { request: (type: string, payload: unknown) => service.handle(type, payload, noop) as Promise<never> };
  return { execute, relate };
}

function fakeStorage(initial: Record<string, string>) {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
    removeItem: (k: string) => void items.delete(k),
  };
}

describe("T45 pulsanti Esporta e Dimentica tutto", () => {
  it("T45-A1 Esporta produce un file JSON sottobanco-export-v1 senza la chiave LLM", async () => {
    const { execute, relate } = setup();
    const store = createUserStore({ request: async (_t, p) => execute(p.cypher, p.params) });
    await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
    await store.addToLibrary("OL1W", "onboarding");
    setLlmSettings({ provider: "openrouter", baseUrl: "", model: "m", apiKey: "sk-secret" });
    const file = await exportFile(relate);
    expect(file.name).toMatch(/^sottobanco-export.*\.json$/);
    expect(file.type).toBe("application/json");
    const parsed = JSON.parse(file.text);
    expect(parsed.format).toBe("sottobanco-export-v1");
    expect(parsed.library).toHaveLength(1);
    expect(file.text).not.toContain("sk-secret");
  });

  it("T45-A2 Dimentica tutto cancella impostazioni LLM e consenso e svuota lo store utente", async () => {
    const { execute, relate } = setup();
    const store = createUserStore({ request: async (_t, p) => execute(p.cypher, p.params) });
    await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
    await store.addToLibrary("OL1W", "onboarding");
    const storage = fakeStorage({ [LLM_SETTINGS_KEY]: "{\"apiKey\":\"sk-secret\"}", [CONSENT_KEY]: "{}", other: "keep" });
    await forgetEverything(relate, storage);
    expect(storage.items.has(LLM_SETTINGS_KEY)).toBe(false);
    expect(storage.items.has(CONSENT_KEY)).toBe(false);
    expect(storage.items.get("other")).toBe("keep");
    expect(state.llm.apiKey).toBe("");
    expect(state.consent).toBeNull();
    expect(await store.load()).toBeNull();
    expect(execute("MATCH (w:Work) RETURN w.key AS k").length).toBeGreaterThan(0);
  });
});
