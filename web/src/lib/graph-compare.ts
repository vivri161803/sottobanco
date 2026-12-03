import { bridgeType } from "../core/snapshot";
import type { CompareRec } from "../core/userStore";
import type { ClaimKind, NodeKind } from "../types";
import type { CompareAlgo, EdgeKind, NodeState } from "./graph-style";
import type { GraphState, GraphStateEdge, GraphStateNode } from "./graph-state";

export interface CompareSummary {
  common: string[];
  onlyPixie: string[];
  onlyTog: string[];
  kinds: {
    pixie: Record<ClaimKind, number>;
    tog: Record<ClaimKind, number>;
  };
}

export interface CompareGraphOptions {
  seeds: string[];
  label: (key: string) => string;
}

const COL_GAP = 2;
const ROW_GAP = 1;

const CLAIM_KINDS: readonly ClaimKind[] = ["same_author", "shared_subject", "same_list", "indirect"];

const EDGE_KIND: Record<Exclude<NodeKind, "book">, EdgeKind> = {
  author: "written_by",
  subject: "has_subject",
  list: "in_list",
};

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function edgeKind(source: string, target: string): EdgeKind {
  const type = bridgeType(target) ?? bridgeType(source) ?? "subject";
  return EDGE_KIND[type];
}

function canonicalPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

function rankMap(recs: CompareRec[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const rec of recs) {
    const prev = map.get(rec.workKey);
    if (prev === undefined || rec.rank < prev) map.set(rec.workKey, rec.rank);
  }
  return map;
}

function countKinds(recs: CompareRec[]): Record<ClaimKind, number> {
  const counts: Record<ClaimKind, number> = {
    same_author: 0,
    shared_subject: 0,
    same_list: 0,
    indirect: 0,
  };
  for (const rec of recs) {
    const seen = new Set<ClaimKind>();
    for (const claim of rec.claims) {
      if (CLAIM_KINDS.includes(claim.kind) && !seen.has(claim.kind)) {
        seen.add(claim.kind);
        counts[claim.kind] += 1;
      }
    }
  }
  return counts;
}

export function compareSummary(session: { pixie: CompareRec[]; tog: CompareRec[] }): CompareSummary {
  const pRank = rankMap(session.pixie);
  const tRank = rankMap(session.tog);
  const common: string[] = [];
  const onlyPixie: string[] = [];
  const onlyTog: string[] = [];

  for (const key of pRank.keys()) {
    if (tRank.has(key)) common.push(key);
    else onlyPixie.push(key);
  }
  for (const key of tRank.keys()) {
    if (!pRank.has(key)) onlyTog.push(key);
  }

  common.sort(
    (a, b) =>
      Math.min(pRank.get(a)!, tRank.get(a)!) - Math.min(pRank.get(b)!, tRank.get(b)!) || compareStrings(a, b),
  );
  onlyPixie.sort((a, b) => pRank.get(a)! - pRank.get(b)! || compareStrings(a, b));
  onlyTog.sort((a, b) => tRank.get(a)! - tRank.get(b)! || compareStrings(a, b));

  return {
    common,
    onlyPixie,
    onlyTog,
    kinds: {
      pixie: countKinds(session.pixie),
      tog: countKinds(session.tog),
    },
  };
}

function algoOf(inPixie: boolean, inTog: boolean): CompareAlgo {
  if (inPixie && inTog) return "both";
  return inPixie ? "pixie" : "tog";
}

export function compareGraphState(
  pixie: CompareRec | null,
  tog: CompareRec | null,
  opts: CompareGraphOptions,
): GraphState {
  const colByKey = new Map<string, number>();
  const edgeMap = new Map<string, [string, string]>();
  const pixieNodes = new Set<string>();
  const togNodes = new Set<string>();
  const pixieEdges = new Set<string>();
  const togEdges = new Set<string>();

  const collect = (rec: CompareRec | null, nodeSet: Set<string>, edgeSet: Set<string>) => {
    if (!rec) return;
    for (const path of rec.paths) {
      for (let i = 0; i < path.nodes.length; i++) {
        const key = path.nodes[i];
        nodeSet.add(key);
        const prev = colByKey.get(key);
        if (prev === undefined || i < prev) colByKey.set(key, i);
        if (i > 0) {
          const a = path.nodes[i - 1];
          if (a !== key) {
            const pair = canonicalPair(a, key);
            const ek = `${pair[0]}|${pair[1]}`;
            edgeSet.add(ek);
            if (!edgeMap.has(ek)) edgeMap.set(ek, pair);
          }
        }
      }
    }
  };

  collect(pixie, pixieNodes, pixieEdges);
  collect(tog, togNodes, togEdges);

  if (colByKey.size === 0) {
    return { mode: "compare", nodes: [], edges: [] };
  }

  const targetKey = pixie?.workKey ?? tog?.workKey;
  if (targetKey && colByKey.has(targetKey)) {
    let maxOtherCol = -1;
    for (const [key, col] of colByKey) {
      if (key !== targetKey && col > maxOtherCol) maxOtherCol = col;
    }
    const current = colByKey.get(targetKey)!;
    colByKey.set(targetKey, Math.max(current, maxOtherCol + 1));
  }

  const columns = new Map<number, string[]>();
  for (const [key, col] of colByKey) {
    const bucket = columns.get(col);
    if (bucket) bucket.push(key);
    else columns.set(col, [key]);
  }

  const seeds = new Set(opts.seeds);
  const nodes: GraphStateNode[] = [];

  for (const col of [...columns.keys()].sort((a, b) => a - b)) {
    const keys = columns.get(col)!.sort(compareStrings);
    const mid = (keys.length - 1) / 2;
    for (let row = 0; row < keys.length; row++) {
      const key = keys[row];
      const type: NodeKind = bridgeType(key) ?? "book";
      const state: NodeState = { kind: type, onPath: true };
      if (seeds.has(key)) state.isSeed = true;
      nodes.push({
        key,
        type,
        label: opts.label(key),
        x: col * COL_GAP,
        y: (mid - row) * ROW_GAP,
        state,
        algo: algoOf(pixieNodes.has(key), togNodes.has(key)),
      });
    }
  }

  const edges: GraphStateEdge[] = [...edgeMap.entries()]
    .sort((a, b) => compareStrings(a[0], b[0]))
    .map(([ek, [source, target]]) => ({
      source,
      target,
      kind: edgeKind(source, target),
      onPath: true,
      algo: algoOf(pixieEdges.has(ek), togEdges.has(ek)),
    }));

  return { mode: "compare", nodes, edges };
}
