import { describe, expect, it, vi } from "vitest";
import { createLlmClient, testConnection, type LlmSettings } from "./llm";

const answer = (content: unknown) =>
  vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), { status: 200 }));

const settings = (over: Partial<LlmSettings>): LlmSettings => ({ provider: "openrouter", baseUrl: "", model: "m", apiKey: "k", ...over });

describe("llm safety", () => {
  it("T29-A2 a custom endpoint without a URL sends nothing, not even the key", async () => {
    const fetchFn = vi.fn();
    const result = await testConnection(settings({ provider: "openai-compatible" }), fetchFn as unknown as typeof fetch);
    expect(fetchFn).not.toHaveBeenCalled();
    expect(result).toEqual({ ok: false, error: expect.stringContaining("endpoint URL") });
  });

  it("T29-A2 a relative or non-http endpoint sends nothing", async () => {
    const fetchFn = vi.fn();
    const client = createLlmClient(settings({ provider: "openai-compatible", baseUrl: "/v1" }), fetchFn as unknown as typeof fetch);
    await expect(client.chatJson([{ role: "user", content: "x" }])).rejects.toThrow("endpoint URL");
    await expect(createLlmClient(settings({ provider: "webllm" }), fetchFn as unknown as typeof fetch).chatJson([])).rejects.toThrow();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("T29-A4 unknown catalogue ids are dropped in any field, other strings stay", async () => {
    const fetchFn = answer({
      best: "OL9W",
      pick: { id: "OL8W", why: "x" },
      ranking: ["OL1W", "OL9W"],
      path: { id: "p1", nodes: ["OL1W", "author:A9"] },
      note: "OL9W is great",
      score: 3,
    });
    const out = await createLlmClient(settings({}), fetchFn as unknown as typeof fetch).chatJson([], { candidates: ["OL1W"] });
    expect(out).toEqual({ ranking: ["OL1W"], path: { id: "p1", nodes: ["OL1W"] }, note: "OL9W is great", score: 3 });
  });
});
