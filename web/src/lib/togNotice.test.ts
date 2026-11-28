import { describe, expect, it } from "vitest";
import { togFallbackNotice } from "./togNotice";
import type { RunResult } from "../types";

const run = (algo: "pixie" | "tog", recs: number): RunResult =>
  ({
    run: { id: `run_${algo}`, algo, graph_version: "v", params: {}, started_at: "", duration_ms: 0, llm: { used: false, model: null, calls: 0 } },
    profile: { seeds: [], languages: [], language_mode: "soft", genres: [] },
    recommendations: Array.from({ length: recs }, (_, i) => ({ rank: i + 1 })),
    trace: algo === "pixie"
      ? { kind: "pixie", steps_total: 0, steps_per_seed: {}, early_stopped: false }
      : { kind: "tog", steps: [] },
  }) as unknown as RunResult;

describe("T37 avviso del ripiego di ToG", () => {
  it("T37-A3 con ToG vuoto e Pixie disponibile l'avviso è quello previsto", () => {
    expect(togFallbackNotice(run("tog", 0), run("pixie", 10))).toBe(
      "ToG found no books on this graph; showing Pixie instead.",
    );
  });

  it("T37-A3 con ToG che ha raccomandazioni non c'è avviso", () => {
    expect(togFallbackNotice(run("tog", 10), run("pixie", 10))).toBeNull();
  });

  it("T37-A3 con ToG con raccomandazioni di ripiego non c'è avviso", () => {
    expect(togFallbackNotice(run("tog", 3), undefined)).toBeNull();
  });
});
