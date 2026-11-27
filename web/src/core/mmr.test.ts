import { describe, expect, it } from "vitest";
import { mmr } from "./mmr";

const vecs: Record<string, number[]> = {
  A: [1, 0, 0],
  B: [1, 0, 0],
  C: [0, 1, 0],
  D: [0, 0, 1],
};
const vectorOf = (id: string) => vecs[id];
const c = (id: string, score: number) => ({ id, score });

describe("mmr", () => {
  it("T18-A2 a different book with slightly lower score comes before the twin of an already chosen book", () => {
    const out = mmr([c("A", 1), c("B", 0.95), c("C", 0.9)], vectorOf, { k: 3, lambda: 0.7 });
    expect(out.map((x) => x.id)).toEqual(["A", "C", "B"]);
  });

  it("T18-A2 the order of the input does not change the result", () => {
    const out = mmr([c("C", 0.9), c("B", 0.95), c("A", 1)], vectorOf, { k: 3, lambda: 0.7 });
    expect(out.map((x) => x.id)).toEqual(["A", "C", "B"]);
  });

  it("T18-A3 with the chosen set empty the first book is the one with the highest score", () => {
    const out = mmr([c("C", 0.5), c("A", 0.9), c("B", 0.8), c("D", 0.1)], vectorOf, { k: 1, lambda: 0.7 });
    expect(out.map((x) => x.id)).toEqual(["A"]);
  });

  it("T18-A3 the first book is the top score even when its vector equals that of other candidates", () => {
    const out = mmr([c("B", 0.99), c("A", 1)], vectorOf, { k: 2, lambda: 0.7 });
    expect(out[0].id).toBe("A");
  });

  it("T18-A4 fewer candidates than k returns all of them without errors", () => {
    const out = mmr([c("A", 1), c("C", 0.5)], vectorOf, { k: 10, lambda: 0.7 });
    expect(out.map((x) => x.id)).toEqual(["A", "C"]);
    expect(mmr([], vectorOf, { k: 10, lambda: 0.7 })).toEqual([]);
  });

  it("T18-A2 returns at most k books", () => {
    const out = mmr([c("A", 1), c("B", 0.9), c("C", 0.8), c("D", 0.7)], vectorOf, { k: 2, lambda: 0.7 });
    expect(out).toHaveLength(2);
  });
});
