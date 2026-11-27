import type { Candidate, SessionInput } from "../types";
import type { GraphIndex } from "../core/graphIndex";
import { mulberry32 } from "../core/rng";
import { MAX_VIZ_BATCH, MAX_VIZ_VISITS, type VizVisitEvent } from "../core/vizEvents";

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
  usage: Record<string, Record<string, number>>;
}

export interface BoostedBook {
  score: number;
  seedWeight: Record<string, number>;
}

export function multiHitBooster(
  visits: Record<string, Record<string, number>>,
  minVisits: number,
): Record<string, BoostedBook> {
  const byBook = new Map<string, { seedWeight: Record<string, number>; counts: number[] }>();
  for (const [seedId, bookVisits] of Object.entries(visits)) {
    for (const [bookId, count] of Object.entries(bookVisits)) {
      if (count <= 0) continue;
      let entry = byBook.get(bookId);
      if (!entry) {
        entry = { seedWeight: {}, counts: [] };
        byBook.set(bookId, entry);
      }
      entry.seedWeight[seedId] = Math.sqrt(count);
      entry.counts.push(count);
    }
  }
  const result: Record<string, BoostedBook> = {};
  for (const [bookId, { seedWeight, counts }] of byBook) {
    let score = 0;
    for (let i = 0; i < counts.length; i++) {
      score += counts[i];
      for (let j = i + 1; j < counts.length; j++) {
        score += 2 * Math.sqrt(counts[i] * counts[j]);
      }
    }
    if (score >= minVisits) {
      result[bookId] = { score, seedWeight };
    }
  }
  return result;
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
  if (total <= 0 || N <= 0) return scaled.map(() => 0);
  const exact = scaled.map((x) => (N * x) / total);
  const budgets = exact.map((x) => Math.floor(x));
  const remaining = Math.round(N) - budgets.reduce((a, b) => a + b, 0);
  const order = exact
    .map((x, i) => ({ i, frac: x - budgets[i] }))
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; k < remaining && k < order.length; k++) {
    budgets[order[k].i]++;
  }
  return budgets;
}

function walkLength(rand: () => number, alpha: number): number {
  let length = 1;
  while (rand() >= alpha) length++;
  return length;
}

export interface PixieContext {
  graphIndex: GraphIndex;
  emit?: (event: VizVisitEvent) => void;
}

export function runPixie(input: SessionInput, ctx: PixieContext, params: PixieParams): PixieOutput {
  const graph = ctx.graphIndex;
  const emit = ctx.emit;
  const rand = mulberry32(params.rng_seed);
  const budgets = seedBudgets(input, graph, params.N);
  const planned = budgets.reduce((a, b) => a + b, 0);
  const stride = Math.max(1, Math.ceil(planned / MAX_VIZ_VISITS));
  let stepIndex = 0;
  let batchKeys: string[] = [];
  let batchEdges: [string, string][] = [];
  const flush = () => {
    if (!emit || batchKeys.length === 0) return;
    emit({ kind: "visit", keys: batchKeys, edges: batchEdges });
    batchKeys = [];
    batchEdges = [];
  };
  const visitsBySeed: Record<string, Record<string, number>> = {};
  const usage: Record<string, Record<string, number>> = {};
  const via = new Map<number, Map<number, number>>();
  const stepsPerSeed: Record<string, number> = {};
  let stepsTotal = 0;
  let earlyStopped = false;

  input.seeds.forEach((seed, s) => {
    const visits = new Map<number, number>();
    const bridgeUsage = new Map<number, number>();
    const start = graph.indexOf(seed.id);
    const budget = budgets[s];
    let steps = 0;
    let reached = 0;
    while (steps < budget && reached < params.n_p) {
      let current = start;
      const length = walkLength(rand, params.alpha);
      const before = steps;
      for (let l = 0; l < length && steps < budget && reached < params.n_p; l++) {
        const bridges = graph.neighbors(current);
        if (bridges.length === 0) break;
        const bridge = bridges[Math.floor(rand() * bridges.length)];
        const books = graph.neighbors(bridge);
        if (books.length === 0) break;
        const next = books[Math.floor(rand() * books.length)];
        steps++;
        const prev = visits.get(next) ?? 0;
        const count = prev + 1;
        visits.set(next, count);
        if (prev < params.n_v && count >= params.n_v) reached++;
        let bridgeCounts = via.get(next);
        if (!bridgeCounts) { bridgeCounts = new Map(); via.set(next, bridgeCounts); }
        bridgeCounts.set(bridge, (bridgeCounts.get(bridge) ?? 0) + 1);
        bridgeUsage.set(bridge, (bridgeUsage.get(bridge) ?? 0) + 1);
        if (emit && stepIndex % stride === 0) {
          const fromKey = graph.keyOf(current);
          const bridgeKey = graph.keyOf(bridge);
          const nextKey = graph.keyOf(next);
          batchKeys.push(nextKey);
          batchEdges.push([fromKey, bridgeKey], [bridgeKey, nextKey]);
          if (batchKeys.length >= MAX_VIZ_BATCH) flush();
        }
        stepIndex++;
        current = next;
      }
      if (steps === before) break;
    }
    if (steps < budget && reached >= params.n_p) earlyStopped = true;
    const seedVisits: Record<string, number> = {};
    for (const [book, count] of visits) seedVisits[graph.keyOf(book)] = count;
    visitsBySeed[seed.id] = seedVisits;
    const seedUsage: Record<string, number> = {};
    for (const [bridge, count] of bridgeUsage) seedUsage[graph.keyOf(bridge)] = count;
    usage[seed.id] = seedUsage;
    stepsPerSeed[seed.id] = steps;
    stepsTotal += steps;
  });

  flush();

  const boosted = multiHitBooster(visitsBySeed, params.n_v);
  const candidates: Candidate[] = [];
  for (const [bookId, { score, seedWeight }] of Object.entries(boosted)) {
    const bridgeCounts = via.get(graph.indexOf(bookId));
    const viaKeys: Record<string, number> = {};
    if (bridgeCounts) {
      for (const [bridge, count] of bridgeCounts) viaKeys[graph.keyOf(bridge)] = count;
    }
    candidates.push({ id: bookId, score, seedWeight, via: viaKeys, paths: [] });
  }

  return {
    candidates,
    trace: { kind: "pixie", steps_total: stepsTotal, steps_per_seed: stepsPerSeed, early_stopped: earlyStopped },
    usage,
  };
}
