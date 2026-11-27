import { mulberry32 } from '../core/rng';

export interface CitedSentence {
  ids: readonly string[];
}

export function recallAtK(
  ranked: readonly string[],
  targets: readonly string[],
  k: number,
): number {
  const targetSet = new Set(targets);
  if (targetSet.size === 0 || k <= 0) {
    return 0;
  }
  const topK = new Set(ranked.slice(0, k));
  let hits = 0;
  for (const target of targetSet) {
    if (topK.has(target)) {
      hits += 1;
    }
  }
  return hits / targetSet.size;
}

export function hitRate(recalls: readonly number[]): number {
  if (recalls.length === 0) {
    return 0;
  }
  let hits = 0;
  for (const recall of recalls) {
    if (recall > 0) {
      hits += 1;
    }
  }
  return hits / recalls.length;
}

function percentile(sorted: readonly number[], p: number): number {
  const pos = p * (sorted.length - 1);
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) {
    return sorted[lo];
  }
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

export function bootstrapCI(
  values: readonly number[],
  seed: number,
  resamples = 2000,
): [number, number] {
  const n = values.length;
  if (n === 0 || resamples <= 0) {
    return [0, 0];
  }
  const rng = mulberry32(seed);
  const means = new Array<number>(resamples);
  for (let r = 0; r < resamples; r += 1) {
    let sum = 0;
    for (let i = 0; i < n; i += 1) {
      sum += values[Math.floor(rng() * n)];
    }
    means[r] = sum / n;
  }
  means.sort((a, b) => a - b);
  return [percentile(means, 0.025), percentile(means, 0.975)];
}

export function citationValidity(
  sentences: readonly CitedSentence[],
  validIds: ReadonlySet<string>,
): number {
  if (sentences.length === 0) {
    return 0;
  }
  let validCount = 0;
  for (const sentence of sentences) {
    if (sentence.ids.some((id) => validIds.has(id))) {
      validCount += 1;
    }
  }
  return validCount / sentences.length;
}
