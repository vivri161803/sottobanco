import { bridgeType } from "../core/snapshot";
import type { NodeKind, Recommendation } from "../types";
import type { EdgeKind, NodeState } from "./graph-style";
import type { GraphState, GraphStateEdge, GraphStateNode } from "./graph-state";

export interface PathGraphOptions {
  seeds: string[];
  claim: string | null;
  label: (key: string) => string;
  exists?: (key: string) => boolean;
}

const COL_GAP = 2;
const ROW_GAP = 1;

const EDGE_KIND: Record<Exclude<NodeKind, "book">, EdgeKind> = {
  author: "written_by",
  subject: "has_subject",
  list: "in_list",
};

function edgeKind(source: string, target: string): EdgeKind {
  const type = bridgeType(target) ?? bridgeType(source) ?? "subject";
  return EDGE_KIND[type];
}

function canonicalPair(a: string, b: string): [string, string] {
  return a < b ? [a, b] : [b, a];
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function pathGraphState(rec: Recommendation | null, opts: PathGraphOptions): GraphState {
  if (!rec || rec.paths.length === 0) {
    return { mode: "path", nodes: [], edges: [] };
  }

  const colByKey = new Map<string, number>();
  const edgeMap = new Map<string, [string, string]>();
  const keep = opts.exists ?? (() => true);

  for (const path of rec.paths) {
    for (let i = 0; i < path.nodes.length; i++) {
      const key = path.nodes[i];
      if (!keep(key)) continue;
      const prev = colByKey.get(key);
      if (prev === undefined || i < prev) colByKey.set(key, i);
      if (i > 0) {
        const a = path.nodes[i - 1];
        if (a !== key && keep(a)) {
          const pair = canonicalPair(a, key);
          const ek = `${pair[0]}|${pair[1]}`;
          if (!edgeMap.has(ek)) edgeMap.set(ek, pair);
        }
      }
    }
  }

  if (colByKey.has(rec.book.id)) {
    let maxOtherCol = -1;
    for (const [key, col] of colByKey) {
      if (key !== rec.book.id && col > maxOtherCol) maxOtherCol = col;
    }
    const current = colByKey.get(rec.book.id)!;
    colByKey.set(rec.book.id, Math.max(current, maxOtherCol + 1));
  }

  const columns = new Map<number, string[]>();
  for (const [key, col] of colByKey) {
    const bucket = columns.get(col);
    if (bucket) bucket.push(key);
    else columns.set(col, [key]);
  }

  const seeds = new Set(opts.seeds);
  const bridge = opts.claim ? rec.claims.find((c) => c.id === opts.claim)?.via : undefined;
  const nodes: GraphStateNode[] = [];

  for (const col of [...columns.keys()].sort((a, b) => a - b)) {
    const keys = columns.get(col)!.sort(compareStrings);
    const mid = (keys.length - 1) / 2;
    for (let row = 0; row < keys.length; row++) {
      const key = keys[row];
      const type: NodeKind = bridgeType(key) ?? "book";
      const state: NodeState = { kind: type, onPath: true };
      if (seeds.has(key)) state.isSeed = true;
      if (bridge && key === bridge) state.isBridge = true;
      if (key === rec.book.id) state.rank = rec.rank;
      nodes.push({
        key,
        type,
        label: opts.label(key),
        x: col * COL_GAP,
        y: (mid - row) * ROW_GAP,
        state,
      });
    }
  }

  const edges: GraphStateEdge[] = [...edgeMap.entries()]
    .sort((a, b) => compareStrings(a[0], b[0]))
    .map(([, [source, target]]) => ({
      source,
      target,
      kind: edgeKind(source, target),
      onPath: true,
    }));

  return { mode: "path", nodes, edges };
}
