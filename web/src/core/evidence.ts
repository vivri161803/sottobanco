import type { Claim, ClaimKind, Path } from "../types";
import type { GraphIndex } from "./graphIndex";
import { bridgeType } from "./snapshot";

export interface FindEvidenceArgs {
  book: string;
  seeds: string[];
  usage: Record<string, Record<string, number>>;
}

export interface FindEvidenceOptions {
  maxEdges?: number;
  maxPerBook?: number;
  maxIntermediate?: number;
}

export interface EvidenceResult {
  contributors: string[];
  paths: Path[];
  claims: Claim[];
  examined: number;
}

interface RawPath {
  seed: string;
  nodes: string[];
  weight: number;
}

const DEFAULT_MAX_EDGES = 4;
const DEFAULT_MAX_PER_BOOK = 2;
const DEFAULT_MAX_INTERMEDIATE = 200;

function labelOf(key: string, graph: GraphIndex): string {
  const idx = graph.indexOf(key);
  return idx >= 0 ? graph.label(idx) : key;
}

function comparePaths(a: RawPath, b: RawPath): number {
  if (b.weight !== a.weight) return b.weight - a.weight;
  if (a.nodes.length !== b.nodes.length) return a.nodes.length - b.nodes.length;
  for (let i = 0; i < a.nodes.length; i++) {
    if (a.nodes[i] !== b.nodes[i]) return a.nodes[i] < b.nodes[i] ? -1 : 1;
  }
  return 0;
}

export function claimsFromPath(path: Path, graph: GraphIndex, id = "c1"): Claim[] {
  const edges = path.nodes.length - 1;
  if (edges === 2) {
    const seed = path.nodes[0];
    const bridge = path.nodes[1];
    const type = bridgeType(bridge);
    if (!type) return [];
    const seedLabel = labelOf(seed, graph);
    const bridgeLabel = labelOf(bridge, graph);
    let kind: ClaimKind;
    let hint: string;
    if (type === "author") {
      kind = "same_author";
      hint = `same author as ${seedLabel}`;
    } else if (type === "subject") {
      kind = "shared_subject";
      hint = `shares the subject ${bridgeLabel} with ${seedLabel}`;
    } else {
      kind = "same_list";
      hint = `is in the list ${bridgeLabel} with ${seedLabel}`;
    }
    return [{ id, kind, seed, via: bridge, path: path.id, hint }];
  }
  if (edges === 4) {
    const seed = path.nodes[0];
    const mid = path.nodes[2];
    const seedLabel = labelOf(seed, graph);
    const midLabel = labelOf(mid, graph);
    return [{
      id,
      kind: "indirect",
      seed,
      via: mid,
      path: path.id,
      hint: `connected to ${seedLabel} through ${midLabel}`,
    }];
  }
  return [];
}

function findPairPaths(
  graph: GraphIndex,
  seed: string,
  qIdx: number,
  book: string,
  pIdx: number,
  seedUsage: Record<string, number>,
  maxEdges: number,
  maxIntermediate: number,
): { paths: RawPath[]; examined: number } {
  if (qIdx === pIdx || maxEdges < 2) return { paths: [], examined: 0 };

  const qNeighbors = graph.neighbors(qIdx);
  const pNeighbors = graph.neighbors(pIdx);
  const qBridges = new Set<number>();
  const pBridges = new Set<number>();
  for (let i = 0; i < qNeighbors.length; i++) qBridges.add(qNeighbors[i]);
  for (let i = 0; i < pNeighbors.length; i++) pBridges.add(pNeighbors[i]);

  const usageOf = (idx: number) => seedUsage[graph.keyOf(idx)] ?? 0;
  const found: RawPath[] = [];

  for (const b of qBridges) {
    if (pBridges.has(b)) {
      const bKey = graph.keyOf(b);
      found.push({
        seed,
        nodes: [seed, bKey, book],
        weight: seedUsage[bKey] ?? 0,
      });
    }
  }

  if (maxEdges < 4 || maxIntermediate <= 0 || qBridges.size === 0 || pBridges.size === 0) {
    return { paths: found, examined: 0 };
  }

  const frontierSet = new Set<number>([...qBridges, ...pBridges]);
  const frontier = Array.from(frontierSet).sort((a, b) => {
    const ua = usageOf(a);
    const ub = usageOf(b);
    if (ub !== ua) return ub - ua;
    const da = graph.degree(a);
    const db = graph.degree(b);
    if (da !== db) return da - db;
    const ka = graph.keyOf(a);
    const kb = graph.keyOf(b);
    return ka < kb ? -1 : ka > kb ? 1 : 0;
  });

  const seen = new Set<number>();

  for (const b of frontier) {
    if (seen.size >= maxIntermediate) break;
    const works = graph.neighbors(b);
    for (let i = 0; i < works.length; i++) {
      const x = works[i];
      if (x === qIdx || x === pIdx || !graph.isWork(x) || seen.has(x)) continue;
      if (seen.size >= maxIntermediate) break;
      seen.add(x);

      const xNeighbors = graph.neighbors(x);
      const fromQ: number[] = [];
      const toP: number[] = [];
      for (let j = 0; j < xNeighbors.length; j++) {
        const nb = xNeighbors[j];
        if (qBridges.has(nb)) fromQ.push(nb);
        if (pBridges.has(nb)) toP.push(nb);
      }
      if (fromQ.length === 0 || toP.length === 0) continue;

      const xKey = graph.keyOf(x);
      for (const b1 of fromQ) {
        const b1Key = graph.keyOf(b1);
        const w1 = seedUsage[b1Key] ?? 0;
        for (const b2 of toP) {
          if (b1 === b2) continue;
          const b2Key = graph.keyOf(b2);
          const w2 = seedUsage[b2Key] ?? 0;
          found.push({
            seed,
            nodes: [seed, b1Key, xKey, b2Key, book],
            weight: w1 + w2,
          });
        }
      }
    }
  }

  return { paths: found, examined: seen.size };
}

export function findEvidence(
  graph: GraphIndex,
  args: FindEvidenceArgs,
  opts?: FindEvidenceOptions,
): EvidenceResult {
  const maxEdges = opts?.maxEdges ?? DEFAULT_MAX_EDGES;
  const maxPerBook = opts?.maxPerBook ?? DEFAULT_MAX_PER_BOOK;
  const maxIntermediate = opts?.maxIntermediate ?? DEFAULT_MAX_INTERMEDIATE;

  const contributors = Array.from(new Set(args.seeds));
  const pIdx = graph.indexOf(args.book);
  if (pIdx < 0 || !graph.isWork(pIdx) || contributors.length === 0) {
    return { contributors, paths: [], claims: [], examined: 0 };
  }

  const allPaths: RawPath[] = [];
  let examined = 0;

  for (const seed of contributors) {
    const qIdx = graph.indexOf(seed);
    if (qIdx < 0 || !graph.isWork(qIdx)) continue;
    const seedUsage = args.usage[seed] ?? {};
    const pair = findPairPaths(graph, seed, qIdx, args.book, pIdx, seedUsage, maxEdges, maxIntermediate);
    allPaths.push(...pair.paths);
    examined += pair.examined;
  }

  allPaths.sort(comparePaths);
  const kept = maxPerBook > 0 ? allPaths.slice(0, maxPerBook) : [];

  const paths: Path[] = kept.map((p, i) => ({
    id: `p${i + 1}`,
    seed: p.seed,
    nodes: p.nodes,
    weight: p.weight,
  }));

  const claims: Claim[] = [];
  for (const path of paths) {
    claims.push(...claimsFromPath(path, graph, `c${claims.length + 1}`));
  }

  return { contributors, paths, claims, examined };
}
