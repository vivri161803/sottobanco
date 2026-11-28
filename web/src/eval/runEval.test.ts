import { describe, expect, it } from "vitest";
import { bootstrapCI } from "./metrics";
import { evalCase, evaluate, markdownTable, qualitativeNote } from "./runEval";
import type { Method, TestList } from "./runEval";

const L7: TestList = { key: "l7", label: "Seven", works: ["a", "b", "c", "d", "e", "f", "g"] };

function list(key: string, n: number): TestList {
  return { key, label: key, works: Array.from({ length: n }, (_, i) => `${key}${i}`) };
}

describe("eval/runEval", () => {
  it("T27-A2 evalCase esclude solo i seed e lascia i restanti come bersagli", () => {
    const { input, targets } = evalCase(L7, 3, "v1");
    expect(input.seeds.map((s) => s.id)).toEqual(["a", "b", "c"]);
    expect(targets).toEqual(["d", "e", "f", "g"]);
    expect([...input.exclude].sort()).toEqual(["a", "b", "c"]);
    expect(input.mode).toBe("seeds");
    expect(input.languages).toEqual([]);
    expect(input.genres).toEqual([]);
    expect(input.language_mode).toBe("soft");
    expect(input.graph_version).toBe("v1");
  });

  it("T27-A2 un bersaglio restituito dal metodo conta come colpito", () => {
    const method: Method = () => ["d"];
    const res = evaluate([L7], { m: method }, { q: 3, k: 10, graphVersion: "v1" });
    expect(res.lists).toBe(1);
    expect(res.methods.m.recall.mean).toBeCloseTo(0.25, 10);
    expect(res.methods.m.hit.mean).toBe(1);
  });

  it("T27-A2 il metodo riceve input con exclude pari ai soli seed", () => {
    let seen: string[] = [];
    evaluate([L7], { m: (input) => ((seen = input.exclude), []) }, { q: 3, k: 10, graphVersion: "v1" });
    expect([...seen].sort()).toEqual(["a", "b", "c"]);
  });

  const lists = [list("x", 8), list("y", 8), list("z", 8), list("w", 8)];
  const hitsByList: Record<string, string[]> = {
    x: ["x4", "x5", "x6", "x7"],
    y: ["y4", "y5"],
    z: ["z0", "z1"],
    w: ["w4"],
  };
  const good: Method = (input) => hitsByList[input.seeds[0].id.charAt(0)];
  const same: Method = (input) => hitsByList[input.seeds[0].id.charAt(0)];
  const none: Method = () => [];
  const opts = { q: 4, k: 10, graphVersion: "v" };

  it("T27-A3 evaluate calcola recall e hit rate medi per metodo", () => {
    const res = evaluate(lists, { good, none }, opts);
    expect(res.lists).toBe(4);
    expect(res.methods.good.perList).toEqual([1, 0.5, 0, 0.25]);
    expect(res.methods.good.recall.mean).toBeCloseTo(0.4375, 10);
    expect(res.methods.good.hit.mean).toBeCloseTo(0.75, 10);
    expect(res.methods.none.recall.mean).toBe(0);
    expect(res.methods.none.hit.mean).toBe(0);
  });

  it("T27-A3 gli intervalli contengono la media e usano bootstrapCI con seme 42", () => {
    const res = evaluate(lists, { good }, opts);
    const r = res.methods.good;
    expect(r.recall.ci[0]).toBeLessThanOrEqual(r.recall.mean);
    expect(r.recall.ci[1]).toBeGreaterThanOrEqual(r.recall.mean);
    expect(r.hit.ci[0]).toBeLessThanOrEqual(r.hit.mean);
    expect(r.hit.ci[1]).toBeGreaterThanOrEqual(r.hit.mean);
    expect(r.recall.ci).toEqual(bootstrapCI([1, 0.5, 0, 0.25], 42, 2000));
    expect(r.hit.ci).toEqual(bootstrapCI([1, 1, 0, 1], 42, 2000));
  });

  it("T27-A3 metodi con gli stessi recall per lista hanno lo stesso intervallo", () => {
    const res = evaluate(lists, { good, same }, opts);
    expect(res.methods.same.recall.ci).toEqual(res.methods.good.recall.ci);
    expect(res.methods.same.hit.ci).toEqual(res.methods.good.hit.ci);
  });

  it("T27-A3 seme e ricampionamenti sono configurabili", () => {
    const res = evaluate(lists, { good }, { ...opts, seed: 7, resamples: 100 });
    expect(res.methods.good.recall.ci).toEqual(bootstrapCI([1, 0.5, 0, 0.25], 7, 100));
  });

  it("T27-A3 markdownTable ha una riga per metodo con valori a tre decimali e numero di liste", () => {
    const res = evaluate(lists, { good, none }, opts);
    const md = markdownTable(res, { good: "Pixie", none: "Baseline" });
    const rows = md.split("\n").filter((l) => l.trim().startsWith("|"));
    expect(rows.length).toBe(4);
    const pixie = rows.find((r) => r.includes("Pixie"))!;
    const base = rows.find((r) => r.includes("Baseline"))!;
    const fmt = (m: { mean: number; ci: [number, number] }) =>
      `${m.mean.toFixed(3)} [${m.ci[0].toFixed(3)}, ${m.ci[1].toFixed(3)}]`;
    expect(pixie).toContain(fmt(res.methods.good.recall));
    expect(pixie).toContain(fmt(res.methods.good.hit));
    expect(pixie).toContain("4");
    expect(base).toContain("0.000 [0.000, 0.000]");
    expect(md).toContain("Recall@10");
    expect(md.toLowerCase()).toContain("hit rate@10");
  });

  it("T27-A4 qualitativeNote segnala la valutazione solo qualitativa", () => {
    const note = qualitativeNote({ eval_quantitative: false });
    expect(note).not.toBeNull();
    expect(note!.length).toBeGreaterThan(0);
  });

  it("T27-A4 qualitativeNote è null se quantitativa o senza statistiche", () => {
    expect(qualitativeNote({ eval_quantitative: true })).toBeNull();
    expect(qualitativeNote(null)).toBeNull();
    expect(qualitativeNote({})).toBeNull();
  });
});
