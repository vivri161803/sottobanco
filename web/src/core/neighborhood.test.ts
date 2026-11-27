import { describe, expect, it } from "vitest";
import { buildGraphIndex } from "./graphIndex";
import { neighborhood, type NeighborhoodNode } from "./neighborhood";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { bigFixture } from "../test/evidenceFixture";

const SEEDS = ["OL1W", "OL2W", "OL3W"];

describe("neighborhood", () => {
  const index = buildGraphIndex(fixtureSnapshot());

  it("T23-A1 prima del run restituisce i tre seed e i loro gruppi con posizioni calcolate", () => {
    const { nodes } = neighborhood(index, { seeds: SEEDS, extra: [], limit: 300 });
    const keys = nodes.map((n) => n.key);
    for (const s of SEEDS) expect(keys).toContain(s);
    const expectedB = new Set<string>();
    for (const s of SEEDS) for (const j of index.neighbors(index.indexOf(s))) expectedB.add(index.keyOf(j));
    for (const b of expectedB) expect(keys).toContain(b);
    expect(new Set(keys)).toEqual(new Set([...SEEDS, ...expectedB]));
    for (const n of nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
    }
    expect(new Set(nodes.map((n) => `${n.x},${n.y}`)).size).toBeGreaterThan(1);
  });

  it("T23-A1 ogni nodo ha tipo ed etichetta dal catalogo", () => {
    const { nodes } = neighborhood(index, { seeds: SEEDS, extra: [], limit: 300 });
    const byKey = new Map(nodes.map((n) => [n.key, n]));
    expect(byKey.get("OL1W")).toMatchObject({ type: "book", label: "Book 1" });
    expect(byKey.get("author:OL1A")).toMatchObject({ type: "author", label: "Ada Writer" });
    expect(byKey.get("subject:s1")).toMatchObject({ type: "subject", label: "Subject 1" });
    expect(byKey.get("list:OL1L")).toMatchObject({ type: "list", label: "List OL1L" });
  });

  it("T23-A1 gli archi collegano solo nodi presenti e corrispondono a vicinanze reali", () => {
    const { nodes, edges } = neighborhood(index, { seeds: SEEDS, extra: [], limit: 300 });
    const keys = new Set(nodes.map((n) => n.key));
    expect(edges.length).toBeGreaterThan(0);
    for (const e of edges) {
      expect(keys.has(e.source)).toBe(true);
      expect(keys.has(e.target)).toBe(true);
      const neighbors = Array.from(index.neighbors(index.indexOf(e.source)), (j) => index.keyOf(j));
      expect(neighbors).toContain(e.target);
    }
    const seedEdges = edges.filter((e) => e.source === "OL1W" || e.target === "OL1W");
    expect(seedEdges).toHaveLength(3);
  });

  it("T23-A1 il layout e deterministico", () => {
    const a = neighborhood(index, { seeds: SEEDS, extra: [], limit: 300 });
    const b = neighborhood(index, { seeds: SEEDS, extra: [], limit: 300 });
    expect(b).toEqual(a);
  });

  it("T23-A2 dopo il run i libri extra si aggiungono con i loro archi", () => {
    const before = neighborhood(index, { seeds: SEEDS, extra: [], limit: 300 });
    const after = neighborhood(index, { seeds: SEEDS, extra: ["OL4W", "OL5W"], limit: 300 }, before.nodes);
    const keys = after.nodes.map((n) => n.key);
    expect(keys).toContain("OL4W");
    expect(keys).toContain("OL5W");
    expect(after.edges.some((e) => e.source === "OL4W" || e.target === "OL4W")).toBe(true);
    const nodeKeys = new Set(keys);
    for (const e of after.edges) {
      expect(nodeKeys.has(e.source)).toBe(true);
      expect(nodeKeys.has(e.target)).toBe(true);
    }
  });

  it("T23-A4 con le posizioni precedenti i nodi gia posizionati non si muovono", () => {
    const before = neighborhood(index, { seeds: SEEDS, extra: [], limit: 300 });
    const after = neighborhood(index, { seeds: SEEDS, extra: ["OL4W", "OL5W", "OL6W"], limit: 300 }, before.nodes);
    const pos = new Map<string, NeighborhoodNode>(after.nodes.map((n) => [n.key, n]));
    for (const n of before.nodes) {
      expect(pos.get(n.key)?.x).toBe(n.x);
      expect(pos.get(n.key)?.y).toBe(n.y);
    }
    for (const k of ["OL4W", "OL5W", "OL6W"]) {
      expect(Number.isFinite(pos.get(k)!.x)).toBe(true);
      expect(Number.isFinite(pos.get(k)!.y)).toBe(true);
    }
  });

  it("T23-A3 non restituisce mai piu di 300 libri", () => {
    const big = buildGraphIndex(bigFixture(400));
    const extra = Array.from({ length: 400 }, (_, i) => `BIG${i + 1}W`);
    const { nodes } = neighborhood(big, { seeds: ["SEEDW", "TARGETW"], extra, limit: 1000 });
    const books = nodes.filter((n) => n.type === "book");
    expect(books.length).toBeLessThanOrEqual(300);
    expect(books.map((n) => n.key)).toEqual(expect.arrayContaining(["SEEDW", "TARGETW"]));
  });

  it("T23-A3 rispetta un limite piu basso di 300", () => {
    const big = buildGraphIndex(bigFixture(400));
    const extra = Array.from({ length: 400 }, (_, i) => `BIG${i + 1}W`);
    const { nodes } = neighborhood(big, { seeds: ["SEEDW"], extra, limit: 50 });
    expect(nodes.filter((n) => n.type === "book").length).toBeLessThanOrEqual(50);
  });
});
