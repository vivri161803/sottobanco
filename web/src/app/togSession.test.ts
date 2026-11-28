import { describe, expect, it } from "vitest";
import { pixieForEmptyTog } from "./togSession";
import { buildSessionInput } from "../core/session";
import type { RunResult } from "../types";

const input = buildSessionInput({
  mode: "seeds", seeds: ["OL1W", "OL4W"], languages: ["eng"], language_mode: "soft",
  genres: [], exclude: [], graph_version: "v",
});

const run = (id: string, algo: "pixie" | "tog", recs: number): RunResult =>
  ({
    run: { id, algo, graph_version: "v", params: {}, started_at: "", duration_ms: 0, llm: { used: false, model: null, calls: 0 } },
    profile: { seeds: [], languages: ["eng"], language_mode: "soft", genres: [] },
    recommendations: Array.from({ length: recs }, (_, i) => ({ rank: i + 1 })),
    trace: algo === "pixie"
      ? { kind: "pixie", steps_total: 0, steps_per_seed: {}, early_stopped: false }
      : { kind: "tog", steps: [] },
  }) as unknown as RunResult;

describe("T37 ripiego di ToG su Pixie", () => {
  it("T37-A3 con ToG vuoto e un run di Pixie nella sessione lo usa senza lanciarne altri", async () => {
    const pixie = run("run_p", "pixie", 10);
    const launched: unknown[] = [];
    const out = await pixieForEmptyTog(run("run_t", "tog", 0), input, [pixie], async (i) => {
      launched.push(i);
      return run("run_new", "pixie", 10);
    });
    expect(out).toBe(pixie);
    expect(launched).toHaveLength(0);
  });

  it("T37-A3 con ToG vuoto e nessun run di Pixie nella sessione lo lancia con lo stesso SessionInput", async () => {
    const launched: unknown[] = [];
    const fresh = run("run_new", "pixie", 10);
    const out = await pixieForEmptyTog(run("run_t", "tog", 0), input, [], async (i) => {
      launched.push(i);
      return fresh;
    });
    expect(launched).toHaveLength(1);
    expect(launched[0]).toBe(input);
    expect(out).toBe(fresh);
  });

  it("T37-A3 i run di ToG nella sessione non contano come run di Pixie", async () => {
    const launched: unknown[] = [];
    await pixieForEmptyTog(run("run_t", "tog", 0), input, [run("run_t0", "tog", 0)], async (i) => {
      launched.push(i);
      return run("run_new", "pixie", 10);
    });
    expect(launched).toHaveLength(1);
  });

  it("T37-A2 con ToG non vuoto non parte nessun run di Pixie in più", async () => {
    const launched: unknown[] = [];
    const out = await pixieForEmptyTog(run("run_t", "tog", 10), input, [], async (i) => {
      launched.push(i);
      return run("run_new", "pixie", 10);
    });
    expect(out).toBeNull();
    expect(launched).toHaveLength(0);
  });
});
