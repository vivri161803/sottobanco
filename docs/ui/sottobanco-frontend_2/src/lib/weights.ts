// Starting-book weights: linear in rank, w_i = (n − i + 1) / Σ.
// With 5 seeds: 0.33 · 0.27 · 0.20 · 0.13 · 0.07.
export const MIN_SEEDS = 3;
export const MAX_SEEDS = 10;

export function seedWeights(n: number): number[] {
  const k = Math.max(0, Math.min(MAX_SEEDS, Math.floor(n)));
  const sum = (k * (k + 1)) / 2;
  return Array.from({ length: k }, (_, i) => (k - i) / sum);
}

export const formatNum = (x: number, digits = 2) => x.toFixed(digits);
