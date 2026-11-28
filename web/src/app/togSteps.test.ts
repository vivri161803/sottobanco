import { describe, expect, it } from "vitest";
import { createTogSteps } from "./togSteps";

const Q1 = "MATCH (b:Book)-[:HAS_SUBJECT]->(s) WHERE b.key IN $frontier RETURN s";
const Q2 = "MATCH (s)<-[:HAS_SUBJECT]-(b:Book) WHERE s.key = $bridge RETURN b";
const Q3 = "MATCH (b:Book)-[:WRITTEN_BY]->(a) WHERE b.key IN $frontier RETURN a";

function twoHops() {
  const t = createTogSteps();
  t.event({ kind: "frontier", hop: 1, keys: ["OL1W", "OL2W"] });
  t.query(Q1);
  t.query(Q2);
  t.event({ kind: "prune", hop: 1, bridges: ["subject:s1"], books: ["OL4W"], pruned: ["subject:s2", "OL5W"] });
  t.event({ kind: "frontier", hop: 2, keys: ["OL4W"] });
  t.query(Q3);
  t.event({ kind: "prune", hop: 2, bridges: ["author:OL1A"], books: ["OL6W"], pruned: [] });
  return t;
}

describe("createTogSteps", () => {
  it("T38-A1 ogni meta-hop diventa un passo con le query eseguite in quel passo", () => {
    const steps = twoHops().steps();
    expect(steps).toHaveLength(2);
    expect(steps[0].i).toBe(1);
    expect(steps[0].cypher).toEqual([Q1, Q2]);
    expect(steps[1].i).toBe(2);
    expect(steps[1].cypher).toEqual([Q3]);
  });

  it("T38-A1 il passo porta ponti e libri scelti e i rami potati", () => {
    const [s1, s2] = twoHops().steps();
    expect(new Set(s1.chosen)).toEqual(new Set(["subject:s1", "OL4W"]));
    expect(new Set(s1.pruned)).toEqual(new Set(["subject:s2", "OL5W"]));
    expect(new Set(s2.chosen)).toEqual(new Set(["author:OL1A", "OL6W"]));
    expect(s2.pruned).toEqual([]);
  });

  it("T38-A1 la vista dei passi espone frontiera, ponti e libri", () => {
    const [v1, v2] = twoHops().views();
    expect(v1).toMatchObject({ i: 1, frontier: ["OL1W", "OL2W"], bridges: ["subject:s1"], books: ["OL4W"] });
    expect(v2).toMatchObject({ i: 2, frontier: ["OL4W"], bridges: ["author:OL1A"], books: ["OL6W"] });
  });

  it("T38-A1 un passo ancora in corso e visibile con frontiera e query ma senza scelte", () => {
    const t = createTogSteps();
    t.event({ kind: "frontier", hop: 1, keys: ["OL1W"] });
    t.query(Q1);
    const [v] = t.views();
    expect(v).toMatchObject({ i: 1, frontier: ["OL1W"], cypher: [Q1], bridges: [], books: [] });
  });

  it("T38-A1 gli eventi non di ToG vengono ignorati", () => {
    const t = createTogSteps();
    t.event({ kind: "done" });
    t.event({ kind: "seed", key: "OL1W" });
    expect(t.steps()).toEqual([]);
  });
});
