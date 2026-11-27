import type { NodeKind, Recommendation } from "../types";
import type { NeighborhoodEdge, NeighborhoodNode } from "../core/neighborhood";
import { bridgeType } from "../core/snapshot";
import type { EdgeKind, GraphMode, NodeState } from "./graph-style";

export interface GraphStateNode {
  key: string;
  type: NodeKind;
  label: string;
  x: number;
  y: number;
  state: NodeState;
}

export interface GraphStateEdge {
  source: string;
  target: string;
  kind: EdgeKind;
  onPath?: boolean;
}

export interface GraphState {
  mode: GraphMode;
  nodes: GraphStateNode[];
  edges: GraphStateEdge[];
}

const EDGE_KIND: Record<Exclude<NodeKind, "book">, EdgeKind> = {
  author: "written_by",
  subject: "has_subject",
  list: "in_list",
};

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function edgeKind(edge: NeighborhoodEdge): EdgeKind {
  const type = bridgeType(edge.target) ?? bridgeType(edge.source) ?? "subject";
  return EDGE_KIND[type];
}

export function buildGraphState(
  nb: { nodes: NeighborhoodNode[]; edges: NeighborhoodEdge[] },
  opts: { seeds: string[]; rec: Recommendation | null; claim: string | null },
): GraphState {
  const seeds = new Set(opts.seeds);
  const pathNodes = new Set<string>();
  const pathEdges = new Set<string>();
  for (const path of opts.rec?.paths ?? []) {
    path.nodes.forEach((key, i) => {
      pathNodes.add(key);
      if (i > 0) pathEdges.add(pairKey(path.nodes[i - 1], key));
    });
  }
  const bridge = opts.claim ? opts.rec?.claims.find((c) => c.id === opts.claim)?.via : undefined;
  const nodes = nb.nodes.map((n) => {
    const state: NodeState = { kind: n.type };
    if (seeds.has(n.key)) state.isSeed = true;
    if (pathNodes.has(n.key)) state.onPath = true;
    if (bridge && n.key === bridge) state.isBridge = true;
    if (opts.rec && n.key === opts.rec.book.id) state.rank = opts.rec.rank;
    return { key: n.key, type: n.type, label: n.label, x: n.x, y: n.y, state };
  });
  const edges = nb.edges.map((e) => {
    const edge: GraphStateEdge = { source: e.source, target: e.target, kind: edgeKind(e) };
    if (pathEdges.has(pairKey(e.source, e.target))) edge.onPath = true;
    return edge;
  });
  return { mode: opts.rec ? "path" : "rest", nodes, edges };
}
