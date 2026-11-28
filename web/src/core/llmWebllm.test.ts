import { describe, expect, it, vi } from "vitest";
import { createLlmClient, testConnection, type LlmClientOptions, type LlmSettings, type WebLlmEngine } from "./llm";
import { privacyState } from "../app/state";

const settings = (over: Partial<LlmSettings> = {}): LlmSettings => ({ provider: "webllm", baseUrl: "", model: "tiny-model", apiKey: "", ...over });

const reply = (content: string | null) => ({ choices: [{ message: { content } }] });

const fakeEngine = (contents: (string | null)[]) => {
  const create = vi.fn(async (_request: unknown) => reply(contents.shift() ?? null));
  const engine: WebLlmEngine = { chat: { completions: { create } } };
  return { engine, create };
};

const forbiddenFetch = () => vi.fn(async () => {
  throw new Error("fetch must not be called");
});

const withEngine = (engine: WebLlmEngine) => {
  const factory = vi.fn(async (_model: string) => engine);
  const options: LlmClientOptions = { webllm: factory, sleep: async () => {} };
  return { factory, options };
};

const messages = [
  { role: "system" as const, content: "sys" },
  { role: "user" as const, content: "hi" },
];

describe("webllm provider", () => {
  it("T31-A1 the engine receives the same request shape as other providers", async () => {
    const { engine, create } = fakeEngine([JSON.stringify({ ok: true })]);
    const { factory, options } = withEngine(engine);
    const client = createLlmClient(settings(), forbiddenFetch() as unknown as typeof fetch, options);
    await client.chatJson(messages);
    expect(factory).toHaveBeenCalledWith("tiny-model");
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0]).toEqual({ messages, temperature: 0, max_tokens: 1500, response_format: { type: "json_object" } });
  });

  it("T31-A1 a custom temperature is passed to the engine", async () => {
    const { engine, create } = fakeEngine([JSON.stringify({ ok: true })]);
    const { options } = withEngine(engine);
    await createLlmClient(settings(), forbiddenFetch() as unknown as typeof fetch, options).chatJson(messages, { temperature: 0.7 });
    expect((create.mock.calls[0][0] as { temperature: number }).temperature).toBe(0.7);
  });

  it("T31-A1 the result equals what an HTTP provider returns for the same content", async () => {
    const payload = { ranking: ["OL1W", "OL9W"], note: "x", score: 3 };
    const content = JSON.stringify(payload);
    const { engine } = fakeEngine([content]);
    const { options } = withEngine(engine);
    const local = await createLlmClient(settings(), forbiddenFetch() as unknown as typeof fetch, options).chatJson(messages, { candidates: ["OL1W"] });
    const httpFetch = vi.fn(async () => new Response(JSON.stringify(reply(content)), { status: 200 }));
    const remote = await createLlmClient(settings({ provider: "openrouter", apiKey: "k" }), httpFetch as unknown as typeof fetch).chatJson(messages, { candidates: ["OL1W"] });
    expect(local).toEqual(remote);
    expect(local).toEqual({ ranking: ["OL1W"], note: "x", score: 3 });
  });

  it("T31-A1 without candidates the parsed JSON is returned untouched", async () => {
    const { engine } = fakeEngine([JSON.stringify({ a: ["OL9W"] })]);
    const { options } = withEngine(engine);
    const out = await createLlmClient(settings(), forbiddenFetch() as unknown as typeof fetch, options).chatJson(messages);
    expect(out).toEqual({ a: ["OL9W"] });
  });

  it("T31-A1 calls counts engine calls, including the retry after non JSON content", async () => {
    const { engine, create } = fakeEngine(["not json", JSON.stringify({ ok: 1 })]);
    const { options } = withEngine(engine);
    const client = createLlmClient(settings(), forbiddenFetch() as unknown as typeof fetch, options);
    expect(client.calls).toBe(0);
    expect(await client.chatJson(messages)).toEqual({ ok: 1 });
    expect(create).toHaveBeenCalledTimes(2);
    expect(client.calls).toBe(2);
  });

  it("T31-A1 calls is 1 after a single successful call", async () => {
    const { engine } = fakeEngine([JSON.stringify({ ok: 1 })]);
    const { options } = withEngine(engine);
    const client = createLlmClient(settings(), forbiddenFetch() as unknown as typeof fetch, options);
    await client.chatJson(messages);
    expect(client.calls).toBe(1);
  });

  it("T31-A1 non JSON content twice makes chatJson fail after exactly two calls", async () => {
    const { engine, create } = fakeEngine(["nope", "still nope"]);
    const { options } = withEngine(engine);
    const client = createLlmClient(settings(), forbiddenFetch() as unknown as typeof fetch, options);
    await expect(client.chatJson(messages)).rejects.toThrow();
    expect(create).toHaveBeenCalledTimes(2);
    expect(client.calls).toBe(2);
  });

  it("T31-A1 the engine is created once per model across several calls", async () => {
    const { engine, create } = fakeEngine([JSON.stringify({ n: 1 }), JSON.stringify({ n: 2 })]);
    const { factory, options } = withEngine(engine);
    const client = createLlmClient(settings(), forbiddenFetch() as unknown as typeof fetch, options);
    await client.chatJson(messages);
    await client.chatJson(messages);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(2);
  });

  it("T31-A2 chatJson with WebLLM never calls fetch", async () => {
    const fetchFn = forbiddenFetch();
    const { engine } = fakeEngine([JSON.stringify({ ok: true })]);
    const { options } = withEngine(engine);
    await createLlmClient(settings(), fetchFn as unknown as typeof fetch, options).chatJson(messages);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("T31-A2 chatJson with WebLLM ignores a configured base URL and never calls fetch", async () => {
    const fetchFn = forbiddenFetch();
    const { engine } = fakeEngine([JSON.stringify({ ok: true })]);
    const { options } = withEngine(engine);
    await createLlmClient(settings({ baseUrl: "https://example.com/v1", apiKey: "k" }), fetchFn as unknown as typeof fetch, options).chatJson(messages);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("T31-A2 testConnection works with WebLLM and never calls fetch", async () => {
    const fetchFn = forbiddenFetch();
    const { engine, create } = fakeEngine([JSON.stringify({ ok: true })]);
    const { options } = withEngine(engine);
    const result = await testConnection(settings(), fetchFn as unknown as typeof fetch, () => 0, options);
    expect(result).toEqual({ ok: true, model: "tiny-model", ms: 0 });
    expect(create).toHaveBeenCalledTimes(1);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("T31-A2 the privacy indicator says the model is local", () => {
    expect(privacyState({ provider: "webllm", baseUrl: "" })).toBe("local-llm");
  });
});
