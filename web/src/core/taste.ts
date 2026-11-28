import { mmr } from "./mmr";

export const TASTE_CANDIDATES = 50;
const TASTE_LAMBDA = 0.7;

function norm(vec: ArrayLike<number>): number {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = vec[i];
    sumSq += v * v;
  }
  return Math.sqrt(sumSq);
}

function cosineWithNorm(a: ArrayLike<number>, aNorm: number, b: ArrayLike<number>): number {
  if (aNorm === 0 || a.length !== b.length || b.length === 0) return 0;
  let dot = 0;
  let sumSq = 0;
  for (let i = 0; i < a.length; i++) {
    const bv = b[i];
    dot += a[i] * bv;
    sumSq += bv * bv;
  }
  if (sumSq === 0) return 0;
  return dot / (aNorm * Math.sqrt(sumSq));
}

export function nearestWorks(
  query: ArrayLike<number>,
  vectors: Iterable<[string, ArrayLike<number>]>,
  k: number,
): { key: string; score: number }[] {
  if (k <= 0) return [];
  const qNorm = norm(query);
  const hits: { key: string; score: number }[] = [];
  for (const [key, vec] of vectors) {
    hits.push({ key, score: cosineWithNorm(query, qNorm, vec) });
  }
  hits.sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return hits.slice(0, k);
}

export function pickTasteSeeds(
  query: ArrayLike<number>,
  candidates: string[],
  vectorOf: (key: string) => ArrayLike<number> | undefined,
  count: number,
  lambda = TASTE_LAMBDA,
): string[] {
  const qNorm = norm(query);
  const unique = [...new Set(candidates)];
  const scored = unique.map((id) => {
    const vec = vectorOf(id);
    return { id, score: vec ? cosineWithNorm(query, qNorm, vec) : 0 };
  });
  return mmr(scored, vectorOf, { k: count, lambda }).map((c) => c.id);
}
