import { describe, expect, it, vi } from "vitest";
import { createRunGraph } from "./runGraph";

const state = { nodes: [{ id: "a" }], edges: [] } as never;

function setup() {
  const listeners = new Set<() => void>();
  let live = 0;
  let mounted = 0;
  const updates: unknown[] = [];
  const canvas = {} as HTMLElement;
  const mountGraph = vi.fn(() => {
    live += 1;
    mounted += 1;
    let dead = false;
    return {
      update: (s: unknown) => { updates.push(s); },
      destroy: () => { if (!dead) { dead = true; live -= 1; } },
      view: () => null,
      restore: () => undefined,
      zoomIn: () => undefined,
      zoomOut: () => undefined,
      reset: () => undefined,
    };
  });
  const onLeave = (cb: () => void) => {
    listeners.add(cb);
    return () => { listeners.delete(cb); };
  };
  const leave = () => { for (const cb of [...listeners]) cb(); };
  const make = () => createRunGraph({ mountGraph: mountGraph as never, findCanvas: () => canvas, onLeave });
  return { make, leave, mountGraph, live: () => live, mounted: () => mounted, updates, listeners };
}

describe("T60 grafo del run", () => {
  it("T60-A1 uscendo dalla schermata il renderer del grafo viene distrutto", () => {
    const t = setup();
    const graph = t.make();
    graph.show(state);
    expect(t.live()).toBe(1);
    t.leave();
    expect(t.live()).toBe(0);
  });

  it("T60-A1 l'ascolto dell'uscita si toglie dopo la distruzione", () => {
    const t = setup();
    const graph = t.make();
    graph.show(state);
    t.leave();
    expect(t.listeners.size).toBe(0);
  });

  it("T60-A2 un risultato che arriva dopo l'uscita non crea nessun grafo nuovo", () => {
    const t = setup();
    const graph = t.make();
    graph.show(state);
    t.leave();
    const before = t.mounted();
    graph.show(state);
    graph.show(state);
    expect(t.mounted()).toBe(before);
    expect(t.live()).toBe(0);
  });

  it("T60-A3 dopo venti passaggi tra run e altra schermata c'è un solo renderer attivo e il grafo si vede", () => {
    const t = setup();
    for (let i = 0; i < 20; i++) {
      const graph = t.make();
      graph.show(state);
      t.leave();
    }
    expect(t.live()).toBe(0);
    const graph = t.make();
    graph.show(state);
    expect(t.live()).toBe(1);
    expect(t.updates.at(-1)).toBe(state);
  });

  it("T60-A3 i ridisegni dentro lo stesso run non accumulano renderer", () => {
    const t = setup();
    const graph = t.make();
    for (let i = 0; i < 20; i++) graph.show(state);
    expect(t.live()).toBe(1);
  });
});
