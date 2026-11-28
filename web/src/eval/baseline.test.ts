import { describe, expect, it } from "vitest";
import { runBaseline } from "./baseline";
import { buildSessionInput } from "../core/session";
import { postfilter } from "../core/postfilter";
import { decodeEmbedding } from "../core/relateSchema";
import { fixtureSnapshot } from "../test/fixtureGraph";
import type { Candidate } from "../types";

function cosine(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function setup(seedIds: string[]) {
  const snap = fixtureSnapshot();
  const vecs = new Map(snap.works.map((w) => [w.key, decodeEmbedding(w.emb)]));
  const works = snap.works.map((w) => w.key);
  const input = buildSessionInput({
    mode: "seeds",
    seeds: seedIds,
    languages: [],
    language_mode: "soft",
    genres: [],
    exclude: [],
    graph_version: snap.version,
  });
  const ctx = { works, vectorOf: (id: string) => vecs.get(id) };
  return { vecs, works, input, ctx };
}

describe("eval/baseline", () => {
  it("T27-A1 la baseline non restituisce i seed e al massimo 10 libri", () => {
    const { input, ctx } = setup(["OL1W", "OL4W", "OL7W"]);
    const out = runBaseline(input, ctx, { k: 10, lambda: 0.7 });
    expect(out.length).toBeGreaterThan(0);
    expect(out.length).toBeLessThanOrEqual(10);
    for (const s of ["OL1W", "OL4W", "OL7W"]) expect(out).not.toContain(s);
    expect(new Set(out).size).toBe(out.length);
  });

  it("T27-A1 il primo risultato è il non-seed più vicino al centroide dei seed", () => {
    const { input, ctx, vecs, works } = setup(["OL1W", "OL4W", "OL7W"]);
    const seedIds = ["OL1W", "OL4W", "OL7W"];
    const dim = vecs.get("OL1W")!.length;
    const centroid = new Array<number>(dim).fill(0);
    for (const s of seedIds) vecs.get(s)!.forEach((x, i) => (centroid[i] += x / seedIds.length));
    const best = works
      .filter((w) => !seedIds.includes(w))
      .map((w) => ({ w, s: cosine(centroid, vecs.get(w)!) }))
      .sort((a, b) => b.s - a.s || (a.w < b.w ? -1 : a.w > b.w ? 1 : 0))[0].w;
    const out = runBaseline(input, ctx, { k: 10, lambda: 0.7 });
    expect(out[0]).toBe(best);
  });

  it("T27-A1 il risultato coincide con il post-filtro completo sui coseni al centroide", () => {
    const { input, ctx, vecs, works } = setup(["OL1W", "OL4W", "OL7W"]);
    const seedIds = ["OL1W", "OL4W", "OL7W"];
    const dim = vecs.get("OL1W")!.length;
    const centroid = new Array<number>(dim).fill(0);
    for (const s of seedIds) vecs.get(s)!.forEach((x, i) => (centroid[i] += x / seedIds.length));
    const candidates: Candidate[] = works.map((w) => ({
      id: w,
      score: cosine(centroid, vecs.get(w)!),
      seedWeight: {},
      via: {},
      paths: [],
    }));
    const expected = postfilter(candidates, {
      exclude: input.exclude,
      k: 10,
      lambda: 0.7,
      vectors: ctx.vectorOf,
    }).map((c) => c.id);
    const out = runBaseline(input, ctx, { k: 10, lambda: 0.7 });
    expect(out).toEqual(expected);
  });

  it("T27-A1 rispetta k e usa il centroide con vettori noti", () => {
    const vectors: Record<string, number[]> = {
      s1: [1, 0],
      s2: [1, 0],
      s3: [1, 0],
      near: [1, 0.1],
      mid: [1, 1],
      far: [0, 1],
    };
    const input = buildSessionInput({
      mode: "seeds",
      seeds: ["s1", "s2", "s3"],
      languages: [],
      language_mode: "soft",
      genres: [],
      exclude: [],
      graph_version: "v",
    });
    const out = runBaseline(
      input,
      { works: Object.keys(vectors), vectorOf: (id) => vectors[id] },
      { k: 2, lambda: 1 },
    );
    expect(out).toEqual(["near", "mid"]);
  });
});
