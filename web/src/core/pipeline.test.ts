import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { buildGraphIndex } from "./graphIndex";
import { runPipeline } from "./pipeline";
import { buildSessionInput } from "./session";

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
const go = (runId = "run_test_01") => runPipeline(input(), "pixie", params, runId, { graphIndex, books });

const fetchSpy = vi.fn(() => {
  throw new Error("network request in T1-A4");
});

beforeEach(() => {
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("pipeline", () => {
  it("T1-A4 returns at most 10 recommendations and at least one", () => {
    const r = go();
    expect(r.recommendations.length).toBeGreaterThan(0);
    expect(r.recommendations.length).toBeLessThanOrEqual(10);
  });

  it("T1-A4 no recommendation is a seed", () => {
    const ids = go().recommendations.map((x) => x.book.id);
    for (const s of SEEDS) expect(ids).not.toContain(s);
  });

  it("T1-A4 every recommendation has title and authors", () => {
    for (const rec of go().recommendations) {
      expect(rec.book.title).toMatch(/^Book \d+$/);
      expect(rec.book.authors.length).toBeGreaterThan(0);
      expect(rec.book.authors.every((a) => typeof a === "string" && a.length > 0)).toBe(true);
    }
  });

  it("T1-A4 every explanation is a template in English through the most crossed bridge", () => {
    for (const rec of go().recommendations) {
      expect(rec.explanation.source).toBe("template");
      const top = Math.max(...rec.via.map((v) => v.count));
      const labels = rec.via.filter((v) => v.count === top).map((v) => v.label);
      if (rec.claims.length > 0) {
        expect(rec.explanation.text).toMatch(/^Because you chose .+: .+/);
      } else {
        const m = rec.explanation.text.match(/^Close to the books you chose, through (.+?)\.?$/);
        expect(m).not.toBeNull();
        expect(labels).toContain(m![1]);
      }
    }
  });

  it("T1-A4 via entries carry id, type, label and count from the graph", () => {
    for (const rec of go().recommendations) {
      expect(rec.via.length).toBeGreaterThan(0);
      for (const v of rec.via) {
        expect(v.label).toBe(graphIndex.label(graphIndex.indexOf(v.id)));
        expect(["author", "subject", "list"]).toContain(v.type);
        expect(v.id.startsWith(`${v.type}:`)).toBe(true);
        expect(v.count).toBeGreaterThan(0);
      }
    }
  });

  it("T1-A4 ranks are consecutive and scores normalized and descending", () => {
    const recs = go().recommendations;
    expect(recs.map((r) => r.rank)).toEqual(recs.map((_, i) => i + 1));
    expect(recs[0].score).toBeCloseTo(1, 5);
    for (let i = 1; i < recs.length; i++) {
      expect(recs[i].score).toBeLessThanOrEqual(recs[i - 1].score);
      expect(recs[i].score).toBeGreaterThan(0);
    }
    for (const r of recs) expect(r.raw_score).toBeGreaterThan(0);
  });

  it("T1-A4 run header and profile follow the RunResult contract", () => {
    const r = go("run_abc");
    expect(r.run.id).toBe("run_abc");
    expect(r.run.algo).toBe("pixie");
    expect(r.run.graph_version).toBe(graphIndex.version);
    expect(r.run.params.rng_seed).toBe(42);
    expect(Number.isNaN(Date.parse(r.run.started_at))).toBe(false);
    expect(r.run.llm).toEqual({ used: false, model: null, calls: 0 });
    expect(r.profile.seeds.map((s) => s.id)).toEqual(SEEDS);
    expect(r.profile.seeds.map((s) => s.title)).toEqual(["Book 1", "Book 4", "Book 7"]);
    expect(r.profile.seeds.map((s) => s.rank)).toEqual([1, 2, 3]);
    expect(r.trace.kind).toBe("pixie");
  });

  it("T1-A4 makes no network request", () => {
    go();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("T1-A4 same input and rng_seed give the same recommendations", () => {
    const a = go();
    const b = go();
    expect(b.recommendations).toEqual(a.recommendations);
    expect(b.trace).toEqual(a.trace);
  });
});
