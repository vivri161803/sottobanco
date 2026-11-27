export interface MmrOptions {
  k: number;
  lambda: number;
}

interface NormVector {
  vec: ArrayLike<number>;
  norm: number;
}

function prepareVector(vec: ArrayLike<number> | undefined): NormVector | null {
  if (!vec || vec.length === 0) return null;
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = vec[i];
    sumSq += v * v;
  }
  if (sumSq === 0) return null;
  return { vec, norm: Math.sqrt(sumSq) };
}

function cosine(a: NormVector | null, b: NormVector | null): number {
  if (!a || !b || a.vec.length !== b.vec.length) return 0;
  let dot = 0;
  for (let i = 0; i < a.vec.length; i++) {
    dot += a.vec[i] * b.vec[i];
  }
  return dot / (a.norm * b.norm);
}

export function mmr<T extends { id: string; score: number }>(
  candidates: T[],
  vectorOf: (id: string) => ArrayLike<number> | undefined,
  opts: MmrOptions,
): T[] {
  const limit = Math.min(Math.max(0, opts.k), candidates.length);
  if (limit === 0) return [];

  const n = candidates.length;
  const vectors: (NormVector | null)[] = new Array(n);
  const used = new Uint8Array(n);
  const maxSim = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    vectors[i] = prepareVector(vectorOf(candidates[i].id));
    maxSim[i] = -Infinity;
  }

  const chosen: T[] = [];
  const { lambda } = opts;
  const simWeight = 1 - lambda;

  for (let step = 0; step < limit; step++) {
    let bestIdx = -1;
    let bestScore = -Infinity;

    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      const sim = step === 0 ? 0 : maxSim[i];
      const mmrScore = lambda * candidates[i].score - simWeight * sim;
      if (
        bestIdx === -1 ||
        mmrScore > bestScore ||
        (mmrScore === bestScore && candidates[i].id < candidates[bestIdx].id)
      ) {
        bestIdx = i;
        bestScore = mmrScore;
      }
    }

    if (bestIdx === -1) break;
    used[bestIdx] = 1;
    chosen.push(candidates[bestIdx]);

    if (step + 1 < limit) {
      const chosenVec = vectors[bestIdx];
      for (let i = 0; i < n; i++) {
        if (used[i]) continue;
        const sim = cosine(vectors[i], chosenVec);
        if (sim > maxSim[i]) maxSim[i] = sim;
      }
    }
  }

  return chosen;
}
