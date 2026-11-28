import { describe, expect, it } from "vitest";
import { explainWithLlm, type ExplainerClient } from "./explainer";
import { createLlmClient, type LlmSettings } from "./llm";
import type { Recommendation, RunResult } from "../types";

const rec = (rank: number, id: string): Recommendation =>
  ({
    rank,
    book: { id, title: `Book ${id}`, authors: ["A"], languages: [], genre: "other", blurb: "" },
    score: 1, raw_score: 1,
    seeds: [{ id: "OL1W", share: 1 }], via: [], paths: [],
    claims: [
      { id: "c1", kind: "same_author", seed: "OL1W", via: "author:A", path: "p1", hint: "same author" },
      { id: "c2", kind: "same_subject", seed: "OL1W", via: "subject:sea", path: "p2", hint: "same subject" },
    ],
    explanation: { source: "template", text: `template ${id}`, cited: ["c1"] },
  }) as unknown as Recommendation;

const result = (): RunResult => ({
  run: { id: "run_x", algo: "pixie", graph_version: "v", params: {}, started_at: "", duration_ms: 0, llm: { used: false, model: null, calls: 0 } },
  profile: { seeds: [{ id: "OL1W", title: "Seed", rank: 1, w: 1 }], languages: [], language_mode: "soft", genres: [] },
  recommendations: [rec(1, "OL5W"), rec(2, "OL6W")],
  trace: { kind: "pixie", steps_total: 0, steps_per_seed: {}, early_stopped: false },
} as unknown as RunResult);

const client = (reply: unknown): ExplainerClient => ({ chatJson: async () => reply, calls: 1 });

const goodQ = { id: "OL6W", text: "Q is close [r2c1].", cited: ["r2c1"] };

const expectTemplateFallback = (out: RunResult, id: string) => {
  const before = result().recommendations.find((r) => r.book.id === id)!;
  const got = out.recommendations.find((r) => r.book.id === id)!;
  expect(got.explanation.source).toBe("template");
  expect(got.explanation.fallback).toBe(true);
  expect(got.explanation.text).toBe(before.explanation.text);
  expect(got.explanation.cited).toEqual(before.explanation.cited);
};

const expectLlm = (out: RunResult, id: string) => {
  const got = out.recommendations.find((r) => r.book.id === id)!;
  expect(got.explanation.source).toBe("llm");
  expect(got.explanation.fallback).toBeFalsy();
};

describe("T34 controllo delle citazioni", () => {
  it("T34-A1 una frase senza id manda il libro al template con fallback", async () => {
    const out = await explainWithLlm(
      result(),
      client({ rec: [{ id: "OL5W", text: "Nice match [r1c1]. But this sentence cites nothing.", cited: ["r1c1"] }, goodQ] }),
      "m",
    );
    expectTemplateFallback(out, "OL5W");
    expectLlm(out, "OL6W");
  });

  it("T34-A1 una risposta senza alcun id nel testo manda il libro al template con fallback", async () => {
    const out = await explainWithLlm(
      result(),
      client({ rec: [{ id: "OL5W", text: "A fine book.", cited: ["r1c1"] }, goodQ] }),
      "m",
    );
    expectTemplateFallback(out, "OL5W");
    expectLlm(out, "OL6W");
  });

  it("T34-A1 un id inesistente nel testo manda il libro al template con fallback", async () => {
    const out = await explainWithLlm(
      result(),
      client({ rec: [{ id: "OL5W", text: "Nice match [r1c9].", cited: ["r1c9"] }, goodQ] }),
      "m",
    );
    expectTemplateFallback(out, "OL5W");
    expectLlm(out, "OL6W");
  });

  it("T34-A1 un id inesistente solo in cited manda il libro al template con fallback", async () => {
    const out = await explainWithLlm(
      result(),
      client({ rec: [{ id: "OL5W", text: "Nice match [r1c1].", cited: ["r1c1", "zzz"] }, goodQ] }),
      "m",
    );
    expectTemplateFallback(out, "OL5W");
    expectLlm(out, "OL6W");
  });

  it("T34-A1 una risposta con tutte le frasi citate resta spiegazione LLM", async () => {
    const out = await explainWithLlm(
      result(),
      client({ rec: [{ id: "OL5W", text: "Same author [r1c1]. Same subject [r1c2].", cited: ["r1c1", "r1c2"] }, goodQ] }),
      "m",
    );
    expectLlm(out, "OL5W");
    expect(out.recommendations[0].explanation.text).toBe("Same author [c1]. Same subject [c2].");
  });

  it("T34-A2 una frase su P che cita una prova di Q manda P al template", async () => {
    const out = await explainWithLlm(
      result(),
      client({ rec: [{ id: "OL5W", text: "Nice match [r2c1].", cited: ["r2c1"] }, goodQ] }),
      "m",
    );
    expectTemplateFallback(out, "OL5W");
    expectLlm(out, "OL6W");
  });

  it("T34-A2 una prova di Q citata insieme a una di P manda comunque P al template", async () => {
    const out = await explainWithLlm(
      result(),
      client({ rec: [{ id: "OL5W", text: "Nice match [r1c1, r2c1].", cited: ["r1c1", "r2c1"] }, goodQ] }),
      "m",
    );
    expectTemplateFallback(out, "OL5W");
    expectLlm(out, "OL6W");
  });

  it("T34-A3 un libro mancante dalla risposta ha il template e gli altri la spiegazione LLM", async () => {
    const out = await explainWithLlm(result(), client({ rec: [goodQ] }), "m");
    const missing = out.recommendations.find((r) => r.book.id === "OL5W")!;
    expect(missing.explanation.source).toBe("template");
    expect(missing.explanation.text).toBe("template OL5W");
    expectLlm(out, "OL6W");
    expect(out.recommendations.find((r) => r.book.id === "OL6W")!.explanation.text).toBe("Q is close [c1].");
  });

  it("T34-A4 due errori di rete di fila danno il template a tutti i libri e 2 chiamate", async () => {
    const settings: LlmSettings = { provider: "openai-compatible", baseUrl: "http://h:1/v1", model: "m", apiKey: "" };
    const fetchFn = async () => {
      throw new TypeError("network");
    };
    const real = createLlmClient(settings, fetchFn as unknown as typeof fetch, { sleep: async () => {} });
    const out = await explainWithLlm(result(), real, "m");
    expectTemplateFallback(out, "OL5W");
    expectTemplateFallback(out, "OL6W");
    expect(out.run.llm.calls).toBe(2);
  });
});
