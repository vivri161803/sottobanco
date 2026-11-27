import { describe, expect, it } from "vitest";
import { buildGraphIndex } from "../core/graphIndex";
import { buildSessionInput } from "../core/session";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { runPixie } from "./pixie";

const params = {
  N: 20000, alpha: 0.5, n_p: 500, n_v: 1, beta_lang: 0.25, beta_genre: 0.25,
  tau: 0.15, k: 10, lambda: 0.7, rng_seed: 42,
};
const SEEDS = ["OL1W", "OL4W", "OL7W"];
const graphIndex = buildGraphIndex(fixtureSnapshot());
const input = () =>
  buildSessionInput({
    mode: "seeds", seeds: SEEDS, languages: ["eng"], language_mode: "soft",
    genres: [], exclude: [], graph_version: graphIndex.version,
  });

describe("pixie", () => {
  it("T1-A4 returns candidates that are works of the graph", () => {
    const { candidates } = runPixie(input(), { graphIndex }, params);
    expect(candidates.length).toBeGreaterThan(0);
    for (const c of candidates) {
      expect(graphIndex.isWork(graphIndex.indexOf(c.id))).toBe(true);
      expect(c.score).toBeGreaterThan(0);
    }
  });

  it("T1-A4 never reaches books outside the seeds' component", () => {
    const { candidates } = runPixie(input(), { graphIndex }, params);
    const ids = candidates.map((c) => c.id);
    expect(ids).not.toContain("OL11W");
    expect(ids).not.toContain("OL12W");
  });

  it("T1-A4 score is the multi-hit booster of the seed weights", () => {
    const { candidates } = runPixie(input(), { graphIndex }, params);
    for (const c of candidates) {
      const sum = Object.values(c.seedWeight).reduce((a, b) => a + b, 0);
      expect(c.score).toBeCloseTo(sum * sum, 6);
      expect(Object.keys(c.seedWeight).every((q) => SEEDS.includes(q))).toBe(true);
    }
  });

  it("T1-A4 via keys are bridge nodes with positive counts", () => {
    const { candidates } = runPixie(input(), { graphIndex }, params);
    for (const c of candidates) {
      const keys = Object.keys(c.via);
      expect(keys.length).toBeGreaterThan(0);
      for (const b of keys) {
        expect(graphIndex.isWork(graphIndex.indexOf(b))).toBe(false);
        expect(c.via[b]).toBeGreaterThan(0);
      }
    }
  });

  it("T1-A4 trace has one entry per seed and the sum is steps_total", () => {
    const { trace } = runPixie(input(), { graphIndex }, params);
    expect(trace.kind).toBe("pixie");
    expect(Object.keys(trace.steps_per_seed).sort()).toEqual([...SEEDS].sort());
    const sum = Object.values(trace.steps_per_seed).reduce((a, b) => a + b, 0);
    expect(sum).toBe(trace.steps_total);
    expect(trace.steps_total).toBeLessThanOrEqual(params.N);
    expect(trace.steps_total).toBeGreaterThan(0);
  });

  it("T1-A4 same input and rng_seed give the same result", () => {
    const a = runPixie(input(), { graphIndex }, params);
    const b = runPixie(input(), { graphIndex }, params);
    expect(b).toEqual(a);
  });

  it("T1-A4 a different rng_seed changes the scores", () => {
    const a = runPixie(input(), { graphIndex }, params);
    const b = runPixie(input(), { graphIndex }, { ...params, rng_seed: 43 });
    expect(b.candidates.map((c) => c.score)).not.toEqual(a.candidates.map((c) => c.score));
  });
});
