import { describe, expect, it } from "vitest";
import { postfilter } from "./postfilter";

const cand = (id: string, score: number) => ({ id, score, seedWeight: {}, via: {}, paths: [] });
const vecs: Record<string, number[]> = { A: [1, 0, 0], B: [1, 0, 0], C: [0, 1, 0], D: [0, 0, 1], E: [0, 1, 1] };
const vectorOf = (id: string) => vecs[id];
const opts = (k: number, exclude: string[] = []) => ({ exclude, k, lambda: 0.7, vectors: vectorOf });

describe("postfilter with diversity", () => {
  it("T18-A1 raw scores 412, 300 and 100 become 1, 0.73 and 0.24", () => {
    const out = postfilter([cand("A", 412), cand("C", 300), cand("D", 100)], opts(3));
    const byId = new Map(out.map((x) => [x.id, x.score]));
    expect(byId.get("A")).toBeCloseTo(1, 5);
    expect(byId.get("C")).toBeCloseTo(0.73, 2);
    expect(byId.get("D")).toBeCloseTo(0.24, 2);
  });

  it("T18-A1 every final score is between 0 and 1", () => {
    const out = postfilter([cand("A", 412), cand("B", 300), cand("C", 100), cand("D", 7), cand("E", 50)], opts(5));
    for (const x of out) {
      expect(x.score).toBeGreaterThanOrEqual(0);
      expect(x.score).toBeLessThanOrEqual(1);
    }
  });

  it("T18-A1 normalizes on the maximum left after exclusion", () => {
    const out = postfilter([cand("A", 412), cand("C", 200), cand("D", 100)], opts(3, ["A"]));
    expect(Math.max(...out.map((x) => x.score))).toBeCloseTo(1, 5);
  });

  it("T18-A2 a different book with slightly lower score comes before the twin", () => {
    const out = postfilter([cand("A", 100), cand("B", 95), cand("C", 90)], opts(3));
    expect(out.map((x) => x.id)).toEqual(["A", "C", "B"]);
  });

  it("T18-A3 the first book is the one with the highest score", () => {
    const out = postfilter([cand("C", 50), cand("A", 100), cand("B", 99)], opts(3));
    expect(out[0].id).toBe("A");
  });

  it("T18-A4 fewer than 10 books left after the filters are all shown without errors", () => {
    const out = postfilter([cand("A", 100), cand("B", 95), cand("C", 90), cand("D", 10)], opts(10, ["D"]));
    expect(out).toHaveLength(3);
    expect(postfilter([], opts(10))).toEqual([]);
  });
});
