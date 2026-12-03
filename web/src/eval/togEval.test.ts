import { describe, expect, it } from "vitest";
import { bootstrapCI } from "./metrics";
import {
  TOG_EVAL_MAX_LISTS,
  evalReportMarkdown,
  evaluate,
  evaluateAsync,
  formatMetric,
  runCitations,
  togCallEstimate,
  togEvalLists,
} from "./runEval";
import type { AsyncMethod, Method, TestList } from "./runEval";
import type { Recommendation, RunResult } from "../types";

function list(key: string, n = 8): TestList {
  return { key, label: key, works: Array.from({ length: n }, (_, i) => `${key}${i}`) };
}

function many(n: number): TestList[] {
  return Array.from({ length: n }, (_, i) => list(`l${i}`));
}

function rec(source: "llm" | "template", fallback?: boolean): Recommendation {
  return {
    rank: 1,
    book: { id: "b", title: "t", authors: [], languages: [], genre: "other", blurb: "" },
    score: 1,
    raw_score: 1,
    seeds: [],
    via: [],
    paths: [],
    claims: [],
    explanation: { source, text: "x", cited: [], ...(fallback === undefined ? {} : { fallback }) },
  } as unknown as Recommendation;
}

function run(recs: Recommendation[]): RunResult {
  return { recommendations: recs } as unknown as RunResult;
}

describe("eval/togEval", () => {
  it("T50-A3 togEvalLists con 34 liste le prende tutte", () => {
    const l = many(34);
    expect(TOG_EVAL_MAX_LISTS).toBe(50);
    expect(togEvalLists(l)).toEqual(l);
  });

  it("T50-A3 togEvalLists con 60 liste prende le prime 50 in ordine", () => {
    const l = many(60);
    const sub = togEvalLists(l);
    expect(sub).toHaveLength(50);
    expect(sub.map((x) => x.key)).toEqual(l.slice(0, 50).map((x) => x.key));
  });

  const lists = [list("x"), list("y"), list("z"), list("w")];
  const hitsByList: Record<string, string[]> = {
    x: ["x4", "x5", "x6", "x7"],
    y: ["y4", "y5"],
    z: ["z0", "z1"],
    w: ["w4"],
  };
  const pick = (input: { seeds: { id: string }[] }) => hitsByList[input.seeds[0].id.charAt(0)];
  const sync: Method = (input) => pick(input);
  const none: Method = () => [];
  const opts = { q: 4, k: 10, graphVersion: "v" };

  it("T50-A3 evaluateAsync dà le stesse metriche di evaluate per i metodi sincroni", async () => {
    const asyncM: AsyncMethod = async (input) => pick(input);
    const expected = evaluate(lists, { sync, none }, opts);
    const res = await evaluateAsync(lists, { sync, none, tog: asyncM }, opts);
    expect(res.lists).toBe(4);
    expect(res.methods.sync.perList).toEqual(expected.methods.sync.perList);
    expect(res.methods.sync.recall).toEqual(expected.methods.sync.recall);
    expect(res.methods.sync.hit).toEqual(expected.methods.sync.hit);
    expect(res.methods.none.recall).toEqual(expected.methods.none.recall);
    expect(res.methods.tog.perList).toEqual([1, 0.5, 0, 0.25]);
  });

  it("T50-A3 evaluateAsync usa gli stessi indici di bootstrap per tutti i metodi", async () => {
    const asyncM: AsyncMethod = async (input) => pick(input);
    const res = await evaluateAsync(lists, { sync, tog: asyncM }, opts);
    expect(res.methods.tog.recall.ci).toEqual(res.methods.sync.recall.ci);
    expect(res.methods.tog.hit.ci).toEqual(res.methods.sync.hit.ci);
    expect(res.methods.tog.recall.ci).toEqual(bootstrapCI([1, 0.5, 0, 0.25], 42, 2000));
  });

  it("T50-A3 evaluateAsync passa a ogni metodo lo stesso input", async () => {
    const seen: string[][] = [];
    const a: AsyncMethod = async (input) => (seen.push(input.exclude.slice().sort()), []);
    const b: Method = (input) => (seen.push(input.exclude.slice().sort()), []);
    await evaluateAsync([list("x")], { a, b }, { q: 3, k: 10, graphVersion: "v" });
    expect(seen).toEqual([["x0", "x1", "x2"], ["x0", "x1", "x2"]]);
  });

  it("T50-A3 evaluateAsync calcola le citazioni per il metodo che restituisce RankedRun", async () => {
    const values = [1, 0.5, null, 0];
    const tog: AsyncMethod = async (input) => {
      const idx = ["x", "y", "z", "w"].indexOf(input.seeds[0].id.charAt(0));
      return { ranked: pick(input), citations: values[idx] };
    };
    const res = await evaluateAsync(lists, { sync, tog }, opts);
    const c = res.methods.tog.citations!;
    expect(c.mean).toBeCloseTo(0.5, 10);
    expect(c.ci).toEqual(bootstrapCI([1, 0.5, 0], 42, 2000));
    expect(res.methods.sync.citations).toBeUndefined();
  });

  it("T50-A3 le citazioni sono assenti se nessuna lista ha un valore", async () => {
    const tog: AsyncMethod = async (input) => ({ ranked: pick(input), citations: null });
    const res = await evaluateAsync(lists, { tog }, opts);
    expect(res.methods.tog.citations).toBeUndefined();
  });

  it("T50-A3 runCitations è la quota di spiegazioni LLM tentate con citazioni valide", () => {
    const r = run([rec("llm"), rec("llm"), rec("llm"), rec("template", true), rec("template")]);
    expect(runCitations(r)).toBeCloseTo(0.75, 10);
  });

  it("T50-A3 runCitations vale 1 se tutte le spiegazioni LLM passano e 0 se tutte ripiegano", () => {
    expect(runCitations(run([rec("llm"), rec("llm")]))).toBe(1);
    expect(runCitations(run([rec("template", true), rec("template", true)]))).toBe(0);
  });

  it("T50-A3 runCitations è null senza spiegazioni LLM tentate", () => {
    expect(runCitations(run([]))).toBeNull();
    expect(runCitations(run([rec("template"), rec("template", false)]))).toBeNull();
  });

  it("T50-A3 togCallEstimate per 50 liste con q=3 dà 250 chiamate", () => {
    expect(togCallEstimate(50, 3)).toEqual({
      lists: 50,
      calls: 250,
      tokens: [750000, 1500000],
    });
  });

  it("T50-A3 togCallEstimate limita le liste a 50 e conta quelle disponibili se meno", () => {
    expect(togCallEstimate(60, 3).lists).toBe(50);
    expect(togCallEstimate(34, 3)).toEqual({ lists: 34, calls: 170, tokens: [510000, 1020000] });
  });

  it("T50-A3 togCallEstimate con q maggiore di N conta una chiamata in più per run", () => {
    expect(togCallEstimate(50, 5)).toEqual({ lists: 50, calls: 300, tokens: [900000, 1800000] });
    expect(togCallEstimate(10, 5, 5).calls).toBe(50);
  });

  it("T50-A3 evalReportMarkdown mostra i tre metodi sulle stesse liste e la riga su tutte", async () => {
    const withCit: AsyncMethod = async (input) => ({ ranked: pick(input), citations: 0.5 });
    const main = await evaluateAsync(lists.slice(0, 3), { pixie: sync, tog: withCit, base: none }, opts);
    const all = evaluate(lists, { pixie: sync, base: none }, opts);
    const md = evalReportMarkdown(
      { main, all },
      { pixie: "Pixie", tog: "ToG", base: "Baseline" },
    );
    const rows = md.split("\n").filter((l) => l.trim().startsWith("|"));
    expect(rows).toHaveLength(2 + 5);
    expect(rows[0]).toContain("Method");
    expect(rows[0]).toContain("Lists");
    expect(rows[0]).toContain("Recall@10");
    expect(rows[0].toLowerCase()).toContain("hit rate@10");
    expect(rows[0].toLowerCase()).toContain("valid citations");

    const body = rows.slice(2);
    expect(body[0]).toContain("Pixie");
    expect(body[1]).toContain("ToG");
    expect(body[2]).toContain("Baseline");
    for (const r of body.slice(0, 3)) expect(r).toMatch(/\|\s*3\s*\|/);
    expect(body[1]).toContain(formatMetric(main.methods.tog.recall));
    expect(body[1]).toContain(formatMetric(main.methods.tog.hit));
    expect(body[1]).toContain(formatMetric(main.methods.tog.citations!));
    expect(body[0]).toContain("—");
    expect(body[2]).toContain("—");

    expect(body[3]).toContain("Pixie");
    expect(body[4]).toContain("Baseline");
    for (const r of body.slice(3)) {
      expect(r.toLowerCase()).toContain("all lists");
      expect(r).toMatch(/\|\s*4\s*\|/);
    }
    expect(body[3]).toContain(formatMetric(all.methods.pixie.recall));
    expect(body[4]).toContain(formatMetric(all.methods.base.hit));
  });
});
