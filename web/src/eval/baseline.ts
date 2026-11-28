import type { Candidate, SessionInput } from "../types";
import { postfilter } from "../core/postfilter";

export interface BaselineContext {
  works: readonly string[];
  vectorOf: (id: string) => ArrayLike<number> | undefined;
}

export interface BaselineOptions {
  k: number;
  lambda: number;
}

function normOf(vec: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < vec.length; i++) {
    sum += vec[i] * vec[i];
  }
  return Math.sqrt(sum);
}

function cosineWithNorm(centroid: Float64Array, centroidNorm: number, vec: ArrayLike<number>): number {
  let dot = 0;
  let nb = 0;
  for (let i = 0; i < centroid.length; i++) {
    const v = vec[i];
    dot += centroid[i] * v;
    nb += v * v;
  }
  if (nb === 0) return 0;
  return dot / (centroidNorm * Math.sqrt(nb));
}

export function runBaseline(
  input: SessionInput,
  ctx: BaselineContext,
  opts: BaselineOptions,
): string[] {
  const seedVectors: ArrayLike<number>[] = [];
  for (const seed of input.seeds) {
    const vec = ctx.vectorOf(seed.id);
    if (vec && vec.length > 0) seedVectors.push(vec);
  }
  if (seedVectors.length === 0) return [];

  const dim = seedVectors[0].length;
  const centroid = new Float64Array(dim);
  const count = seedVectors.length;
  for (const vec of seedVectors) {
    if (vec.length !== dim) continue;
    for (let i = 0; i < dim; i++) {
      centroid[i] += vec[i] / count;
    }
  }
  const centroidNorm = normOf(centroid);
  if (centroidNorm === 0) return [];

  const candidates: Candidate[] = [];
  for (const id of ctx.works) {
    const vec = ctx.vectorOf(id);
    if (!vec || vec.length !== dim) continue;
    candidates.push({
      id,
      score: cosineWithNorm(centroid, centroidNorm, vec),
      seedWeight: {},
      via: {},
      paths: [],
    });
  }

  return postfilter(candidates, {
    exclude: input.exclude,
    k: opts.k,
    lambda: opts.lambda,
    vectors: ctx.vectorOf,
  }).map((c) => c.id);
}
