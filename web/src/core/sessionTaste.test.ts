import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { buildGraphIndex } from "./graphIndex";
import { runPipeline } from "./pipeline";
import { buildSessionInput } from "./session";

const params = {
  N: 20000, alpha: 0.5, n_p: 500, n_v: 1, beta_lang: 0.25, beta_genre: 0.25,
  tau: 0.15, k: 10, lambda: 0.7, rng_seed: 42,
};
const PHRASE = "a sea story";
const proposed = ["OL1W", "OL4W", "OL7W"];
const kept = ["OL1W", "OL7W"];
const snap = fixtureSnapshot();
const graphIndex = buildGraphIndex(snap);
const byKey = new Map(snap.works.map((w) => [w.key, w]));
const books = (keys: string[]) =>
  keys.map((k) => {
    const w = byKey.get(k)!;
    return { id: w.key, title: w.title, authors: w.authors, languages: w.languages, genre: "other" as const, blurb: w.blurb };
  });
const tasteInput = (seeds: string[]) =>
  buildSessionInput({
    mode: "taste", query: PHRASE, query_vector: [0.1, 0.2], seeds, languages: ["eng"], language_mode: "soft",
    genres: [], exclude: [], graph_version: graphIndex.version,
  });

describe("taste session", () => {
  it("T22-A2 the session input carries mode, query, vector and the phrase as intent", () => {
    const input = tasteInput(kept);
    expect(input.mode).toBe("taste");
    expect(input.query).toBe(PHRASE);
    expect(input.query_vector).toEqual([0.1, 0.2]);
    expect(input.intent).toBe(PHRASE);
  });

  it("T22-A2 after removing a seed the input holds only the remaining ones in order", () => {
    const input = tasteInput(proposed.filter((s) => s !== "OL4W"));
    expect(input.seeds.map((s) => s.id)).toEqual(kept);
    expect(input.seeds.map((s) => s.rank)).toEqual([1, 2]);
    expect(input.seeds[0].w).toBeCloseTo(2 / 3, 6);
    expect(input.seeds[1].w).toBeCloseTo(1 / 3, 6);
    expect(input.exclude).toEqual(expect.arrayContaining(kept));
  });

  it("T22-A2 the run uses only the remaining seeds", () => {
    const result = runPipeline(tasteInput(kept), "pixie", params, "run_taste_01", { graphIndex, books });
    expect(result.profile.seeds.map((s) => s.id)).toEqual(kept);
    expect(Object.keys((result.trace as { steps_per_seed: Record<string, number> }).steps_per_seed).sort()).toEqual(kept);
  });
});
