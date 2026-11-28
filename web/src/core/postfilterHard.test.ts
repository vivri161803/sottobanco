import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { buildGraphIndex } from "./graphIndex";
import { postfilter } from "./postfilter";
import { runPipeline } from "./pipeline";
import { buildSessionInput } from "./session";

const cand = (id: string, score: number) => ({ id, score, seedWeight: {}, via: {}, paths: [] });
const langs: Record<string, string[]> = { A: ["eng"], B: ["ita"], C: [], D: ["ita", "eng"] };
const languagesOf = (id: string) => langs[id];
const all = () => [cand("A", 4), cand("B", 3), cand("C", 2), cand("D", 1)];

describe("postfilter language mode", () => {
  it("T16-A2 hard removes books without a chosen language, also those with no known language", () => {
    const out = postfilter(all(), { exclude: [], k: 10, language_mode: "hard", languages: ["eng"], languagesOf });
    expect(out.map((c) => c.id).sort()).toEqual(["A", "D"]);
  });

  it("T16-A2 hard removes books the lookup does not know", () => {
    const out = postfilter(all(), { exclude: [], k: 10, language_mode: "hard", languages: ["eng"], languagesOf: () => undefined });
    expect(out).toEqual([]);
  });

  it("T16-A2 soft keeps books without a language", () => {
    const out = postfilter(all(), { exclude: [], k: 10, language_mode: "soft", languages: ["eng"], languagesOf });
    expect(out.map((c) => c.id).sort()).toEqual(["A", "B", "C", "D"]);
  });

  it("T16-A2 hard without chosen languages removes nothing", () => {
    const out = postfilter(all(), { exclude: [], k: 10, language_mode: "hard", languages: [], languagesOf });
    expect(out).toHaveLength(4);
  });
});

describe("pipeline language mode", () => {
  const params = {
    N: 20000, alpha: 0.5, n_p: 500, n_v: 1, beta_lang: 0.25, beta_genre: 0.25,
    tau: 0.15, k: 10, lambda: 0.7, rng_seed: 42,
  };
  const snap = fixtureSnapshot();
  const modified = { ...snap, works: snap.works.map((w) => (w.key === "OL2W" ? { ...w, languages: [] } : w)) };
  const graphIndex = buildGraphIndex(modified);
  const byKey = new Map(modified.works.map((w) => [w.key, w]));
  const books = (keys: string[]) =>
    keys.map((k) => {
      const w = byKey.get(k)!;
      return { id: w.key, title: w.title, authors: w.authors, languages: w.languages, genre: "other" as const, blurb: w.blurb };
    });
  const run = (mode: "soft" | "hard") =>
    runPipeline(
      buildSessionInput({
        mode: "seeds", seeds: ["OL1W", "OL4W", "OL7W"], languages: ["eng"], language_mode: mode,
        genres: [], exclude: [], graph_version: graphIndex.version,
      }),
      "pixie", params, "run_test_01", { graphIndex, books },
    );
  const ids = (r: ReturnType<typeof run>) => r.recommendations.map((rec) => rec.book.id);

  it("T16-A2 runPipeline in hard mode never returns a book without languages", () => {
    const r = run("hard");
    expect(ids(r).length).toBeGreaterThan(0);
    expect(ids(r)).not.toContain("OL2W");
    expect(ids(r)).not.toContain("OL9W");
  });

  it("T16-A2 runPipeline in soft mode can return a book without languages", () => {
    expect(ids(run("soft"))).toContain("OL2W");
  });
});
