import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const camera = { animatedZoom: vi.fn(), animatedUnzoom: vi.fn(), animatedReset: vi.fn() };
  const instances: { graph: any; kill: ReturnType<typeof vi.fn> }[] = [];
  const fa2 = vi.fn();
  return { camera, instances, fa2 };
});

vi.mock("sigma", () => {
  class Sigma {
    graph: any;
    kill = vi.fn();
    constructor(graph: any) {
      this.graph = graph;
      h.instances.push(this);
      return new Proxy(this, {
        get(target, prop, receiver) {
          if (prop in target) return Reflect.get(target, prop, receiver);
          if (prop === "getCamera") return () => h.camera;
          if (prop === "getGraph") return () => target.graph;
          if (typeof prop === "symbol" || prop === "then") return undefined;
          return vi.fn();
        },
      });
    }
  }
  return { default: Sigma, Sigma };
});
vi.mock("@sigma/node-border", () => ({ createNodeBorderProgram: () => class {}, NodeBorderProgram: class {} }));
vi.mock("graphology-layout-forceatlas2", () => {
  const f: any = (...a: unknown[]) => h.fa2(...a);
  f.assign = (...a: unknown[]) => h.fa2(...a);
  f.inferSettings = () => ({});
  return { default: f };
});

import { mountGraph } from "./graph-sigma";
import type { GraphState } from "./graph-state";

const el = () => ({ clientWidth: 800, clientHeight: 600, addEventListener: vi.fn(), removeEventListener: vi.fn(), appendChild: vi.fn(), style: {}, getBoundingClientRect: () => ({ width: 800, height: 600, left: 0, top: 0 }) }) as unknown as HTMLElement;

const mkState = (books: number): GraphState => {
  const nodes: GraphState["nodes"] = [
    { key: "OL1W", type: "book", label: "Book 1", x: 10, y: 20, state: { kind: "book", isSeed: true } },
    { key: "OL2W", type: "book", label: "Book 2", x: -5, y: 7, state: { kind: "book", isSeed: true } },
    { key: "OL3W", type: "book", label: "Book 3", x: 3, y: 3, state: { kind: "book", isSeed: true } },
    { key: "subject:s1", type: "subject", label: "S1", x: 1, y: 2, state: { kind: "subject" } },
    { key: "author:OL1A", type: "author", label: "A", x: 4, y: 5, state: { kind: "author" } },
  ];
  for (let i = 0; i < books; i++) nodes.push({ key: `X${i}W`, type: "book", label: `X${i}`, x: i, y: -i, state: { kind: "book" } });
  const edges: GraphState["edges"] = [
    { source: "OL1W", target: "subject:s1", kind: "has_subject" },
    { source: "OL2W", target: "subject:s1", kind: "has_subject" },
    { source: "OL1W", target: "author:OL1A", kind: "written_by" },
  ];
  return { mode: "rest", nodes, edges };
};

const lastGraph = () => h.instances[h.instances.length - 1].graph;

beforeEach(() => {
  h.instances.length = 0;
  h.fa2.mockClear();
  h.camera.animatedZoom.mockClear();
  h.camera.animatedUnzoom.mockClear();
  h.camera.animatedReset.mockClear();
});

describe("mountGraph", () => {
  it("T23-A1 mostra i seed e i loro gruppi con le posizioni calcolate", () => {
    const g = mountGraph(el(), { mode: "run" });
    g.update(mkState(0));
    const graph = lastGraph();
    for (const k of ["OL1W", "OL2W", "OL3W", "subject:s1", "author:OL1A"]) expect(graph.hasNode(k)).toBe(true);
    expect(graph.getNodeAttribute("OL1W", "x")).toBe(10);
    expect(graph.getNodeAttribute("OL1W", "y")).toBe(20);
    expect(graph.getNodeAttribute("OL2W", "x")).toBe(-5);
    expect(graph.size).toBe(3);
  });

  it("T23-A3 non mostra mai piu di 300 libri", () => {
    const g = mountGraph(el(), { mode: "run" });
    g.update(mkState(450));
    const graph = lastGraph();
    const books = graph.nodes().filter((k: string) => graph.getNodeAttribute(k, "type") === "book" || k.endsWith("W"));
    expect(books.length).toBeLessThanOrEqual(300);
    for (const s of ["OL1W", "OL2W", "OL3W"]) expect(graph.hasNode(s)).toBe(true);
    g.update(mkState(450));
    const again = lastGraph();
    expect(again.nodes().filter((k: string) => k.endsWith("W")).length).toBeLessThanOrEqual(300);
  });

  it("T23-A3 i tre pulsanti di zoom ingrandiscono, rimpiccioliscono e riportano la vista", () => {
    const g = mountGraph(el(), { mode: "run" });
    g.update(mkState(0));
    g.zoomIn();
    expect(h.camera.animatedZoom).toHaveBeenCalledTimes(1);
    expect(h.camera.animatedUnzoom).not.toHaveBeenCalled();
    g.zoomOut();
    expect(h.camera.animatedUnzoom).toHaveBeenCalledTimes(1);
    g.reset();
    expect(h.camera.animatedReset).toHaveBeenCalledTimes(1);
  });

  it("T23-A4 rimontare con lo stesso stato non ricalcola il layout e mantiene le posizioni", () => {
    const state = mkState(5);
    const first = mountGraph(el(), { mode: "run" });
    first.update(state);
    first.destroy();
    const second = mountGraph(el(), { mode: "run" });
    second.update(state);
    expect(h.fa2).not.toHaveBeenCalled();
    expect(h.instances).toHaveLength(2);
    expect(h.instances[0].kill).toHaveBeenCalled();
    const graph = lastGraph();
    for (const n of state.nodes) {
      expect(graph.getNodeAttribute(n.key, "x")).toBe(n.x);
      expect(graph.getNodeAttribute(n.key, "y")).toBe(n.y);
    }
    expect(graph.order).toBe(state.nodes.length);
  });

  it("T23-A4 un secondo update con lo stesso stato non ricalcola il layout", () => {
    const state = mkState(2);
    const g = mountGraph(el(), { mode: "run" });
    g.update(state);
    g.update({ ...state, mode: "path" });
    expect(h.fa2).not.toHaveBeenCalled();
    const graph = lastGraph();
    expect(graph.getNodeAttribute("OL2W", "x")).toBe(-5);
  });
});
