import { describe, expect, it, vi } from "vitest";
import {
  LLM_SETTINGS_KEY,
  createLlmClient,
  endpointOf,
  loadLlmSettings,
  saveLlmSettings,
  testConnection,
  type LlmSettings,
} from "./llm";
import { readFileSync } from "node:fs";

const base: LlmSettings = { provider: "none", baseUrl: "", model: "", apiKey: "" };

const memStorage = () => {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => (m.has(k) ? (m.get(k) as string) : null),
    setItem: (k: string, v: string) => void m.set(k, v),
  };
};

const okResponse = (content: unknown) =>
  new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

describe("T29 impostazioni LLM", () => {
  it("T29-A2 salva e ricarica provider, URL, modello e chiave", () => {
    const s = memStorage();
    const v: LlmSettings = { provider: "openai-compatible", baseUrl: "http://x/v1", model: "m", apiKey: "k" };
    saveLlmSettings(s, v);
    expect(LLM_SETTINGS_KEY).toBe("sottobanco.llm");
    expect([...s.m.keys()]).toEqual(["sottobanco.llm"]);
    expect(loadLlmSettings(s)).toEqual(v);
  });

  it("T29-A2 senza dati o con dati illeggibili torna il default", () => {
    const s = memStorage();
    expect(loadLlmSettings(s)).toEqual(base);
    s.m.set("sottobanco.llm", "{non json");
    expect(loadLlmSettings(s)).toEqual(base);
    expect(loadLlmSettings({ getItem: () => { throw new Error("no"); } })).toEqual(base);
  });

  it("T29-A2 la chiave non e' letta ne' scritta dallo store Relate", () => {
    for (const f of ["userStore.ts", "relateImport.ts"]) {
      const src = readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
      expect(src).not.toMatch(/sottobanco\.llm|apiKey|LLM_SETTINGS_KEY/);
    }
  });

  it("T29-A3 endpointOf usa i default dei provider e toglie la barra finale", () => {
    expect(endpointOf({ ...base, provider: "ollama" })).toBe("http://localhost:11434/v1");
    expect(endpointOf({ ...base, provider: "openrouter" })).toBe("https://openrouter.ai/api/v1");
    expect(endpointOf({ ...base, provider: "none" })).toBe("");
    expect(endpointOf({ ...base, provider: "openai-compatible", baseUrl: "http://h:1/v1/" })).toBe("http://h:1/v1");
  });

  it("T29-A3 testConnection con Ollama senza URL chiama localhost in JSON mode", async () => {
    const fetchFn = vi.fn(async () => okResponse({ ok: true }));
    const r = await testConnection({ ...base, provider: "ollama", model: "llama3" }, fetchFn as unknown as typeof fetch);
    expect(r.ok).toBe(true);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:11434/v1/chat/completions");
    expect(init.method).toBe("POST");
    const h = new Headers(init.headers);
    expect(h.get("Content-Type")).toBe("application/json");
    expect(h.get("Authorization")).toBeNull();
    const body = JSON.parse(String(init.body));
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.model).toBe("llama3");
  });

  it("T29-A3 testConnection segnala errore con HTTP 500", async () => {
    const fetchFn = vi.fn(async () => new Response("boom", { status: 500 }));
    const r = await testConnection({ ...base, provider: "ollama" }, fetchFn as unknown as typeof fetch);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
  });

  it("T29-A3 testConnection segnala errore con rete giu'", async () => {
    const fetchFn = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    const r = await testConnection({ ...base, provider: "ollama" }, fetchFn as unknown as typeof fetch);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.length).toBeGreaterThan(0);
  });

  it("T29-A4 chatJson scarta gli id non tra i candidati a ogni profondita'", async () => {
    const fetchFn = vi.fn(async () =>
      okResponse({
        ranking: [{ id: "OL1W" }, { id: "OL9W" }],
        explanations: [{ id: "OL2W", text: "t", cited: ["OL2W", "OL7W"] }],
      }),
    );
    const c = createLlmClient({ provider: "openrouter", baseUrl: "", model: "m", apiKey: "k" }, fetchFn as unknown as typeof fetch);
    const out = await c.chatJson([{ role: "user", content: "x" }], { candidates: ["OL1W", "OL2W"] });
    expect(out).toEqual({
      ranking: [{ id: "OL1W" }],
      explanations: [{ id: "OL2W", text: "t", cited: ["OL2W"] }],
    });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(new Headers(init.headers).get("Authorization")).toBe("Bearer k");
  });

  it("T29-A4 senza candidates la risposta torna intatta", async () => {
    const payload = { ranking: [{ id: "OL9W" }], ids: ["OL7W"] };
    const fetchFn = vi.fn(async () => okResponse(payload));
    const c = createLlmClient({ ...base, provider: "ollama" }, fetchFn as unknown as typeof fetch);
    expect(await c.chatJson([{ role: "system", content: "s" }])).toEqual(payload);
  });
});
