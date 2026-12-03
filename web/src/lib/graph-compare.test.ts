import { describe, expect, it } from "vitest";
import { compareGraphState, compareSummary } from "./graph-compare";
import { edgeLook } from "./graph-style";
import type { CompareRec } from "../core/userStore";
import type { Claim, ClaimKind } from "../types";

const label = (k: string) => `L:${k}`;
const claim = (id: string, kind: ClaimKind): Claim => ({ id, kind, seed: "OL1W", via: "subject:s1", path: "p1", hint: "" });
const rec = (workKey: string, rank: number, kinds: ClaimKind[] = [], paths: CompareRec["paths"] = []): CompareRec => ({
  workKey, title: workKey, rank, claims: kinds.map((k, i) => claim(`c${i + 1}`, k)), paths,
});

describe("T43 riepilogo del confronto", () => {
  const pixie = [rec("B1", 1), rec("B2", 2), rec("B3", 3), rec("B4", 4)];
  const tog = [rec("B5", 1), rec("B3", 2), rec("B2", 3)];

  it("T43-A1 comuni ed esclusivi", () => {
    const s = compareSummary({ pixie, tog });
    expect(s.common).toEqual(["B2", "B3"]);
    expect(s.onlyPixie).toEqual(["B1", "B4"]);
    expect(s.onlyTog).toEqual(["B5"]);
  });

  it("T43-A1 i comuni seguono il miglior rank, poi la chiave", () => {
    const s = compareSummary({
      pixie: [rec("Z", 1), rec("A", 2), rec("M", 3)],
      tog: [rec("A", 1), rec("M", 2), rec("Z", 5)],
    });
    expect(s.common).toEqual(["A", "Z", "M"]);
  });

  it("T43-A1 senza consigli comuni o con un algoritmo vuoto", () => {
    const s = compareSummary({ pixie: [rec("B1", 1)], tog: [] });
    expect(s.common).toEqual([]);
    expect(s.onlyPixie).toEqual(["B1"]);
    expect(s.onlyTog).toEqual([]);
  });

  it("T43-A2 conta i consigli per tipo di prova, una volta sola per consiglio", () => {
    const s = compareSummary({
      pixie: [rec("B1", 1, ["same_author", "same_author", "shared_subject"]), rec("B2", 2, ["shared_subject"]), rec("B3", 3, [])],
      tog: [rec("B1", 1, ["indirect"])],
    });
    expect(s.kinds.pixie).toEqual({ same_author: 1, shared_subject: 2, same_list: 0, indirect: 0 });
    expect(s.kinds.tog).toEqual({ same_author: 0, shared_subject: 0, same_list: 0, indirect: 1 });
  });

  it("T43-A2 i quattro tipi sono presenti anche senza consigli", () => {
    const s = compareSummary({ pixie: [], tog: [] });
    const zero = { same_author: 0, shared_subject: 0, same_list: 0, indirect: 0 };
    expect(s.kinds).toEqual({ pixie: zero, tog: zero });
  });
});

describe("T43 grafo del confronto", () => {
  const pixie = rec("OL9W", 1, ["shared_subject"], [
    { id: "p1", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL9W"], weight: 1 },
    { id: "p2", seed: "OL2W", nodes: ["OL2W", "author:a1", "OL9W"], weight: 1 },
  ]);
  const tog = rec("OL9W", 3, ["indirect"], [
    { id: "p1", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL9W"], weight: 1 },
    { id: "p3", seed: "OL3W", nodes: ["OL3W", "list:l1", "OL7W", "author:a2", "OL9W"], weight: 1 },
  ]);
  const opts = { seeds: ["OL1W", "OL2W", "OL3W"], label };
  const byKey = (g: ReturnType<typeof compareGraphState>) => new Map(g.nodes.map((n) => [n.key, n]));
  const edgeAlgo = (g: ReturnType<typeof compareGraphState>, a: string, b: string) =>
    g.edges.find((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a))?.algo;

  it("T43-A3 un libro in comune mostra nodi e archi di pixie, tog e both", () => {
    const g = compareGraphState(pixie, tog, opts);
    expect(g.mode).toBe("compare");
    const nodes = byKey(g);
    expect(nodes.get("OL1W")!.algo).toBe("both");
    expect(nodes.get("subject:s1")!.algo).toBe("both");
    expect(nodes.get("OL9W")!.algo).toBe("both");
    expect(nodes.get("OL2W")!.algo).toBe("pixie");
    expect(nodes.get("author:a1")!.algo).toBe("pixie");
    expect(nodes.get("OL3W")!.algo).toBe("tog");
    expect(nodes.get("list:l1")!.algo).toBe("tog");
    expect(edgeAlgo(g, "OL1W", "subject:s1")).toBe("both");
    expect(edgeAlgo(g, "OL2W", "author:a1")).toBe("pixie");
    expect(edgeAlgo(g, "list:l1", "OL7W")).toBe("tog");
  });

  it("T43-A3 nessun nodo o arco estraneo ai cammini dei due consigli", () => {
    const g = compareGraphState(pixie, tog, opts);
    const expected = new Set(["OL1W", "OL2W", "OL3W", "subject:s1", "author:a1", "list:l1", "OL7W", "author:a2", "OL9W"]);
    expect(new Set(g.nodes.map((n) => n.key))).toEqual(expected);
    expect(g.nodes).toHaveLength(expected.size);
    expect(g.edges).toHaveLength(8);
    for (const e of g.edges) {
      expect(expected.has(e.source)).toBe(true);
      expect(expected.has(e.target)).toBe(true);
    }
  });

  it("T43-A3 un libro solo ToG ha tutto tog", () => {
    const g = compareGraphState(null, tog, opts);
    expect(g.mode).toBe("compare");
    expect(g.nodes.length).toBeGreaterThan(0);
    expect(g.nodes.every((n) => n.algo === "tog")).toBe(true);
    expect(g.edges.every((e) => e.algo === "tog")).toBe(true);
  });

  it("T43-A3 un libro solo Pixie ha tutto pixie", () => {
    const g = compareGraphState(pixie, null, opts);
    expect(g.nodes.every((n) => n.algo === "pixie")).toBe(true);
    expect(g.edges.every((e) => e.algo === "pixie")).toBe(true);
  });

  it("T43-A3 colonne: seed a sinistra, consiglio a destra, y diverse nella colonna", () => {
    const g = compareGraphState(pixie, tog, opts);
    const nodes = byKey(g);
    const book = nodes.get("OL9W")!;
    for (const n of g.nodes) if (n.key !== "OL9W") expect(n.x).toBeLessThan(book.x);
    for (const s of ["OL1W", "OL2W", "OL3W"]) expect(nodes.get(s)!.x).toBe(nodes.get("OL1W")!.x);
    expect(nodes.get("subject:s1")!.x).toBeGreaterThan(nodes.get("OL1W")!.x);
    expect(nodes.get("author:a2")!.x).toBeGreaterThan(nodes.get("subject:s1")!.x);
    expect(nodes.get("OL7W")!.x).toBeGreaterThan(nodes.get("list:l1")!.x);
    const seen = new Set<string>();
    for (const n of g.nodes) {
      const k = `${n.x}|${n.y}`;
      expect(seen.has(k)).toBe(false);
      seen.add(k);
    }
  });

  it("T43-A3 i seed sono marcati e i nodi hanno tipo ed etichetta", () => {
    const g = compareGraphState(pixie, tog, opts);
    const nodes = byKey(g);
    expect(nodes.get("OL1W")!.state.isSeed).toBe(true);
    expect(nodes.get("OL9W")!.state.isSeed).toBeFalsy();
    expect(nodes.get("author:a1")!.type).toBe("author");
    expect(nodes.get("OL1W")!.label).toBe("L:OL1W");
    expect(g.edges.find((e) => e.source === "OL2W" || e.target === "OL2W")!.kind).toBe("written_by");
  });

  it("T43-A3 il risultato è deterministico", () => {
    expect(compareGraphState(pixie, tog, opts)).toEqual(compareGraphState(pixie, tog, opts));
  });

  it("T43-A3 gli archi di ToG sono più sottili e chiari, stesso colore", () => {
    for (const kind of ["written_by", "has_subject", "in_list"] as const) {
      const p = edgeLook("compare", { kind, algo: "pixie" });
      const t = edgeLook("compare", { kind, algo: "tog" });
      const b = edgeLook("compare", { kind, algo: "both" });
      expect(t.size).toBeLessThan(p.size);
      expect(t.opacity).toBeLessThan(p.opacity);
      expect(t.color).toBe(p.color);
      expect(b.size).toBe(p.size);
      expect(b.opacity).toBe(p.opacity);
      expect(b.color).toBe(p.color);
    }
  });
});
