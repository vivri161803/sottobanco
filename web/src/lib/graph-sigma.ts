import Graph from "graphology";
import Sigma from "sigma";
import { createNodeBorderProgram } from "@sigma/node-border";
import { edgeLook, nodeLook, type CompareAlgo, type EdgeKind, type GraphMode, type NodeState } from "./graph-style";
import type { GraphState } from "./graph-state";

export interface CameraView {
  x: number;
  y: number;
  ratio: number;
  angle: number;
}

export interface GraphHandle {
  update(state: GraphState): void;
  destroy(): void;
  zoomIn(): void;
  zoomOut(): void;
  reset(): void;
  view(): CameraView | null;
  restore(view: CameraView): void;
}

const MAX_GRAPH_BOOKS = 300;
const NODE_SCALE = 2;
const THIN_EDGE_FACTOR = 0.6;

function withOpacity(hex: string, opacity: number): string {
  const value = hex.replace("#", "");
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, opacity))})`;
}

function visibleNodes(state: GraphState): GraphState["nodes"] {
  const seeds = state.nodes.filter((n) => n.type === "book" && n.state.isSeed);
  const others = state.nodes.filter((n) => n.type === "book" && !n.state.isSeed);
  const bridges = state.nodes.filter((n) => n.type !== "book");
  return [...seeds, ...others.slice(0, Math.max(0, MAX_GRAPH_BOOKS - seeds.length)), ...bridges];
}

function sameTopology(graph: Graph, nodes: GraphState["nodes"], edges: GraphState["edges"]): boolean {
  if (graph.order !== nodes.length) return false;
  for (const n of nodes) if (!graph.hasNode(n.key)) return false;
  let edgeCount = 0;
  const seen = new Set<string>();
  for (const e of edges) {
    if (!graph.hasNode(e.source) || !graph.hasNode(e.target)) continue;
    const key = e.source < e.target ? `${e.source}|${e.target}` : `${e.target}|${e.source}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (!graph.hasEdge(e.source, e.target)) return false;
    edgeCount++;
  }
  return edgeCount === graph.size;
}

function fillGraph(graph: Graph, state: GraphState): void {
  const nodes = visibleNodes(state);
  if (sameTopology(graph, nodes, state.edges)) {
    for (const n of nodes) {
      graph.mergeNodeAttributes(n.key, { x: n.x, y: n.y, type: n.type, label: n.label, nodeState: n.state, algo: n.algo });
    }
    for (const e of state.edges) {
      if (!graph.hasEdge(e.source, e.target)) continue;
      graph.mergeEdgeAttributes(e.source, e.target, {
        kind: e.kind,
        onPath: e.onPath === true,
        heat: e.heat,
        pruned: e.pruned === true,
        chosen: e.chosen === true,
        algo: e.algo,
      });
    }
    return;
  }
  graph.clear();
  for (const n of nodes) {
    graph.addNode(n.key, { x: n.x, y: n.y, type: n.type, label: n.label, nodeState: n.state, algo: n.algo });
  }
  for (const e of state.edges) {
    if (!graph.hasNode(e.source) || !graph.hasNode(e.target) || graph.hasEdge(e.source, e.target)) continue;
    graph.addEdge(e.source, e.target, {
      kind: e.kind,
      onPath: e.onPath === true,
      heat: e.heat,
      pruned: e.pruned === true,
      chosen: e.chosen === true,
      algo: e.algo,
    });
  }
}

const borderProgram = createNodeBorderProgram({
  borders: [
    { size: { attribute: "borderSize", defaultValue: 0 }, color: { attribute: "borderColor" } },
    { size: { fill: true }, color: { attribute: "color" } },
  ],
});

export function mountGraph(el: HTMLElement, opts: { mode: "run" | "compare" }): GraphHandle {
  const graph = new Graph({ type: "undirected", multi: false });
  let mode: GraphMode = opts.mode === "compare" ? "compare" : "rest";
  let renderer: Sigma | null = null;
  const camera = () => renderer?.getCamera();
  const create = () =>
    new Sigma(graph, el, {
      allowInvalidContainer: true,
      renderEdgeLabels: false,
      defaultNodeType: "border",
      nodeProgramClasses: { border: borderProgram },
      zIndex: true,
      nodeReducer: (_key, data) => {
        const look = nodeLook(mode, data.nodeState as NodeState);
        return {
          x: data.x,
          y: data.y,
          type: "border",
          label: look.label ?? data.label,
          size: look.size * NODE_SCALE,
          color: withOpacity(look.color, look.opacity),
          borderColor: withOpacity(look.borderColor, look.opacity),
          borderSize: look.borderSize || (look.shape === "dashedRing" ? 0.35 : 0),
          zIndex: look.zIndex,
        };
      },
      edgeReducer: (_key, data) => {
        const look = edgeLook(mode, {
          kind: data.kind as EdgeKind,
          heat: data.heat as number | undefined,
          onPath: data.onPath === true,
          pruned: data.pruned === true,
          chosen: data.chosen === true,
          algo: opts.mode === "compare" ? (data.algo as CompareAlgo | undefined) : undefined,
        });
        const thin = mode === "compare" ? look.dashed : look.dashed || look.compareDash !== undefined;
        return {
          color: withOpacity(look.color, thin ? look.opacity * THIN_EDGE_FACTOR : look.opacity),
          size: thin ? look.size * THIN_EDGE_FACTOR : look.size,
        };
      },
    });
  return {
    update(state) {
      mode = state.mode;
      fillGraph(graph, state);
      renderer ??= create();
      renderer.refresh();
    },
    destroy() {
      renderer?.kill();
      renderer = null;
    },
    zoomIn() {
      void camera()?.animatedZoom();
    },
    zoomOut() {
      void camera()?.animatedUnzoom();
    },
    reset() {
      void camera()?.animatedReset();
    },
    view() {
      return camera()?.getState() ?? null;
    },
    restore(view) {
      camera()?.setState(view);
    },
  };
}
