import { describe, expect, it } from "vitest";
import { nearestWorks, pickTasteSeeds, TASTE_CANDIDATES } from "./taste";

const query = [1, 0, 0];
const near = (angle: number) => [Math.cos(angle), Math.sin(angle), 0];
const library: Record<string, number[]> = {
  A: near(0.0),
  A2: near(0.01),
  B: near(0.5),
  C: [0, 1, 0],
  D: [-1, 0, 0],
};
const vectorOf = (key: string) => library[key];

describe("taste", () => {
  it("T22-A1 the candidate pool is 50 books", () => {
    expect(TASTE_CANDIDATES).toBe(50);
  });

  it("T22-A1 nearestWorks returns the k closest books in order", () => {
    const hits = nearestWorks(query, Object.entries(library), 3);
    expect(hits.map((h) => h.key)).toEqual(["A", "A2", "B"]);
    expect(hits[0].score).toBeCloseTo(1, 6);
    expect(hits[0].score).toBeGreaterThan(hits[1].score);
  });

  it("T22-A1 nearestWorks breaks ties by ascending key", () => {
    const hits = nearestWorks(query, [["Z", [1, 0, 0]], ["M", [2, 0, 0]], ["Q", [0, 1, 0]]], 2);
    expect(hits.map((h) => h.key)).toEqual(["M", "Z"]);
  });

  it("T22-A1 nearestWorks returns fewer than k when there are fewer books", () => {
    expect(nearestWorks(query, Object.entries(library), 50)).toHaveLength(5);
  });

  it("T22-A1 pickTasteSeeds returns 3 distinct books among the 50 candidates", () => {
    const keys = Array.from({ length: 50 }, (_, i) => `K${String(i).padStart(2, "0")}`);
    const vecs = new Map(keys.map((k, i) => [k, [Math.cos(i * 0.03), Math.sin(i * 0.03), (i % 5) * 0.1]]));
    const seeds = pickTasteSeeds(query, keys, (k) => vecs.get(k), 3);
    expect(seeds).toHaveLength(3);
    expect(new Set(seeds).size).toBe(3);
    for (const s of seeds) expect(keys).toContain(s);
  });

  it("T22-A1 pickTasteSeeds avoids a near duplicate when a different book exists", () => {
    const around = (angle: number, lift = 0) => [Math.cos(angle) * Math.cos(lift), Math.sin(angle) * Math.cos(lift), Math.sin(lift)];
    const spread: Record<string, number[]> = { A: around(0.2), A2: around(0.21), B: around(-0.25), C: around(0, 0.25), D: [-1, 0, 0] };
    const seeds = pickTasteSeeds(query, Object.keys(spread), (k) => spread[k], 3);
    expect(seeds).toHaveLength(3);
    expect(seeds.includes("A") && seeds.includes("A2")).toBe(false);
  });

  it("T22-A1 pickTasteSeeds does not depend on the order of the candidates", () => {
    const keys = ["A", "A2", "B", "C", "D"];
    const forward = pickTasteSeeds(query, keys, vectorOf, 3);
    const backward = pickTasteSeeds(query, [...keys].reverse(), vectorOf, 3);
    expect(backward).toEqual(forward);
  });

  it("T22-A1 pickTasteSeeds starts from the book closest to the phrase", () => {
    expect(pickTasteSeeds(query, ["C", "B", "A2", "D"], vectorOf, 3)[0]).toBe("A2");
  });
});
