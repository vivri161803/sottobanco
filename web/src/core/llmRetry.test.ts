import { afterEach, describe, expect, it, vi } from "vitest";
import { createLlmClient, type LlmSettings } from "./llm";

const settings: LlmSettings = { provider: "openai-compatible", baseUrl: "http://h:1/v1", model: "m", apiKey: "" };
const messages = [{ role: "user" as const, content: "ciao" }];

const okResponse = (content: unknown) =>
  new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(content) } }] }), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });

const rawResponse = (content: string) =>
  new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

const status = (code: number, headers: Record<string, string> = {}) => new Response("", { status: code, headers });

const scripted = (...steps: (() => Response)[]) => {
  let i = 0;
  return vi.fn(async (_url: unknown, _init?: RequestInit) => {
    const step = steps[Math.min(i, steps.length - 1)];
    i += 1;
    return step();
  });
};

const asFetch = (f: unknown) => f as typeof fetch;

const hanging = () =>
  vi.fn(
    (_url: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
      }),
  );

afterEach(() => {
  vi.useRealTimers();
});

describe("T30 errori e nuovi tentativi", () => {
  it("T30-A1 429 con Retry-After di 1 secondo: attende 1000 ms, riprova una volta e restituisce il risultato", async () => {
    const fetchFn = scripted(() => status(429, { "Retry-After": "1" }), () => okResponse({ a: 1 }));
    const sleep = vi.fn(async (_ms: number) => {});
    const client = createLlmClient(settings, asFetch(fetchFn), { sleep });
    await expect(client.chatJson(messages)).resolves.toEqual({ a: 1 });
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(1000);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("T30-A1 429 senza Retry-After attende 2000 ms", async () => {
    const fetchFn = scripted(() => status(429), () => okResponse({ a: 2 }));
    const sleep = vi.fn(async (_ms: number) => {});
    const client = createLlmClient(settings, asFetch(fetchFn), { sleep });
    await expect(client.chatJson(messages)).resolves.toEqual({ a: 2 });
    expect(sleep).toHaveBeenCalledTimes(1);
    expect(sleep).toHaveBeenCalledWith(2000);
  });

  it("T30-A1 un errore di rete seguito da una risposta valida restituisce il risultato", async () => {
    let n = 0;
    const fetchFn = vi.fn(async (_u: unknown, _i?: RequestInit) => {
      n += 1;
      if (n === 1) throw new TypeError("network");
      return okResponse({ ok: true });
    });
    const client = createLlmClient(settings, asFetch(fetchFn), { sleep: async () => {} });
    await expect(client.chatJson(messages)).resolves.toEqual({ ok: true });
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("T30-A2 due 503 di fila: un solo nuovo tentativo e poi errore", async () => {
    const fetchFn = scripted(() => status(503));
    const client = createLlmClient(settings, asFetch(fetchFn), { sleep: async () => {} });
    await expect(client.chatJson(messages)).rejects.toBeInstanceOf(Error);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("T30-A2 due 429 di fila: un solo nuovo tentativo e poi errore", async () => {
    const fetchFn = scripted(() => status(429, { "Retry-After": "1" }));
    const client = createLlmClient(settings, asFetch(fetchFn), { sleep: async () => {} });
    await expect(client.chatJson(messages)).rejects.toBeInstanceOf(Error);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("T30-A2 JSON non valido due volte: errore dopo 2 chiamate", async () => {
    const fetchFn = scripted(() => rawResponse("non e' json {"));
    const client = createLlmClient(settings, asFetch(fetchFn), { sleep: async () => {} });
    await expect(client.chatJson(messages)).rejects.toBeInstanceOf(Error);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });

  it("T30-A2 un 400 non si ritenta", async () => {
    const fetchFn = scripted(() => status(400));
    const client = createLlmClient(settings, asFetch(fetchFn), { sleep: async () => {} });
    await expect(client.chatJson(messages)).rejects.toBeInstanceOf(Error);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("T30-A2 nessuna risposta per 30 secondi: la richiesta e' annullata, un solo nuovo tentativo, poi errore", async () => {
    vi.useFakeTimers();
    const fetchFn = hanging();
    const client = createLlmClient(settings, asFetch(fetchFn), { sleep: async () => {} });
    const outcome = client.chatJson(messages).then(
      () => "ok",
      (e: unknown) => e,
    );
    await vi.advanceTimersByTimeAsync(29_000);
    const firstSignal = (fetchFn.mock.calls[0][1] as RequestInit).signal as AbortSignal;
    expect(firstSignal.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(firstSignal.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(30_000);
    const result = await outcome;
    expect(result).toBeInstanceOf(Error);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const secondSignal = (fetchFn.mock.calls[1][1] as RequestInit).signal as AbortSignal;
    expect(secondSignal.aborted).toBe(true);
  });

  it("T30-A2 timeoutMs personalizzato annulla la richiesta senza risposta", async () => {
    const fetchFn = hanging();
    const client = createLlmClient(settings, asFetch(fetchFn), { sleep: async () => {}, timeoutMs: 20 });
    await expect(client.chatJson(messages)).rejects.toBeInstanceOf(Error);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    for (const call of fetchFn.mock.calls) expect((call[1] as RequestInit).signal?.aborted).toBe(true);
  });

  it("T30-A3 il conteggio delle chiamate include il nuovo tentativo", async () => {
    const fetchFn = scripted(() => status(503), () => okResponse({ a: 1 }));
    const client = createLlmClient(settings, asFetch(fetchFn), { sleep: async () => {} });
    expect(client.calls).toBe(0);
    await client.chatJson(messages);
    expect(client.calls).toBe(2);
  });

  it("T30-A3 il conteggio e' cumulato su piu' chatJson dello stesso client", async () => {
    const fetchFn = scripted(() => status(503), () => okResponse({ a: 1 }), () => okResponse({ b: 2 }));
    const client = createLlmClient(settings, asFetch(fetchFn), { sleep: async () => {} });
    await client.chatJson(messages);
    await client.chatJson(messages);
    expect(client.calls).toBe(3);
  });

  it("T30-A3 ogni richiesta chiede al massimo 1500 token, anche il nuovo tentativo", async () => {
    const fetchFn = scripted(() => status(503), () => okResponse({ a: 1 }));
    const client = createLlmClient(settings, asFetch(fetchFn), { sleep: async () => {} });
    await client.chatJson(messages);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    for (const call of fetchFn.mock.calls) {
      const body = JSON.parse(String((call[1] as RequestInit).body)) as { max_tokens: number };
      expect(body.max_tokens).toBe(1500);
    }
  });
});
