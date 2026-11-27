import { describe, expect, it } from "vitest";
import { buildGraphIndex, type GraphIndex } from "../core/graphIndex";
import { buildSessionInput } from "../core/session";
import { runPipeline } from "../core/pipeline";
import { fixtureSnapshot } from "../test/fixtureGraph";
import * as pixie from "./pixie";
import { runPixie, seedBudgets } from "./pixie";

const params = {
  N: 20000, alpha: 0.5, n_p: 500, n_v: 1, beta_lang: 0.25, beta_genre: 0.25,
  tau: 0.15, k: 10, lambda: 0.7, rng_seed: 42,
};
const SEEDS = ["OL1W", "OL4W", "OL7W"];
const snap = fixtureSnapshot();
const graphIndex = buildGraphIndex(snap);
const byKey = new Map(snap.works.map((w) => [w.key, w]));
const books = (keys: string[]) =>
  keys.map((k) => {
    const w = byKey.get(k)!;
    return { id: w.key, title: w.title, authors: w.authors, languages: w.languages, genre: "other" as const, blurb: w.blurb };
  });
const input = () =>
  buildSessionInput({
    mode: "seeds", seeds: SEEDS, languages: ["eng"], language_mode: "soft",
    genres: [], exclude: [], graph_version: graphIndex.version,
  });

function fakeGraph(degrees: Record<string, number>, C: number): GraphIndex {
  const keys = Object.keys(degrees);
  return {
    version: "fake", maxWorkDegree: C, size: keys.length, workCount: keys.length,
    indexOf: (k: string) => keys.indexOf(k),
    keyOf: (i: number) => keys[i],
    isWork: (i: number) => i >= 0 && i < keys.length,
    neighbors: () => new Int32Array(0),
    degree: (i: number) => degrees[keys[i]],
    label: (i: number) => keys[i],
  } as GraphIndex;
}

describe("pixie paper", () => {
  it("T15-A1 three seeds get weights 0.50, 0.33 and 0.17", () => {
    const w = input().seeds.map((s) => s.w);
    expect(w[0]).toBeCloseTo(0.5, 2);
    expect(w[1]).toBeCloseTo(0.33, 2);
    expect(w[2]).toBeCloseTo(0.17, 2);
  });

  it("T15-A1 budgets follow the paper formula for degrees 2 and 8 with equal weights and sum to N", () => {
    const g = fakeGraph({ A: 2, B: 8 }, 10);
    const inp = { ...input(), seeds: [{ id: "A", rank: 1, w: 0.5 }, { id: "B", rank: 2, w: 0.5 }] };
    const N = 1001;
    const sA = 2 * (10 - Math.log(2));
    const sB = 8 * (10 - Math.log(8));
    const b = seedBudgets(inp, g, N);
    expect(b[0]).toBeCloseTo((N * sA) / (sA + sB), 0);
    expect(b[1]).toBeCloseTo((N * sB) / (sA + sB), 0);
    expect(Math.abs(b[0] - (N * sA) / (sA + sB))).toBeLessThan(1);
    expect(Math.abs(b[1] - (N * sB) / (sA + sB))).toBeLessThan(1);
    expect(b[0] + b[1]).toBe(N);
  });

  it("T15-A1 budgets on the fixture sum to N", () => {
    for (const N of [1000, 1001, 20000, 99999]) {
      const b = seedBudgets(input(), graphIndex, N);
      expect(b.reduce((a, x) => a + x, 0)).toBe(N);
      for (const x of b) expect(Number.isInteger(x)).toBe(true);
    }
  });

  it("T15-A2 multiHitBooster gives 16 for two seeds with 4 visits and 8 for one seed with 8", () => {
    const out = pixie.multiHitBooster({ S1: { P: 4, R: 8 }, S2: { P: 4 } }, 4);
    expect(out.P.score).toBeCloseTo(16, 10);
    expect(out.R.score).toBeCloseTo(8, 10);
    expect(out.P.seedWeight.S1).toBeCloseTo(2, 10);
    expect(out.P.seedWeight.S2).toBeCloseTo(2, 10);
  });

  it("T15-A2 multiHitBooster drops books whose V is under the minimum visits", () => {
    const out = pixie.multiHitBooster({ S1: { P: 4, R: 8, X: 1 }, S2: { P: 4, Y: 2 } }, 4);
    expect(Object.keys(out).sort()).toEqual(["P", "R"]);
  });

  it("T15-A2 runPixie returns no candidate with score under n_v", () => {
    const { candidates } = runPixie(input(), { graphIndex }, { ...params, n_v: 6 });
    expect(candidates.length).toBeGreaterThan(0);
    for (const c of candidates) expect(c.score).toBeGreaterThanOrEqual(6);
  });

  it("T15-A3 early stopping with low thresholds stops before the budget and is reported", () => {
    const p = { ...params, n_p: 2, n_v: 1 };
    const { trace } = runPixie(input(), { graphIndex }, p);
    expect(trace.early_stopped).toBe(true);
    expect(trace.steps_total).toBeLessThan(p.N);
    const budgets = seedBudgets(input(), graphIndex, p.N);
    SEEDS.forEach((id, i) => expect(trace.steps_per_seed[id]).toBeLessThan(budgets[i]));
    const sum = Object.values(trace.steps_per_seed).reduce((a, b) => a + b, 0);
    expect(sum).toBe(trace.steps_total);
  });

  it("T15-A3 without early stopping the seeds use the whole budget", () => {
    const { trace } = runPixie(input(), { graphIndex }, { ...params, n_p: 100000 });
    expect(trace.early_stopped).toBe(false);
    expect(trace.steps_total).toBe(params.N);
  });

  it("T15-A3 the pipeline run carries the early stopping trace", () => {
    const r = runPipeline(input(), "pixie", { ...params, n_p: 2, n_v: 1 }, "run_a", { graphIndex, books });
    expect(r.trace.kind).toBe("pixie");
    if (r.trace.kind === "pixie") {
      expect(r.trace.early_stopped).toBe(true);
      expect(Object.keys(r.trace.steps_per_seed).sort()).toEqual([...SEEDS].sort());
    }
  });

  it("T15-A4 two runs with the same input and rng_seed are identical except id, start and duration", () => {
    let t = 0;
    const a = runPipeline(input(), "pixie", params, "run_a", { graphIndex, books, now: () => (t += 5) });
    const b = runPipeline(input(), "pixie", params, "run_b", { graphIndex, books, now: () => (t += 97) });
    const strip = (r: typeof a) => ({ ...r, run: { ...r.run, id: "", started_at: "", duration_ms: 0 } });
    expect(strip(b)).toEqual(strip(a));
  });
});
