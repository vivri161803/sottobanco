import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { importSnapshot } from "./relateImport";
import { buildGraphIndex } from "./graphIndex";
import { runPipeline } from "./pipeline";
import { buildSessionInput } from "./session";
import { createUserStore, type UserStoreRelate } from "./userStore";
import { createRunWriter } from "./runWriter";
import type { RunResult, SessionInput } from "../types";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));

function memoryRelate(): UserStoreRelate {
  const db = new RelateDb();
  const run = (cypher: string, params?: Record<string, unknown>) => {
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as {
      rows?: Record<string, unknown>[];
      error?: string;
    };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
  importSnapshot((cypher, params) => run(cypher, params), fixtureSnapshot());
  return { request: async (_type, payload) => run(payload.cypher, payload.params) };
}

const params = {
  N: 20000, alpha: 0.5, n_p: 500, n_v: 1, beta_lang: 0.25, beta_genre: 0.25,
  tau: 0.15, k: 10, lambda: 0.7, rng_seed: 42,
};
const SEEDS = ["OL1W", "OL4W", "OL7W"];
const snap = fixtureSnapshot();
const graphIndex = buildGraphIndex(snap);
const byKey = new Map(snap.works.map((w) => [w.key, w]));
const books = (keys: string[]) =>
  keys.map((k) => {
    const w = byKey.get(k)!;
    return { id: w.key, title: w.title, authors: w.authors, languages: w.languages, genre: "other" as const, blurb: w.blurb };
  });

const inputFor = (exclude: string[]): SessionInput =>
  buildSessionInput({
    mode: "seeds", seeds: SEEDS, languages: ["eng"], language_mode: "soft", genres: [],
    exclude, graph_version: graphIndex.version,
  });

const pixieRun = (input: SessionInput, id: string): RunResult =>
  runPipeline(input, "pixie", params, id, { graphIndex, books });

const togRun = (input: SessionInput, id: string): RunResult => {
  const base = pixieRun(input, id);
  return { ...base, run: { ...base.run, id, algo: "tog" }, trace: { kind: "tog", steps: [] } };
};

const recId = (runId: string, result: RunResult, workKey: string) => {
  const rec = result.recommendations.find((r) => r.book.id === workKey)!;
  return `${runId}_${rec.rank}`;
};

async function firstSession() {
  const relate = memoryRelate();
  const store = createUserStore(relate, () => "2026-12-03T10:00:00.000Z");
  await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
  const writer = createRunWriter(relate, () => "2026-12-03T10:00:00.000Z");
  const input = inputFor(await store.exclusions());
  const sid = await writer.startSession(input);
  const pixie = pixieRun(input, "run_20261203_01");
  const tog = togRun(input, "run_20261203_02");
  await writer.writeRun(sid, pixie);
  await writer.writeRun(sid, tog);
  const target = pixie.recommendations.find((r) => !SEEDS.includes(r.book.id))!.book.id;
  return { relate, store, writer, sid, input, pixie, tog, target };
}

const recRows = (relate: UserStoreRelate, sid: string) =>
  relate.request("query", {
    cypher:
      "MATCH (:Session {id: $sid})-[:RAN]->(r:Run)-[:PRODUCED]->(x:Rec) RETURN r.id AS run, x.id AS id, x.rank AS rank, x.score AS score, x.work_key AS work_key ORDER BY id",
    params: { sid },
  });

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

describe("mi piace e non mi piace", () => {
  it("T42-A1 un mi piace mette il libro in libreria con origine like", async () => {
    const { relate, store, pixie, target } = await firstSession();
    await store.addFeedback(recId("run_20261203_01", pixie, target), "like");
    const data = await createUserStore(relate).load();
    expect(data!.library).toEqual([{ work_key: target, source: "like", at: "2026-12-03T10:00:00.000Z" }]);
  });

  it("T42-A1 un mi piace crea un arco FEEDBACK like verso il Rec", async () => {
    const { relate, store, pixie, target } = await firstSession();
    const id = recId("run_20261203_01", pixie, target);
    await store.addFeedback(id, "like");
    const rows = await relate.request("query", {
      cypher: "MATCH (:User {id: 'me'})-[f:FEEDBACK]->(x:Rec {id: $id}) RETURN f.value AS value, f.at AS at",
      params: { id },
    });
    expect(rows).toEqual([{ value: "like", at: "2026-12-03T10:00:00.000Z" }]);
  });

  it("T42-A1 un mi piace conta nello storico della sessione", async () => {
    const { relate, store, pixie, target, sid } = await firstSession();
    await store.addFeedback(recId("run_20261203_01", pixie, target), "like");
    const history = await createUserStore(relate).history();
    expect(history.find((s) => s.id === sid)!.liked).toBe(1);
  });

  it("T42-A1 nella sessione seguente il libro piaciuto non viene raccomandato", async () => {
    const { store, pixie, target } = await firstSession();
    await store.addFeedback(recId("run_20261203_01", pixie, target), "like");
    const exclude = await store.exclusions();
    expect(exclude).toContain(target);
    const ids = pixieRun(inputFor(exclude), "run_20261204_01").recommendations.map((r) => r.book.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).not.toContain(target);
  });

  it("T42-A2 un non mi piace mette il libro in exclude della sessione seguente", async () => {
    const { store, pixie, target } = await firstSession();
    expect(await store.exclusions()).not.toContain(target);
    await store.addFeedback(recId("run_20261203_01", pixie, target), "dislike");
    expect(await store.exclusions()).toContain(target);
  });

  it("T42-A2 un non mi piace non aggiunge il libro alla libreria", async () => {
    const { relate, store, pixie, target } = await firstSession();
    await store.addFeedback(recId("run_20261203_01", pixie, target), "dislike");
    expect((await createUserStore(relate).load())!.library).toEqual([]);
  });

  it("T42-A2 l'esclusione resta dopo un ricaricamento", async () => {
    const { relate, store, pixie, target } = await firstSession();
    await store.addFeedback(recId("run_20261203_01", pixie, target), "dislike");
    expect(await createUserStore(relate).exclusions()).toContain(target);
  });

  it("T42-A2 un non mi piace dato su un Rec di Pixie esclude il libro anche per ToG", async () => {
    const { store, pixie, target } = await firstSession();
    await store.addFeedback(recId("run_20261203_01", pixie, target), "dislike");
    const input = inputFor(await store.exclusions());
    const pixieIds = pixieRun(input, "run_20261204_01").recommendations.map((r) => r.book.id);
    const togIds = togRun(input, "run_20261204_02").recommendations.map((r) => r.book.id);
    expect(pixieIds.length).toBeGreaterThan(0);
    expect(pixieIds).not.toContain(target);
    expect(togIds).not.toContain(target);
  });

  it("T42-A2 un non mi piace su un Rec di ToG esclude il libro anche per Pixie", async () => {
    const { store, tog, target } = await firstSession();
    await store.addFeedback(recId("run_20261203_02", tog, target), "dislike");
    const input = inputFor(await store.exclusions());
    expect(pixieRun(input, "run_20261204_01").recommendations.map((r) => r.book.id)).not.toContain(target);
  });

  it("T42-A2 un libro all'onboarding e uno con mi piace sono entrambi in exclude", async () => {
    const { store, pixie, target } = await firstSession();
    await store.addToLibrary("OL2W", "onboarding");
    await store.addFeedback(recId("run_20261203_01", pixie, target), "like");
    const exclude = await store.exclusions();
    expect(exclude).toContain("OL2W");
    expect(exclude).toContain(target);
  });

  it("T42-A2 un libro con mi piace e non mi piace compare una volta sola in exclude", async () => {
    const { store, pixie, target } = await firstSession();
    const id = recId("run_20261203_01", pixie, target);
    await store.addFeedback(id, "like");
    await store.addFeedback(id, "dislike");
    const exclude = await store.exclusions();
    expect(exclude.filter((k) => k === target)).toHaveLength(1);
  });

  it("T42-A2 un non mi piace non cambia pesi o seed delle sessioni future", async () => {
    const { store, pixie, target } = await firstSession();
    const before = inputFor([]);
    await store.addFeedback(recId("run_20261203_01", pixie, target), "dislike");
    const after = inputFor(await store.exclusions());
    expect(after.seeds).toEqual(before.seeds);
  });

  it("T42-A3 un giudizio a metà sessione non cambia i seed della sessione", async () => {
    const { relate, store, pixie, target } = await firstSession();
    const before = (await createUserStore(relate).history())[0].seeds;
    await store.addFeedback(recId("run_20261203_01", pixie, target), "like");
    await store.addFeedback(recId("run_20261203_01", pixie, pixie.recommendations[1].book.id), "dislike");
    expect((await createUserStore(relate).history())[0].seeds).toEqual(before);
  });

  it("T42-A3 un giudizio a metà sessione non cambia i risultati della sessione", async () => {
    const { relate, store, pixie, tog, sid, target } = await firstSession();
    const before = await recRows(relate, sid);
    expect(before.length).toBeGreaterThan(0);
    await store.addFeedback(recId("run_20261203_01", pixie, target), "like");
    await store.addFeedback(recId("run_20261203_02", tog, target), "dislike");
    expect(await recRows(relate, sid)).toEqual(before);
  });

  it("T42-A3 dopo il giudizio la sessione ha ancora gli stessi run e lo stesso input", async () => {
    const { relate, store, pixie, sid, target } = await firstSession();
    await store.addFeedback(recId("run_20261203_01", pixie, target), "dislike");
    const rows = await relate.request("query", {
      cypher: "MATCH (:Session {id: $sid})-[:RAN]->(r:Run) RETURN r.id AS id ORDER BY id",
      params: { sid },
    });
    expect(rows).toEqual([{ id: "run_20261203_01" }, { id: "run_20261203_02" }]);
  });
});
