import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { memStorage } from "../test/memStorage";
import { importSnapshot, type Execute, type Rows } from "./relateImport";
import { createRelateService } from "./relateService";
import { createRunWriter } from "./runWriter";
import { createUserStore, type UserStoreRelate } from "./userStore";
import { savedStepViews } from "./togSteps";
import { historyHTML } from "../screens/history";
import { runNotebookHTML } from "../screens/togNotebook";
import { pathGraphState } from "../lib/graph-path";
import type { Snapshot } from "./snapshot";
import type { Recommendation, RunResult, SessionInput } from "../types";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

const noop = () => {};

function memoryExecute(): Execute {
  const db = new RelateDb();
  return (cypher, params) => {
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as { rows?: Rows; error?: string };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
}

const relateOf = (execute: Execute): UserStoreRelate => ({ request: async (_type, payload) => execute(payload.cypher, payload.params) });

function snapshotWithout(drop: string[]): Snapshot {
  const base = fixtureSnapshot();
  const keep = (key: string) => !drop.includes(key);
  return {
    ...base,
    version: "ol-fixture-v2",
    works: base.works.filter((w) => keep(w.key)),
    authors: base.authors.filter((a) => keep(a.key)),
    subjects: base.subjects.filter((s) => keep(s.key)),
    lists: base.lists.filter((l) => keep(l.key)),
    edges: {
      WRITTEN_BY: base.edges.WRITTEN_BY.filter(([a, b]) => keep(a) && keep(b)),
      HAS_SUBJECT: base.edges.HAS_SUBJECT.filter(([a, b]) => keep(a) && keep(b)),
      IN_LIST: base.edges.IN_LIST.filter(([a, b]) => keep(a) && keep(b)),
    },
  };
}

const existingKeys = (snapshot: Snapshot) =>
  new Set([...snapshot.works, ...snapshot.authors, ...snapshot.subjects, ...snapshot.lists].map((n) => n.key));

const INPUT: SessionInput = {
  mode: "seeds",
  seeds: [{ id: "OL1W", rank: 1, w: 1 }, { id: "OL2W", rank: 2, w: 0.5 }],
  languages: ["eng"],
  language_mode: "soft",
  genres: [],
  exclude: [],
  intent: "",
  graph_version: "ol-fixture-v1",
};

function rec(rank: number, id: string, paths: Recommendation["paths"], claims: Recommendation["claims"], explanation: Recommendation["explanation"]): Recommendation {
  return {
    rank,
    book: { id, title: `Book ${id}`, authors: [], languages: ["eng"], genre: "other", blurb: "" },
    score: 1 / rank,
    raw_score: 1 / rank,
    seeds: [{ id: "OL1W", share: 1 }],
    via: [],
    paths,
    claims,
    explanation,
  };
}

const RECS: Recommendation[] = [
  rec(
    1,
    "OL4W",
    [
      { id: "p1", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL4W"], weight: 1 },
      { id: "p2", seed: "OL2W", nodes: ["OL2W", "author:OL2A", "OL4W"], weight: 0.5 },
    ],
    [
      { id: "c1", kind: "shared_subject", seed: "OL1W", via: "subject:s1", path: "p1", hint: "both are about Subject 1" },
      { id: "c2", kind: "same_author", seed: "OL2W", via: "author:OL2A", path: "p2", hint: "same author" },
    ],
    { source: "llm", text: "Because of Subject 1 [c1] and Bruno Pen [c2].", cited: ["c1", "c2"] },
  ),
  rec(
    2,
    "OL6W",
    [{ id: "p3", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL6W"], weight: 1 }],
    [{ id: "c1", kind: "shared_subject", seed: "OL1W", via: "subject:s1", path: "p3", hint: "both are about Subject 1" }],
    { source: "template", text: "Template text for OL6W.", cited: [], fallback: true },
  ),
];

const PIXIE_RUN: RunResult = {
  run: {
    id: "run_20261128_01",
    algo: "pixie",
    graph_version: "ol-fixture-v1",
    params: { k: 2 },
    started_at: "2026-11-28T10:00:00.000Z",
    duration_ms: 5,
    llm: { used: false, model: null, calls: 0 },
  },
  profile: { seeds: [{ id: "OL1W", title: "Book 1", rank: 1, w: 1 }, { id: "OL2W", title: "Book 2", rank: 2, w: 0.5 }], languages: ["eng"], language_mode: "soft", genres: [] },
  recommendations: RECS,
  trace: { kind: "pixie", steps_total: 10, steps_per_seed: { OL1W: 5, OL2W: 5 }, early_stopped: false },
};

const TOG_RUN: RunResult = {
  run: {
    id: "run_20261128_02",
    algo: "tog",
    graph_version: "ol-fixture-v1",
    params: { k: 2 },
    started_at: "2026-11-28T10:01:00.000Z",
    duration_ms: 7,
    llm: { used: true, model: "m", calls: 3 },
  },
  profile: PIXIE_RUN.profile,
  recommendations: RECS,
  trace: {
    kind: "tog",
    steps: [
      { i: 1, cypher: ["MATCH (a) RETURN a", "MATCH (b) RETURN b"], chosen: ["subject:s1", "OL4W"], pruned: ["author:OL1A"] },
      { i: 2, cypher: ["MATCH (c) RETURN c"], chosen: ["author:OL2A", "OL6W"], pruned: ["list:OL1L", "OL5W"] },
    ],
  },
};

const labelOf = (key: string) => `L(${key})`;

async function source() {
  const execute = memoryExecute();
  importSnapshot(execute, fixtureSnapshot());
  const relate = relateOf(execute);
  const store = createUserStore(relate, () => "2026-11-28T09:00:00.000Z");
  await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
  await store.addToLibrary("OL1W", "onboarding");
  const writer = createRunWriter(relate, () => "2026-11-28T10:00:00.000Z");
  const sid = await writer.startSession(INPUT);
  await writer.writeRun(sid, PIXIE_RUN);
  await writer.writeRun(sid, TOG_RUN);
  const service = createRelateService({
    acquireLock: async () => true,
    openStore: async () => execute,
    loadSnapshot: async () => fixtureSnapshot(),
    backup: memStorage(),
  });
  const text = JSON.stringify(await service.handle("export", {}, noop));
  return { store, sid, text };
}

async function imported(text: string, snapshot: Snapshot = fixtureSnapshot()) {
  const execute = memoryExecute();
  importSnapshot(execute, snapshot);
  const service = createRelateService({
    acquireLock: async () => true,
    openStore: async () => execute,
    loadSnapshot: async () => snapshot,
    backup: memStorage(),
  });
  await service.handle("importUser", { text }, noop);
  return createUserStore(relateOf(execute), () => "2026-12-01T09:00:00.000Z");
}

describe("T65 riaprire un run salvato", () => {
  it("T65-A1 lo storico porta gli id dei run e le righe linkano a #/run/<id>", async () => {
    const src = await source();
    const store = await imported(src.text);
    const [session] = await store.history();
    expect(session!.runs.map((r) => r.id).sort()).toEqual(["run_20261128_01", "run_20261128_02"]);
    expect(session!.runs.find((r) => r.id === "run_20261128_01")!.algo).toBe("pixie");
    const html = historyHTML([session!], (k) => k);
    expect(html).toContain('href="#/run/run_20261128_01"');
    expect(html).toContain('href="#/run/run_20261128_02"');
  });

  it("T65-A1 un run Pixie riletto da Relate ha raccomandazioni in ordine con spiegazione e affermazioni", async () => {
    const src = await source();
    const result = await src.store.runResult("run_20261128_01");
    expect(result).not.toBeNull();
    expect(result!.run).toMatchObject({ id: "run_20261128_01", algo: "pixie", graph_version: "ol-fixture-v1", started_at: "2026-11-28T10:00:00.000Z" });
    expect(result!.profile.seeds.map((s) => s.id)).toEqual(["OL1W", "OL2W"]);
    expect(result!.recommendations.map((r) => r.rank)).toEqual([1, 2]);
    expect(result!.recommendations.map((r) => r.book.id)).toEqual(["OL4W", "OL6W"]);
    const [first, second] = result!.recommendations;
    expect(first!.explanation).toEqual(RECS[0]!.explanation);
    expect(second!.explanation).toEqual(RECS[1]!.explanation);
    expect(first!.claims).toEqual(RECS[0]!.claims);
    expect(first!.paths).toEqual(RECS[0]!.paths);
    expect(first!.score).toBeCloseTo(1);
  });

  it("T65-A1 un run Pixie importato ha raccomandazioni in ordine con testo, claims e cammini", async () => {
    const src = await source();
    const store = await imported(src.text);
    const result = await store.runResult("run_20261128_01");
    expect(result).not.toBeNull();
    expect(result!.recommendations.map((r) => r.rank)).toEqual([1, 2]);
    expect(result!.recommendations.map((r) => r.book.id)).toEqual(["OL4W", "OL6W"]);
    result!.recommendations.forEach((r, i) => {
      expect(r.explanation.text).toBe(RECS[i]!.explanation.text);
      expect(r.explanation.source).toBe(RECS[i]!.explanation.source);
      expect(r.claims).toEqual(RECS[i]!.claims);
      expect(r.paths).toEqual(RECS[i]!.paths);
    });
  });

  it("T65-A1 selezionando una raccomandazione il grafo mostra i suoi cammini", async () => {
    const src = await source();
    const store = await imported(src.text);
    const result = await store.runResult("run_20261128_01");
    const first = result!.recommendations[0]!;
    const state = pathGraphState(first, { seeds: ["OL1W", "OL2W"], claim: null, label: labelOf });
    expect(state.nodes.map((n) => n.key).sort()).toEqual(["OL1W", "OL2W", "OL4W", "author:OL2A", "subject:s1"]);
    expect(state.edges).toHaveLength(4);
  });

  it("T65-A1 lo stesso run letto dallo store di origine è uguale a quello importato", async () => {
    const src = await source();
    const store = await imported(src.text);
    const normalise = (r: RunResult | null) =>
      r && {
        ...r,
        recommendations: r.recommendations.map((x) => ({ ...x, explanation: { source: x.explanation.source, text: x.explanation.text } })),
      };
    expect(normalise(await store.runResult("run_20261128_01"))).toEqual(normalise(await src.store.runResult("run_20261128_01")));
  });

  it("T65-A2 un run ToG riletto ha i passi nell'ordine con cypher, scelti e messi da parte", async () => {
    const src = await source();
    const store = await imported(src.text);
    const result = await store.runResult("run_20261128_02");
    expect(result!.run.algo).toBe("tog");
    expect(result!.trace.kind).toBe("tog");
    const steps = (result!.trace as { kind: "tog"; steps: { i: number; cypher: string[]; chosen: string[]; pruned: string[] }[] }).steps;
    expect(steps.map((s) => s.i)).toEqual([1, 2]);
    expect(steps[0]).toMatchObject({ cypher: ["MATCH (a) RETURN a", "MATCH (b) RETURN b"], chosen: ["subject:s1", "OL4W"], pruned: ["author:OL1A"] });
    expect(steps[1]).toMatchObject({ cypher: ["MATCH (c) RETURN c"], chosen: ["author:OL2A", "OL6W"], pruned: ["list:OL1L", "OL5W"] });
  });

  it("T65-A2 le viste dei passi salvati hanno frontiera, ponti e libri", async () => {
    const src = await source();
    const store = await imported(src.text);
    const result = await store.runResult("run_20261128_02");
    const views = savedStepViews(result!);
    expect(views.map((v) => v.i)).toEqual([1, 2]);
    expect(views[0]).toMatchObject({ frontier: ["OL1W", "OL2W"], bridges: ["subject:s1"], books: ["OL4W"] });
    expect(views[1]).toMatchObject({ frontier: ["OL4W"], bridges: ["author:OL2A"], books: ["OL6W"] });
  });

  it("T65-A2 il taccuino mostra i passi con i libri scelti e la finestra di ogni passo ha tutto il salvato", async () => {
    const src = await source();
    const store = await imported(src.text);
    const result = await store.runResult("run_20261128_02");
    const html = runNotebookHTML("tog", savedStepViews(result!), labelOf, {});
    expect(html).toContain("The bookseller's notebook");
    expect(html).toContain("Step 1");
    expect(html).toContain("Step 2");
    expect(html).toContain("L(OL4W)");
    expect(html).toContain("L(OL6W)");
    expect(html).toContain('data-step-dialog="1"');
    expect(html).toContain('data-step-dialog="2"');
    for (const needle of ["L(OL1W)", "L(OL2W)", "L(subject:s1)", "L(author:OL1A)", "L(list:OL1L)", "L(OL5W)", "MATCH (a) RETURN a", "MATCH (b) RETURN b", "MATCH (c) RETURN c"]) {
      expect(html).toContain(needle);
    }
    expect(html).not.toContain("data-memory-dialog");
  });

  it("T65-A2 un run Pixie non ha passi da mostrare", async () => {
    const src = await source();
    const result = await src.store.runResult("run_20261128_01");
    expect(savedStepViews(result!)).toEqual([]);
  });

  it("T65-A3 con un libro uscito dal catalogo la raccomandazione ha il titolo salvato", async () => {
    const src = await source();
    const catalogue = snapshotWithout(["OL4W"]);
    const store = await imported(src.text, catalogue);
    const result = await store.runResult("run_20261128_01");
    expect(result).not.toBeNull();
    expect(result!.recommendations.map((r) => r.rank)).toEqual([1, 2]);
    expect(result!.recommendations[0]!.book).toMatchObject({ id: "OL4W", title: "Book OL4W" });
    expect(result!.recommendations[0]!.explanation.text).toBe(RECS[0]!.explanation.text);
  });

  it("T65-A3 il grafo mostra solo i nodi che esistono ancora", async () => {
    const src = await source();
    const catalogue = snapshotWithout(["OL4W"]);
    const store = await imported(src.text, catalogue);
    const result = await store.runResult("run_20261128_01");
    const exists = existingKeys(catalogue);
    const state = pathGraphState(result!.recommendations[0]!, { seeds: ["OL1W", "OL2W"], claim: null, label: labelOf, exists: (key: string) => exists.has(key) });
    const keys = state.nodes.map((n) => n.key).sort();
    expect(keys).toEqual(["OL1W", "OL2W", "author:OL2A", "subject:s1"]);
    for (const edge of state.edges) {
      expect(keys).toContain(edge.source);
      expect(keys).toContain(edge.target);
    }
    expect(state.edges.length).toBe(2);
  });

  it("T65-A3 senza il filtro di esistenza il grafo disegna tutti i nodi dei cammini", async () => {
    const src = await source();
    const result = await src.store.runResult("run_20261128_01");
    const state = pathGraphState(result!.recommendations[0]!, { seeds: ["OL1W"], claim: null, label: labelOf });
    expect(state.nodes.map((n) => n.key)).toContain("OL4W");
  });

  it("T65-A4 un id di run che non esiste dà null", async () => {
    const src = await source();
    expect(await src.store.runResult("run_20990101_99")).toBeNull();
    const store = await imported(src.text);
    expect(await store.runResult("run_20990101_99")).toBeNull();
    expect(await store.runResult("")).toBeNull();
  });
});
