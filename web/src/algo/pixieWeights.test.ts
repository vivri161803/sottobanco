import { describe, expect, it } from "vitest";
import { buildGraphIndex } from "../core/graphIndex";
import { mulberry32 } from "../core/rng";
import { buildSessionInput } from "../core/session";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { bookWeight, chooseBook, runPixie, type BookAttributes } from "./pixie";

const betas = { beta_lang: 0.25, beta_genre: 0.25 };
const prefs = { languages: ["eng"], genres: [] as string[] };
const attrs: Record<number, BookAttributes | undefined> = {
  0: { languages: ["eng"], genre: "other" },
  1: { languages: ["ita"], genre: "other" },
  2: { languages: ["eng", "fre"], genre: "other" },
  3: undefined,
};
const weightOf = (b: number) => bookWeight(attrs[b], prefs, betas);

function share(books: number[], target: number, n: number, seed: number): number {
  const rand = mulberry32(seed);
  let hits = 0;
  for (let i = 0; i < n; i++) if (chooseBook(books, weightOf, rand) === target) hits++;
  return hits / n;
}

describe("pixie language and genre weights", () => {
  it("T16-A1 bookWeight gives 1 in language and beta_lang out of language", () => {
    expect(bookWeight(attrs[0], prefs, betas)).toBe(1);
    expect(bookWeight(attrs[2], prefs, betas)).toBe(1);
    expect(bookWeight(attrs[1], prefs, betas)).toBeCloseTo(0.25, 10);
    expect(bookWeight(attrs[3], prefs, betas)).toBeCloseTo(0.25, 10);
    expect(bookWeight(undefined, prefs, betas)).toBeCloseTo(0.25, 10);
  });

  it("T16-A1 bookWeight ignores language and genre when none are chosen", () => {
    const none = { languages: [], genres: [] };
    expect(bookWeight(attrs[1], none, betas)).toBe(1);
    expect(bookWeight(undefined, none, betas)).toBe(1);
  });

  it("T16-A1 bookWeight multiplies the genre factor", () => {
    const both = { languages: ["eng"], genres: ["scifi"] };
    expect(bookWeight({ languages: ["eng"], genre: "scifi" }, both, betas)).toBe(1);
    expect(bookWeight({ languages: ["eng"], genre: "crime" }, both, betas)).toBeCloseTo(0.25, 10);
    expect(bookWeight({ languages: ["ita"], genre: "crime" }, both, betas)).toBeCloseTo(0.0625, 10);
  });

  it("T16-A1 the out of language book is chosen about 20% of the time in 10000 draws", () => {
    const s = share([0, 1], 1, 10000, 7);
    expect(Math.abs(s - 0.2) / 0.2).toBeLessThan(0.05);
  });

  it("T16-A1 two in language books and one out give 0.25/2.25 to the out one", () => {
    const s = share([0, 2, 1], 1, 10000, 11);
    const expected = 0.25 / 2.25;
    expect(Math.abs(s - expected) / expected).toBeLessThan(0.05);
  });

  it("T16-A1 chooseBook always returns an element of the group", () => {
    const rand = mulberry32(3);
    for (let i = 0; i < 200; i++) expect([4, 5, 6]).toContain(chooseBook([4, 5, 6], () => 1, rand));
  });

  it("T16-A1 runPixie visits the out of language book about 0.25/2.25 of the time", () => {
    const base = fixtureSnapshot();
    const mk = (key: string, languages: string[]) => ({ ...base.works[0], key, title: key, languages });
    const snap = {
      ...base,
      works: [mk("OL1W", ["eng"]), mk("OL2W", ["eng"]), mk("OL3W", ["ita"])],
      authors: [{ key: "author:A", label: "A", degree: 3 }],
      subjects: [],
      lists: [],
      max_work_degree: 1,
      edges: {
        WRITTEN_BY: [["OL1W", "author:A"], ["OL2W", "author:A"], ["OL3W", "author:A"]] as [string, string][],
        HAS_SUBJECT: [],
        IN_LIST: [],
      },
    };
    const graphIndex = buildGraphIndex(snap);
    const byKey = new Map(snap.works.map((w) => [w.key, w]));
    const input = buildSessionInput({
      mode: "seeds", seeds: ["OL1W"], languages: ["eng"], language_mode: "soft",
      genres: [], exclude: [], graph_version: graphIndex.version,
    });
    const params = {
      N: 100000, alpha: 0.5, n_p: 1e9, n_v: 1, beta_lang: 0.25, beta_genre: 0.25,
      tau: 0.15, k: 10, lambda: 0.7, rng_seed: 42,
    };
    const attributes = (key: string) => {
      const w = byKey.get(key);
      return w ? { languages: w.languages, genre: w.genre } : undefined;
    };
    const { candidates } = runPixie(input, { graphIndex, attributes }, params);
    const total = candidates.reduce((a, c) => a + c.score, 0);
    const out = candidates.find((c) => c.id === "OL3W")!.score;
    const expected = 0.25 / 2.25;
    expect(Math.abs(out / total - expected) / expected).toBeLessThan(0.05);
  });
});
