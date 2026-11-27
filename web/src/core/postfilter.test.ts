import { describe, expect, it } from "vitest";
import { postfilter } from "./postfilter";

const cand = (id: string, score: number) => ({ id, score, seedWeight: {}, via: {}, paths: [] });

describe("postfilter", () => {
  it("T1-A4 removes excluded books", () => {
    const out = postfilter([cand("A", 10), cand("B", 5), cand("C", 1)], { exclude: ["A"], k: 10 });
    expect(out.map((c) => c.id)).not.toContain("A");
    expect(out).toHaveLength(2);
  });

  it("T1-A4 sorts by score and keeps the first k", () => {
    const out = postfilter([cand("C", 1), cand("A", 10), cand("B", 5)], { exclude: [], k: 2 });
    expect(out.map((c) => c.id)).toEqual(["A", "B"]);
  });

  it("T1-A4 normalizes scores on the maximum and keeps the raw score", () => {
    const out = postfilter([cand("A", 412), cand("B", 300), cand("C", 100)], { exclude: [], k: 10 });
    expect(out.map((c) => c.score)).toEqual([expect.closeTo(1, 5), expect.closeTo(0.73, 2), expect.closeTo(0.24, 2)]);
    expect(out.map((c) => c.raw_score)).toEqual([412, 300, 100]);
  });

  it("T1-A4 normalizes on the maximum left after exclusion", () => {
    const out = postfilter([cand("A", 412), cand("B", 200)], { exclude: ["A"], k: 10 });
    expect(out[0].score).toBeCloseTo(1, 5);
  });

  it("T1-A4 returns fewer than k books without errors", () => {
    expect(postfilter([cand("A", 3)], { exclude: [], k: 10 })).toHaveLength(1);
    expect(postfilter([], { exclude: [], k: 10 })).toEqual([]);
  });
});
