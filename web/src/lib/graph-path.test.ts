import { describe, expect, it } from "vitest";
import { pathGraphState } from "./graph-path";
import { explanationHTML } from "./explain";
import { togNotebookHTML } from "../screens/togNotebook";
import type { GraphState } from "./graph-state";
import type { Recommendation } from "../types";

const label = (k: string) => `L:${k}`;

const mkRec = (over: Partial<Recommendation> & Pick<Recommendation, "paths" | "claims">, id = "OL4W", rank = 1): Recommendation => ({
  rank,
  book: { id, title: "T", authors: ["A"], languages: ["eng"], genre: "other", blurb: "" },
  score: 0.9,
  raw_score: 0.9,
  seeds: [],
  via: [],
  explanation: { source: "template", text: "Because of one [c1] and two [c2].", cited: ["c1", "c2"] },
  ...over,
});

const pixieRec = mkRec({
  paths: [
    { id: "p1", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL4W"], weight: 1 },
    { id: "p2", seed: "OL2W", nodes: ["OL2W", "author:a1", "OL4W"], weight: 1 },
    { id: "p3", seed: "OL3W", nodes: ["OL3W", "list:l1", "OL4W"], weight: 1 },
  ],
  claims: [
    { id: "c1", kind: "shared_subject", seed: "OL1W", via: "subject:s1", path: "p1", hint: "" },
    { id: "c2", kind: "shared_subject", seed: "OL2W", via: "author:a1", path: "p2", hint: "" },
  ],
});

const longRec = mkRec({
  paths: [
    { id: "p1", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL9W"], weight: 1 },
    { id: "p2", seed: "OL2W", nodes: ["OL2W", "subject:s2", "OL7W", "author:a2", "OL9W"], weight: 1 },
  ],
  claims: [{ id: "c1", kind: "shared_subject", seed: "OL2W", via: "author:a2", path: "p2", hint: "" }],
}, "OL9W");

const other = mkRec({
  paths: [{ id: "q1", seed: "OL1W", nodes: ["OL1W", "subject:s9", "OL8W"], weight: 1 }],
  claims: [{ id: "c1", kind: "shared_subject", seed: "OL1W", via: "subject:s9", path: "q1", hint: "" }],
}, "OL8W", 2);

const seeds = ["OL1W", "OL2W", "OL3W", "OL5W"];
const run = (rec: Recommendation | null, claim: string | null = null, s = seeds): GraphState =>
  pathGraphState(rec, { seeds: s, claim, label });
const node = (g: GraphState, k: string) => g.nodes.find((n) => n.key === k)!;
const keys = (g: GraphState) => g.nodes.map((n) => n.key).sort();
const pair = (a: string, b: string) => [a, b].sort().join("|");
const edgeSet = (g: GraphState) => g.edges.map((e) => pair(e.source, e.target)).sort();
const positions = (g: GraphState) => Object.fromEntries(g.nodes.map((n) => [n.key, [n.x, n.y]]));

describe("pathGraphState", () => {
  it("T54-A1 senza raccomandazione il grafo e vuoto in modalita path", () => {
    const g = run(null);
    expect(g.mode).toBe("path");
    expect(g.nodes).toHaveLength(0);
    expect(g.edges).toHaveLength(0);
  });

  it("T54-A1 i nodi sono esattamente quelli dei cammini, senza seed non usati", () => {
    const g = run(pixieRec);
    expect(g.mode).toBe("path");
    expect(keys(g)).toEqual(["OL1W", "OL2W", "OL3W", "OL4W", "author:a1", "list:l1", "subject:s1"]);
    expect(g.nodes.find((n) => n.key === "OL5W")).toBeUndefined();
  });

  it("T54-A1 gli archi sono esattamente le coppie consecutive dei cammini", () => {
    const g = run(pixieRec);
    expect(edgeSet(g)).toEqual([
      pair("OL1W", "subject:s1"), pair("subject:s1", "OL4W"),
      pair("OL2W", "author:a1"), pair("author:a1", "OL4W"),
      pair("OL3W", "list:l1"), pair("list:l1", "OL4W"),
    ].sort());
    for (const e of g.edges) expect(e.onPath).toBe(true);
  });

  it("T54-A1 gli archi non sono duplicati se due cammini condividono un tratto", () => {
    const rec = mkRec({
      paths: [
        { id: "p1", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL4W"], weight: 1 },
        { id: "p2", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL4W"], weight: 1 },
      ],
      claims: [],
    });
    const g = run(rec);
    expect(g.nodes).toHaveLength(3);
    expect(g.edges).toHaveLength(2);
  });

  it("T54-A1 tipo, etichetta, seed, rank e tipo di arco dei nodi", () => {
    const g = run(pixieRec);
    expect(node(g, "OL1W")).toMatchObject({ type: "book", label: "L:OL1W" });
    expect(node(g, "author:a1")).toMatchObject({ type: "author", label: "L:author:a1" });
    expect(node(g, "list:l1").type).toBe("list");
    expect(node(g, "subject:s1").state.kind).toBe("subject");
    for (const n of g.nodes) expect(n.state.onPath).toBe(true);
    expect(node(g, "OL1W").state.isSeed).toBe(true);
    expect(node(g, "OL4W").state.isSeed).toBeFalsy();
    expect(node(g, "subject:s1").state.isSeed).toBeFalsy();
    expect(node(g, "OL4W").state.rank).toBe(1);
    expect(node(g, "OL1W").state.rank).toBeUndefined();
    const kind = (a: string, b: string) => g.edges.find((e) => pair(e.source, e.target) === pair(a, b))!.kind;
    expect(kind("OL1W", "subject:s1")).toBe("has_subject");
    expect(kind("OL2W", "author:a1")).toBe("written_by");
    expect(kind("list:l1", "OL4W")).toBe("in_list");
  });

  it("T54-A2 il seed sta nella colonna piu a sinistra e il consiglio nella piu a destra", () => {
    const g = run(pixieRec);
    const x = (k: string) => node(g, k).x;
    expect(x("OL1W")).toBeLessThan(x("subject:s1"));
    expect(x("subject:s1")).toBeLessThan(x("OL4W"));
    expect(x("OL2W")).toBe(x("OL1W"));
    expect(x("OL3W")).toBe(x("OL1W"));
    expect(x("author:a1")).toBe(x("subject:s1"));
    expect(x("list:l1")).toBe(x("subject:s1"));
  });

  it("T54-A2 con cammini di 3 e 5 nodi il consiglio sta nell'ultima colonna e il libro intermedio nella terza", () => {
    const g = run(longRec);
    const x = (k: string) => node(g, k).x;
    expect(x("OL1W")).toBe(x("OL2W"));
    expect(x("subject:s1")).toBe(x("subject:s2"));
    expect(x("OL2W")).toBeLessThan(x("subject:s2"));
    expect(x("subject:s2")).toBeLessThan(x("OL7W"));
    expect(x("OL7W")).toBeLessThan(x("author:a2"));
    expect(x("author:a2")).toBeLessThan(x("OL9W"));
    for (const n of g.nodes) if (n.key !== "OL9W") expect(n.x).toBeLessThan(x("OL9W"));
  });

  it("T54-A2 il consiglio sta nell'ultima colonna anche se un cammino corto lo raggiunge prima", () => {
    const g = run(mkRec({
      paths: [
        { id: "p1", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL4W"], weight: 1 },
        { id: "p2", seed: "OL2W", nodes: ["OL2W", "subject:s2", "OL7W", "author:a2", "OL4W"], weight: 1 },
      ],
      claims: [],
    }));
    for (const n of g.nodes) if (n.key !== "OL4W") expect(n.x).toBeLessThan(node(g, "OL4W").x);
    expect(node(g, "OL4W").x).toBe(Math.max(...g.nodes.map((n) => n.x)));
  });

  it("T54-A2 un nodo in piu cammini a posizioni diverse prende la colonna piu piccola", () => {
    const g = run(mkRec({
      paths: [
        { id: "p1", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL4W"], weight: 1 },
        { id: "p2", seed: "OL2W", nodes: ["OL2W", "author:a2", "subject:s1", "OL7W", "OL4W"], weight: 1 },
      ],
      claims: [],
    }));
    expect(node(g, "subject:s1").x).toBe(node(g, "author:a2").x);
    expect(node(g, "subject:s1").x).toBeGreaterThan(node(g, "OL1W").x);
  });

  it("T54-A2 i nodi della stessa colonna hanno y diverse", () => {
    const g = run(pixieRec);
    for (const col of [["OL1W", "OL2W", "OL3W"], ["subject:s1", "author:a1", "list:l1"]]) {
      const ys = col.map((k) => node(g, k).y);
      expect(new Set(ys).size).toBe(col.length);
    }
  });

  it("T54-A2 le posizioni sono le stesse rifacendo lo stesso run", () => {
    expect(positions(run(pixieRec))).toEqual(positions(run(pixieRec)));
    expect(positions(run(longRec))).toEqual(positions(run(longRec)));
  });

  it("T54-A2 le posizioni non dipendono dall'ordine dei cammini nell'array", () => {
    const shuffled = { ...pixieRec, paths: [...pixieRec.paths].reverse() };
    expect(positions(run(shuffled))).toEqual(positions(run(pixieRec)));
    const shuffledLong = { ...longRec, paths: [...longRec.paths].reverse() };
    expect(positions(run(shuffledLong))).toEqual(positions(run(longRec)));
  });

  it("T54-A3 due raccomandazioni diverse danno grafi con i soli loro nodi", () => {
    const a = run(pixieRec);
    const b = run(other);
    expect(keys(b)).toEqual(["OL1W", "OL8W", "subject:s9"]);
    expect(edgeSet(b)).toEqual([pair("OL1W", "subject:s9"), pair("OL8W", "subject:s9")].sort());
    expect(node(b, "OL8W").state.rank).toBe(2);
    expect(keys(a)).not.toContain("OL8W");
    expect(keys(a)).not.toEqual(keys(b));
  });

  it("T54-A3 il ponte dell'affermazione scelta e evidenziato e gli altri no", () => {
    const g = run(pixieRec, "c1");
    expect(node(g, "subject:s1").state.isBridge).toBe(true);
    expect(node(g, "author:a1").state.isBridge).toBeFalsy();
    expect(g.nodes.filter((n) => n.state.isBridge)).toHaveLength(1);
    expect(g.nodes).toHaveLength(7);
  });

  it("T54-A3 senza affermazione o con affermazione sconosciuta nessun ponte e evidenziato", () => {
    expect(run(pixieRec, null).nodes.some((n) => n.state.isBridge)).toBe(false);
    expect(run(pixieRec, "zzz").nodes.some((n) => n.state.isBridge)).toBe(false);
  });

  it("T54-A3 la frase che cita l'affermazione si evidenzia insieme al ponte", () => {
    const html = explanationHTML(pixieRec.explanation.text, "c1");
    expect(html).toMatch(/data-claim="c1" aria-expanded="true"/);
    expect(html).toMatch(/data-claim="c2" aria-expanded="false"/);
  });

  it("T54-A4 un cammino ToG di 5 nodi segue le stesse regole di Pixie", () => {
    const g = run(longRec, "c1");
    expect(g.mode).toBe("path");
    expect(keys(g)).toEqual(["OL1W", "OL2W", "OL7W", "OL9W", "author:a2", "subject:s1", "subject:s2"]);
    expect(g.edges).toHaveLength(6);
    expect(node(g, "OL9W").state.rank).toBe(1);
    expect(node(g, "author:a2").state.isBridge).toBe(true);
    expect(node(g, "OL7W").state.isSeed).toBeFalsy();
  });

  it("T54-A4 il pannello dei passi di ToG resta in testo con frontiera, scelte, potature e query", () => {
    const html = togNotebookHTML([{
      i: 1, cypher: ["MATCH (b:Book) RETURN b"], chosen: ["subject:s1", "OL4W"], pruned: ["subject:s2", "OL5W"],
      frontier: ["OL1W", "OL2W"], bridges: ["subject:s1"], books: ["OL4W"],
    }], label);
    for (const t of ["L:OL1W", "L:subject:s1", "L:OL4W", "L:subject:s2", "L:OL5W", "MATCH (b:Book) RETURN b"]) expect(html).toContain(t);
  });
});
