import type { Candidate, SessionInput } from "../types";
import type { GraphIndex } from "../core/graphIndex";
import { mulberry32 } from "../core/rng";

export interface PixieParams {
  N: number;
  alpha: number;
  n_p: number;
  n_v: number;
  beta_lang: number;
  beta_genre: number;
  tau: number;
  k: number;
  lambda: number;
  rng_seed: number;
}

export const PIXIE_DEFAULTS: PixieParams = {
  N: 100000, alpha: 0.5, n_p: 500, n_v: 4, beta_lang: 0.25, beta_genre: 0.25,
  tau: 0.15, k: 10, lambda: 0.7, rng_seed: 42,
};

export interface PixieTrace {
  kind: "pixie";
  steps_total: number;
  steps_per_seed: Record<string, number>;
  early_stopped: boolean;
}

export interface PixieOutput {
  candidates: Candidate[];
  trace: PixieTrace;
}

export function seedBudgets(input: SessionInput, graph: GraphIndex, N: number): number[] {
  const C = graph.maxWorkDegree;
  const scaled = input.seeds.map((seed) => {
    const i = graph.indexOf(seed.id);
    const edges = i >= 0 && graph.isWork(i) ? graph.degree(i) : 0;
    const s = edges > 0 ? edges * Math.max(0, C - Math.log(edges)) : 0;
    return seed.w * s;
  });
  const total = scaled.reduce((a, b) => a + b, 0);
  return scaled.map((x) => (total > 0 ? Math.floor((N * x) / total) : 0));
}

function walkLength(rand: () => number, alpha: number): number {
  let length = 1;
  while (rand() >= alpha) length++;
  return length;
}

export function runPixie(input: SessionInput, ctx: { graphIndex: GraphIndex }, params: PixieParams): PixieOutput {
  const graph = ctx.graphIndex;
  const rand = mulberry32(params.rng_seed);
  const budgets = seedBudgets(input, graph, params.N);
  const visitsPerSeed: Map<number, number>[] = [];
  const via = new Map<number, Map<number, number>>();
  const stepsPerSeed: Record<string, number> = {};
  let stepsTotal = 0;

  input.seeds.forEach((seed, s) => {
    const visits = new Map<number, number>();
    visitsPerSeed.push(visits);
    const start = graph.indexOf(seed.id);
    let steps = 0;
    while (steps < budgets[s]) {
      let current = start;
      const length = walkLength(rand, params.alpha);
      for (let l = 0; l < length && steps < budgets[s]; l++) {
        const bridges = graph.neighbors(current);
        if (bridges.length === 0) break;
        const bridge = bridges[Math.floor(rand() * bridges.length)];
        const books = graph.neighbors(bridge);
        const next = books[Math.floor(rand() * books.length)];
        steps++;
        visits.set(next, (visits.get(next) ?? 0) + 1);
        let bridgeCounts = via.get(next);
        if (!bridgeCounts) { bridgeCounts = new Map(); via.set(next, bridgeCounts); }
        bridgeCounts.set(bridge, (bridgeCounts.get(bridge) ?? 0) + 1);
        current = next;
      }
    }
    stepsPerSeed[seed.id] = steps;
    stepsTotal += steps;
  });

  const candidates: Candidate[] = [];
  for (const [book, bridgeCounts] of via) {
    const seedWeight: Record<string, number> = {};
    let rootSum = 0;
    input.seeds.forEach((seed, s) => {
      const v = visitsPerSeed[s].get(book);
      if (!v) return;
      const root = Math.sqrt(v);
      seedWeight[seed.id] = root;
      rootSum += root;
    });
    const viaKeys: Record<string, number> = {};
    for (const [bridge, count] of bridgeCounts) viaKeys[graph.keyOf(bridge)] = count;
    candidates.push({ id: graph.keyOf(book), score: rootSum * rootSum, seedWeight, via: viaKeys, paths: [] });
  }

  return {
    candidates,
    trace: { kind: "pixie", steps_total: stepsTotal, steps_per_seed: stepsPerSeed, early_stopped: false },
  };
}
