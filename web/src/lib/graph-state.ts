import type { NodeKind, Recommendation } from "../types";
import type { NeighborhoodEdge, NeighborhoodNode } from "../core/neighborhood";
import { bridgeType } from "../core/snapshot";
import { edgeKey, type ReplayHeat } from "../core/vizEvents";
import type { CompareAlgo, EdgeKind, GraphMode, NodeState } from "./graph-style";

export interface GraphStateNode {
  key: string;
  type: NodeKind;
  label: string;
  x: number;
  y: number;
  state: NodeState;
  algo?: CompareAlgo;
}

export interface GraphStateEdge {
  source: string;
  target: string;
  kind: EdgeKind;
  onPath?: boolean;
  heat?: number;
  pruned?: boolean;
  chosen?: boolean;
  algo?: CompareAlgo;
}

export interface TogGraphState {
  frontier: string[];
  chosen: string[];
  pruned: string[];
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

function edgeKind(edge: NeighborhoodEdge): EdgeKind {
  const type = bridgeType(edge.target) ?? bridgeType(edge.source) ?? "subject";
  return EDGE_KIND[type];
}

export function buildGraphState(
  nb: { nodes: NeighborhoodNode[]; edges: NeighborhoodEdge[] },
  opts: {
    seeds: string[];
    rec: Recommendation | null;
    claim: string | null;
    replay?: ReplayHeat | null;
    tog?: TogGraphState | null;
  },
): GraphState {
  const seeds = new Set(opts.seeds);
  if (opts.tog) {
    const frontier = new Set(opts.tog.frontier);
    const chosen = new Set(opts.tog.chosen);
    const pruned = new Set(opts.tog.pruned);
    const nodes = nb.nodes.map((n) => {
      const state: NodeState = { kind: n.type };
      if (seeds.has(n.key)) state.isSeed = true;
      if (frontier.has(n.key)) state.tog = "frontier";
      else if (chosen.has(n.key)) state.tog = "chosen";
      else if (pruned.has(n.key)) state.tog = "pruned";
      return { key: n.key, type: n.type, label: n.label, x: n.x, y: n.y, state };
    });
    const edges = nb.edges.map((e) => {
      const edge: GraphStateEdge = { source: e.source, target: e.target, kind: edgeKind(e) };
      if (pruned.has(e.source) || pruned.has(e.target)) edge.pruned = true;
      else if (chosen.has(e.source) && chosen.has(e.target)) edge.chosen = true;
      return edge;
    });
    return { mode: "tog", nodes, edges };
  }
  if (opts.replay) {
    const { nodeHeat, edgeHeat } = opts.replay;
    const bridgeHeat = new Map<string, number>();
    const edges = nb.edges.map((e) => {
      const edge: GraphStateEdge = { source: e.source, target: e.target, kind: edgeKind(e) };
      const h = edgeHeat[edgeKey(e.source, e.target)];
      if (h !== undefined) {
        edge.heat = h;
        if (bridgeType(e.source)) bridgeHeat.set(e.source, Math.max(bridgeHeat.get(e.source) ?? 0, h));
        if (bridgeType(e.target)) bridgeHeat.set(e.target, Math.max(bridgeHeat.get(e.target) ?? 0, h));
      }
      return edge;
    });
    const nodes = nb.nodes.map((n) => {
      const state: NodeState = { kind: n.type };
      if (seeds.has(n.key)) state.isSeed = true;
      const h = nodeHeat[n.key] ?? (n.type !== "book" ? bridgeHeat.get(n.key) : undefined);
      if (h !== undefined) state.heat = h;
      return { key: n.key, type: n.type, label: n.label, x: n.x, y: n.y, state };
    });
    return { mode: "pixie", nodes, edges };
  }

  const pathNodes = new Set<string>();
  const pathEdges = new Set<string>();
  for (const path of opts.rec?.paths ?? []) {
    path.nodes.forEach((key, i) => {
      pathNodes.add(key);
      if (i > 0) pathEdges.add(edgeKey(path.nodes[i - 1], key));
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
    if (pathEdges.has(edgeKey(e.source, e.target))) edge.onPath = true;
    return edge;
  });
  return { mode: opts.rec ? "path" : "rest", nodes, edges };
}
