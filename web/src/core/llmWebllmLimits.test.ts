import { afterEach, describe, expect, it, vi } from "vitest";
import { createLlmClient, type LlmSettings, type WebLlmEngine } from "./llm";

const settings = (model: string): LlmSettings => ({ provider: "webllm", baseUrl: "", model, apiKey: "" });
const ok = { choices: [{ message: { content: "{\"ok\":true}" } }] };

afterEach(() => {
  vi.useRealTimers();
});

describe("WebLLM limits", () => {
  it("T31-A1 a stuck generation times out, is retried once and then fails", async () => {
    vi.useFakeTimers();
    const interrupt = vi.fn();
    const engine: WebLlmEngine = { chat: { completions: { create: () => new Promise(() => {}) } }, interruptGenerate: interrupt };
    const client = createLlmClient(settings("m"), vi.fn() as unknown as typeof fetch, { webllm: async () => engine, timeoutMs: 1000 });
    const result = client.chatJson([]).catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await result).toBeInstanceOf(Error);
    expect(client.calls).toBe(2);
    expect(interrupt).toHaveBeenCalledTimes(2);
  });

  it("T31-A1 loading the model does not count against the timeout", async () => {
    vi.useFakeTimers();
    const engine: WebLlmEngine = { chat: { completions: { create: async () => ok } } };
    const factory = () => new Promise<WebLlmEngine>((resolve) => setTimeout(() => resolve(engine), 5000));
    const client = createLlmClient(settings("m"), vi.fn() as unknown as typeof fetch, { webllm: factory, timeoutMs: 1000 });
    const result = client.chatJson([]);
    await vi.advanceTimersByTimeAsync(5000);
    await expect(result).resolves.toEqual({ ok: true });
  });

  it("T31-A1 changing model unloads the previous engine and keeps one active", async () => {
    const created: string[] = [];
    const unloaded: string[] = [];
    const factory = async (model: string): Promise<WebLlmEngine> => {
      created.push(model);
      return { chat: { completions: { create: async () => ok } }, unload: async () => { unloaded.push(model); } };
    };
    await createLlmClient(settings("small"), vi.fn() as unknown as typeof fetch, { webllm: factory }).chatJson([]);
    await createLlmClient(settings("small"), vi.fn() as unknown as typeof fetch, { webllm: factory }).chatJson([]);
    expect(created).toEqual(["small"]);
    await createLlmClient(settings("big"), vi.fn() as unknown as typeof fetch, { webllm: factory }).chatJson([]);
    expect(created).toEqual(["small", "big"]);
    expect(unloaded).toEqual(["small"]);
  });
});
