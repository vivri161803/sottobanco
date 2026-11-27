import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import type { NodeKind } from "../types";
import type { GraphIndex } from "./graphIndex";
import { bridgeType } from "./snapshot";

export const MAX_GRAPH_BOOKS = 300;
const LAYOUT_ITERATIONS = 200;

export interface NeighborhoodNode {
  key: string;
  type: NodeKind;
  label: string;
  x: number;
  y: number;
}

export interface NeighborhoodEdge {
  source: string;
  target: string;
}

export interface NeighborhoodRequest {
  seeds: string[];
  extra: string[];
  limit: number;
  bridges?: string[];
}

function nodeType(key: string): NodeKind {
  return bridgeType(key) ?? "book";
}

function selectKeys(graphIndex: GraphIndex, req: NeighborhoodRequest): string[] {
  const maxBooks = Math.min(Math.max(0, req.limit), MAX_GRAPH_BOOKS);
  const books: string[] = [];
  const seen = new Set<string>();
  const addBook = (key: string) => {
    if (seen.has(key) || graphIndex.indexOf(key) < 0) return;
    seen.add(key);
    books.push(key);
  };
  for (const seed of req.seeds) addBook(seed);
  for (const key of req.extra) {
    if (books.length >= Math.max(maxBooks, req.seeds.length)) break;
    addBook(key);
  }
  const bridges: string[] = [];
  for (const seed of req.seeds) {
    const i = graphIndex.indexOf(seed);
    if (i < 0) continue;
    for (const j of graphIndex.neighbors(i)) {
      const key = graphIndex.keyOf(j);
      if (!seen.has(key)) {
        seen.add(key);
        bridges.push(key);
      }
    }
  }
  for (const key of req.bridges ?? []) {
    if (!seen.has(key) && bridgeType(key) && graphIndex.indexOf(key) >= 0) {
      seen.add(key);
      bridges.push(key);
    }
  }
  return [...books, ...bridges];
}

function initialPosition(index: number, total: number): { x: number; y: number } {
  const angle = (2 * Math.PI * index) / Math.max(1, total);
  const radius = 10 + index;
  return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
}

export function neighborhood(
  graphIndex: GraphIndex,
  req: NeighborhoodRequest,
  previous?: NeighborhoodNode[],
): { nodes: NeighborhoodNode[]; edges: NeighborhoodEdge[] } {
  const keys = selectKeys(graphIndex, req);
  const present = new Set(keys);
  const placed = new Map((previous ?? []).map((n) => [n.key, n]));
  const edges: NeighborhoodEdge[] = [];
  for (const key of keys) {
    if (nodeType(key) !== "book") continue;
    for (const j of graphIndex.neighbors(graphIndex.indexOf(key))) {
      const target = graphIndex.keyOf(j);
      if (present.has(target)) edges.push({ source: key, target });
    }
  }

  const graph = new Graph({ type: "undirected", multi: false });
  keys.forEach((key, i) => {
    const old = placed.get(key);
    graph.addNode(key, old ? { x: old.x, y: old.y, fixed: true } : { ...initialPosition(i, keys.length), fixed: false });
  });
  for (const e of edges) if (!graph.hasEdge(e.source, e.target)) graph.addEdge(e.source, e.target);

  for (const key of keys) {
    if (placed.has(key)) continue;
    const anchors = graph.neighbors(key).filter((n) => placed.has(n));
    if (anchors.length === 0) continue;
    const x = anchors.reduce((s, n) => s + placed.get(n)!.x, 0) / anchors.length;
    const y = anchors.reduce((s, n) => s + placed.get(n)!.y, 0) / anchors.length;
    graph.mergeNodeAttributes(key, { x: x + 0.5, y: y + 0.5 });
  }

  if (graph.order > 1 && keys.some((k) => !placed.has(k))) {
    forceAtlas2.assign(graph, {
      iterations: LAYOUT_ITERATIONS,
      settings: { ...forceAtlas2.inferSettings(graph), barnesHutOptimize: false },
    });
  }

  const nodes = keys.map((key) => {
    const old = placed.get(key);
    return {
      key,
      type: nodeType(key),
      label: graphIndex.label(graphIndex.indexOf(key)),
      x: old ? old.x : graph.getNodeAttribute(key, "x"),
      y: old ? old.y : graph.getNodeAttribute(key, "y"),
    };
  });
  return { nodes, edges };
}
