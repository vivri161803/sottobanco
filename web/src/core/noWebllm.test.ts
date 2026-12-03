import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadLlmSettings } from "./llm";
import { PROVIDERS } from "../screens/settings";
import { ONBOARDING_LLM_OPTIONS } from "../screens/onboarding";
import { privacyState, runUsesLlm } from "../app/state";

const IDS = ["openrouter", "ollama", "openai-compatible", "none"];
const webDir = fileURLToPath(new URL("../../", import.meta.url));
const srcDir = join(webDir, "src");

const memStorage = (raw: string) => ({ getItem: (k: string) => (k === "sottobanco.llm" ? raw : null) });

const legacy = JSON.stringify({
  provider: "webllm",
  baseUrl: "",
  model: "Llama-3.2-1B",
  apiKey: "",
  saved: {
    openrouter: { baseUrl: "https://openrouter.ai/api/v1", model: "m", apiKey: "sk-or-1" },
    ollama: { baseUrl: "http://localhost:11434/v1", model: "llama3", apiKey: "" },
    webllm: { baseUrl: "", model: "Llama-3.2-1B", apiKey: "" },
  },
});

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(p);
    return e.name.endsWith(".test.ts") ? [] : [p];
  });

describe("T53-A1 scelta del servizio LLM senza WebLLM", () => {
  it("T53-A1 le Impostazioni offrono OpenRouter, Ollama, Custom endpoint e nessuno", () => {
    const rows = (PROVIDERS as unknown as unknown[][]).map((r) => ({ id: r[0], name: String(r[2]) }));
    expect(rows.map((r) => r.id)).toEqual(IDS);
    expect(rows.find((r) => r.id === "openai-compatible")?.name).toBe("Custom endpoint");
    for (const r of (PROVIDERS as unknown as unknown[][])) {
      expect(r.map(String).join(" ").toLowerCase()).not.toContain("webllm");
    }
  });

  it("T53-A1 l'onboarding offre le stesse quattro scelte senza WebLLM", () => {
    const rows = ONBOARDING_LLM_OPTIONS as unknown as string[][];
    expect(rows.map((r) => r[0])).toEqual(IDS);
    expect(rows.find((r) => r[0] === "openai-compatible")?.[2]).toBe("Custom endpoint");
    for (const r of rows) {
      expect(`${r[2]} ${r[3]}`.toLowerCase()).not.toContain("webllm");
    }
  });
});

describe("T53-A2 chi aveva WebLLM non resta bloccato", () => {
  it("T53-A2 il provider salvato webllm si legge come nessuno", () => {
    expect(loadLlmSettings(memStorage(legacy)).provider).toBe("none");
  });

  it("T53-A2 la chiave degli altri provider resta e non c'e' una voce webllm", () => {
    const s = loadLlmSettings(memStorage(legacy));
    expect(s.saved?.openrouter?.apiKey).toBe("sk-or-1");
    expect(s.saved?.ollama?.model).toBe("llama3");
    expect(Object.keys(s.saved ?? {})).not.toContain("webllm");
  });

  it("T53-A2 Pixie gira con la spiegazione a template e la privacy e' device", () => {
    const s = loadLlmSettings(memStorage(legacy));
    expect(runUsesLlm("pixie", s.provider)).toBe(false);
    expect(privacyState(s)).toBe("device");
  });
});

describe("T53-A3 la build non contiene WebLLM", () => {
  it("T53-A3 package.json non dichiara @mlc-ai/web-llm", () => {
    const pkg = JSON.parse(readFileSync(join(webDir, "package.json"), "utf8")) as Record<string, unknown>;
    for (const sec of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) {
      expect(Object.keys((pkg[sec] as object | undefined) ?? {})).not.toContain("@mlc-ai/web-llm");
    }
  });

  it("T53-A3 vite.config.ts non ha input verso webllm-check.html", () => {
    const cfg = readFileSync(join(webDir, "vite.config.ts"), "utf8");
    expect(cfg.toLowerCase()).not.toContain("webllm");
  });

  it("T53-A3 la pagina webllm-check.html non esiste", () => {
    expect(existsSync(join(webDir, "webllm-check.html"))).toBe(false);
  });

  it("T53-A3 nessun sorgente cita @mlc-ai/web-llm o webllm", () => {
    const offenders = sourceFiles(srcDir).filter((f) => {
      const t = readFileSync(f, "utf8").toLowerCase();
      return t.includes("@mlc-ai/web-llm") || t.includes("webllm");
    });
    expect(offenders).toEqual([]);
  });
});
