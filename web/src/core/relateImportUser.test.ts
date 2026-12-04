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
import type { Snapshot } from "./snapshot";
import type { ExportV1, Recommendation, RunResult, SessionInput } from "../types";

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

function rec(rank: number, id: string, paths: Recommendation["paths"]): Recommendation {
  return {
    rank,
    book: { id, title: `Book ${id}`, authors: [], languages: ["eng"], genre: "other", blurb: "" },
    score: 1 / rank,
    raw_score: 1 / rank,
    seeds: [{ id: "OL1W", share: 1 }],
    via: [],
    paths,
    claims: [],
    explanation: { source: "template", text: `Because of ${id}.`, cited: [] },
  };
}

const RUN: RunResult = {
  run: {
    id: "run_20261128_01",
    algo: "tog",
    graph_version: "ol-fixture-v1",
    params: { k: 2 },
    started_at: "2026-11-28T10:00:00.000Z",
    duration_ms: 5,
    llm: { used: false, model: null, calls: 0 },
  },
  profile: { seeds: [{ id: "OL1W", title: "Book 1", rank: 1, w: 1 }], languages: ["eng"], language_mode: "soft", genres: [] },
  recommendations: [
    rec(1, "OL4W", [
      { id: "p1", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL4W"], weight: 1 },
      { id: "p2", seed: "OL1W", nodes: ["OL2W", "author:OL2A", "OL4W"], weight: 0.5 },
    ]),
    rec(2, "OL6W", [{ id: "p3", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL6W"], weight: 1 }]),
  ],
  trace: { kind: "tog", steps: [{ i: 1, cypher: "MATCH (n) RETURN n", chosen: ["OL4W"], pruned: [] }] } as never,
};

function serviceOn(execute: Execute, snapshot: Snapshot = fixtureSnapshot()) {
  const service = createRelateService({
    acquireLock: async () => true,
    openStore: async () => execute,
    loadSnapshot: async () => snapshot,
    backup: memStorage(),
  });
  const client = { request: (type: string, payload: unknown) => service.handle(type, payload, noop) as Promise<never> };
  return { service, client };
}

async function source() {
  const execute = memoryExecute();
  importSnapshot(execute, fixtureSnapshot());
  const relate = relateOf(execute);
  const store = createUserStore(relate, () => "2026-11-28T09:00:00.000Z");
  await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
  await store.addToLibrary("OL1W", "onboarding");
  await store.addToLibrary("OL2W", "search");
  const writer = createRunWriter(relate, () => "2026-11-28T10:00:00.000Z");
  const sid = await writer.startSession(INPUT);
  await writer.writeRun(sid, RUN);
  await store.addFeedback("run_20261128_01_1", "like");
  await store.addFeedback("run_20261128_01_2", "dislike");
  const exported = (await serviceOn(execute).service.handle("export", {}, noop)) as ExportV1;
  return { store, sid, exported, text: JSON.stringify(exported) };
}

async function target(snapshot: Snapshot = fixtureSnapshot()) {
  const execute = memoryExecute();
  importSnapshot(execute, snapshot);
  const store = createUserStore(relateOf(execute), () => "2026-12-01T09:00:00.000Z");
  const { service, client } = serviceOn(execute, snapshot);
  return { execute, store, service, client };
}

const importText = (service: ReturnType<typeof serviceOn>["service"], text: string) => service.handle("importUser", { text }, noop);
const count = (execute: Execute, label: string) => Number(execute(`MATCH (n:${label}) RETURN count(n) AS c`)[0]?.c ?? 0);

describe("T63 importare un export nell'app", () => {
  it("T63-A1 lo storico, il confronto e il profilo dopo l'import sono come quelli di origine", async () => {
    const src = await source();
    const dst = await target();
    await importText(dst.service, src.text);
    const history = await dst.store.history();
    expect(history).toHaveLength(1);
    expect(history).toEqual(await src.store.history());
    expect(history[0]!.liked).toBe(1);
    const compare = await dst.store.compareSession(src.sid);
    expect(compare).not.toBeNull();
    expect(compare!.tog.map((r) => r.workKey)).toEqual(["OL4W", "OL6W"]);
    expect(compare).toEqual(await src.store.compareSession(src.sid));
    const evidence = await dst.store.profileEvidence();
    expect(evidence.length).toBeGreaterThan(0);
    expect(evidence).toEqual(await src.store.profileEvidence());
  });

  it("T63-A1 prove, passi di ToG e giudizi arrivano nello store", async () => {
    const src = await source();
    const dst = await target();
    await importText(dst.service, src.text);
    expect(count(dst.execute, "Step")).toBe(1);
    expect(count(dst.execute, "Rec")).toBe(2);
    expect(dst.execute("MATCH (x:Rec)-[e:EVIDENCE]->(n) RETURN x.id AS i").length).toBeGreaterThan(0);
    const feedback = dst.execute("MATCH (:User)-[f:FEEDBACK]->(x:Rec) RETURN x.id AS i, f.value AS v ORDER BY i");
    expect(feedback.map((r) => `${r.i}:${r.v}`)).toEqual(["run_20261128_01_1:like", "run_20261128_01_2:dislike"]);
  });

  it("T63-A1 l'helper dell'app importa il testo del file e riporta quante sessioni sono entrate", async () => {
    const src = await source();
    const dst = await target();
    const { importFile } = await import("../app/importData");
    const outcome = await importFile(dst.client as never, src.text);
    expect(outcome.ok).toBe(true);
    expect((outcome as { sessions: number }).sessions).toBe(1);
    expect((outcome as { missing: number }).missing).toBe(0);
    expect(await dst.store.history()).toHaveLength(1);
  });

  it("T63-A2 lo stesso file importato due volte non crea doppioni", async () => {
    const src = await source();
    const dst = await target();
    await importText(dst.service, src.text);
    const once = await dst.service.handle("export", {}, noop);
    await importText(dst.service, src.text);
    expect(await dst.store.history()).toHaveLength(1);
    expect(count(dst.execute, "Session")).toBe(1);
    expect(count(dst.execute, "Run")).toBe(1);
    expect(count(dst.execute, "Rec")).toBe(2);
    expect(count(dst.execute, "Step")).toBe(1);
    expect(dst.execute("MATCH (:User)-[f:FEEDBACK]->(:Rec) RETURN f")).toHaveLength(2);
    expect(dst.execute("MATCH (:User)-[c:CANDIDATE]->(:Work) RETURN c")).toHaveLength(3);
    expect(await dst.service.handle("export", {}, noop)).toEqual(once);
  });

  it("T63-A3 un file che non è JSON è rifiutato e lo store non cambia", async () => {
    const dst = await target();
    await dst.store.addToLibrary("OL3W", "search");
    const before = await dst.service.handle("export", {}, noop);
    await expect(importText(dst.service, "{not json")).rejects.toThrow(/not a valid/i);
    expect(await dst.service.handle("export", {}, noop)).toEqual(before);
  });

  it("T63-A3 un JSON con un altro format o con campi mancanti è rifiutato e lo store non cambia", async () => {
    const src = await source();
    const dst = await target();
    await dst.store.addToLibrary("OL3W", "search");
    const before = await dst.service.handle("export", {}, noop);
    const { sessions: _s, ...withoutSessions } = src.exported;
    const { library: _l, ...withoutLibrary } = src.exported;
    const broken = { ...src.exported, sessions: [{ ...src.exported.sessions[0], runs: undefined }] };
    const bad = [
      JSON.stringify({ ...src.exported, format: "other-service-v1" }),
      JSON.stringify(withoutSessions),
      JSON.stringify(withoutLibrary),
      JSON.stringify(broken),
      JSON.stringify([]),
      "null",
      "{}",
    ];
    for (const text of bad) {
      await expect(importText(dst.service, text), text.slice(0, 40)).rejects.toThrow(/not a valid/i);
      expect(await dst.service.handle("export", {}, noop)).toEqual(before);
    }
    expect(await dst.store.history()).toEqual([]);
  });

  it("T63-A3 l'helper dell'app dice che il file non è valido", async () => {
    const dst = await target();
    const { importFile } = await import("../app/importData");
    const outcome = await importFile(dst.client as never, "{not json");
    expect(outcome.ok).toBe(false);
    expect((outcome as { message: string }).message).toMatch(/not a valid/i);
    expect(count(dst.execute, "Session")).toBe(0);
  });

  it("T63-A4 con un catalogo diverso le sessioni entrano e gli archi si ricreano solo dove i libri esistono", async () => {
    const src = await source();
    const dst = await target(snapshotWithout(["OL2W", "OL4W"]));
    await importText(dst.service, src.text);
    const history = await dst.store.history();
    expect(history).toHaveLength(1);
    expect(history[0]!.liked).toBe(1);
    expect(count(dst.execute, "Rec")).toBe(2);
    expect(count(dst.execute, "Run")).toBe(1);
    const seeds = dst.execute("MATCH (:Session)-[:SEEDED_BY]->(w) RETURN w.key AS k");
    expect(seeds.map((r) => r.k)).toEqual(["OL1W"]);
    const of = dst.execute("MATCH (x:Rec)-[:OF]->(w) RETURN w.key AS k");
    expect(of.map((r) => r.k)).toEqual(["OL6W"]);
    const library = dst.execute("MATCH (:User)-[:CANDIDATE]->(w) RETURN w.key AS k");
    expect(library.map((r) => r.k).sort()).toEqual(["OL1W"]);
  });

  it("T63-A4 il risultato dice quanti libri non ha trovato", async () => {
    const src = await source();
    const dst = await target(snapshotWithout(["OL2W", "OL4W"]));
    const result = (await importText(dst.service, src.text)) as { sessions: number; missing: number };
    expect(result.sessions).toBe(1);
    expect(result.missing).toBe(2);
  });

  it("T63-A4 l'helper dell'app mostra nel messaggio il numero di libri non trovati", async () => {
    const src = await source();
    const dst = await target(snapshotWithout(["OL2W", "OL4W"]));
    const { importFile } = await import("../app/importData");
    const outcome = await importFile(dst.client as never, src.text);
    expect(outcome.ok).toBe(true);
    expect((outcome as { missing: number }).missing).toBe(2);
    const message = (outcome as { message: string }).message;
    expect(message).toContain("2");
    expect(message).toMatch(/book/i);
  });

  it("T63-A5 dopo un import riuscito Forget everything cancella anche i dati importati", async () => {
    const src = await source();
    const dst = await target();
    await importText(dst.service, src.text);
    expect(await dst.store.history()).toHaveLength(1);
    await dst.service.handle("forget", {}, noop);
    for (const label of ["User", "Session", "Run", "Rec", "Step"]) expect(count(dst.execute, label), label).toBe(0);
    expect(await dst.store.history()).toEqual([]);
    expect(dst.execute("MATCH (:User)-[f:FEEDBACK]->() RETURN f")).toHaveLength(0);
  });
});
