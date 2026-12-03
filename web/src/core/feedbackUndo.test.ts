import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { importSnapshot } from "./relateImport";
import { buildGraphIndex } from "./graphIndex";
import { runPipeline } from "./pipeline";
import { buildSessionInput } from "./session";
import { createUserStore, type UserStoreRelate } from "./userStore";
import { createRunWriter } from "./runWriter";
import type { RelateClient } from "./relateClient";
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

const ticking = () => {
  let n = 0;
  return () => new Date(Date.UTC(2026, 11, 3, 10, 0, n++)).toISOString();
};

async function session() {
  const relate = memoryRelate();
  const store = createUserStore(relate, ticking());
  await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
  const writer = createRunWriter(relate, () => "2026-12-03T10:00:00.000Z");
  const input = inputFor(await store.exclusions());
  const sid = await writer.startSession(input);
  const pixie = pixieRun(input, "run_20261203_01");
  await writer.writeRun(sid, pixie);
  const rec = pixie.recommendations.find((r) => !SEEDS.includes(r.book.id))!;
  return { relate, store, pixie, target: rec.book.id, recId: `run_20261203_01_${rec.rank}` };
}

const feedbackRows = (relate: UserStoreRelate, id: string) =>
  relate.request("query", {
    cypher: "MATCH (:User {id: 'me'})-[f:FEEDBACK]->(x:Rec {id: $id}) RETURN f.value AS value, f.at AS at ORDER BY at",
    params: { id },
  });

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

describe("T57 store: giudizi coerenti", () => {
  it("T57-A1 dopo un mi piace il libro e in libreria e non tra gli esclusi per dislike", async () => {
    const { relate, store, target, recId } = await session();
    await store.addFeedback(recId, "like");
    const data = (await createUserStore(relate).load())!;
    expect(data.library.map((e) => e.work_key)).toContain(target);
    expect(data.disliked ?? []).not.toContain(target);
    expect(await store.memorySummary()).not.toContain("dislikes");
  });

  it("T57-A2 l'annullamento conserva l'arco dislike e aggiunge un arco undo", async () => {
    const { relate, store, recId } = await session();
    await store.addFeedback(recId, "dislike");
    await store.addFeedback(recId, "undo");
    const rows = await feedbackRows(relate, recId);
    expect(rows.map((r) => r.value).sort()).toEqual(["dislike", "undo"]);
  });

  it("T57-A2 dopo Undo il libro non e piu tra gli esclusi delle sessioni seguenti", async () => {
    const { relate, store, target, recId } = await session();
    await store.addFeedback(recId, "dislike");
    expect(await store.exclusions()).toContain(target);
    await store.addFeedback(recId, "undo");
    expect(await store.exclusions()).not.toContain(target);
    expect(await createUserStore(relate).exclusions()).not.toContain(target);
    expect((await createUserStore(relate).load())!.disliked ?? []).not.toContain(target);
  });

  it("T57-A2 dopo Undo il libro puo tornare nei consigli della sessione seguente", async () => {
    const { store, pixie, target, recId } = await session();
    await store.addFeedback(recId, "dislike");
    await store.addFeedback(recId, "undo");
    const ids = pixieRun(inputFor(await store.exclusions()), "run_20261204_01").recommendations.map((r) => r.book.id);
    expect(ids).toContain(target);
    expect(pixie.recommendations.map((r) => r.book.id)).toContain(target);
  });

  it("T57-A2 dopo Undo il libro non e tra i dislikes della memoria di ToG", async () => {
    const { store, recId } = await session();
    await store.addFeedback(recId, "dislike");
    expect(await store.memorySummary()).toContain("dislikes:");
    await store.addFeedback(recId, "undo");
    expect(await store.memorySummary()).not.toContain("dislikes");
  });

  it("T57-A3 dopo Undo un nuovo Not for me riporta il libro tra gli esclusi", async () => {
    const { store, target, recId } = await session();
    await store.addFeedback(recId, "dislike");
    await store.addFeedback(recId, "undo");
    await store.addFeedback(recId, "dislike");
    expect(await store.exclusions()).toContain(target);
  });

  it("T57-A3 il nuovo Not for me resta dopo un ricaricamento e nella memoria di ToG", async () => {
    const { relate, store, target, recId } = await session();
    await store.addFeedback(recId, "dislike");
    await store.addFeedback(recId, "undo");
    await store.addFeedback(recId, "dislike");
    const reloaded = createUserStore(relate);
    expect(await reloaded.exclusions()).toContain(target);
    expect((await reloaded.load())!.disliked).toContain(target);
    expect(await reloaded.memorySummary()).toContain("dislikes:");
  });
});

describe("T57 stato dell'app: giveFeedback", () => {
  type Mods = {
    state: typeof import("../app/state").state;
    giveFeedback: typeof import("../app/userState").giveFeedback;
    loadUser: typeof import("../app/userState").loadUser;
  };
  let mods: Mods;

  beforeEach(async () => {
    vi.resetModules();
    const { setRelateClient } = await import("./relateClient");
    const relate = memoryRelate();
    setRelateClient({ request: (_t: string, payload: { cypher: string; params?: Record<string, unknown> }) => relate.request("query", payload), onEvent: () => () => {} } as unknown as RelateClient);
    const { state } = await import("../app/state");
    const userState = await import("../app/userState");
    mods = { state, giveFeedback: userState.giveFeedback, loadUser: userState.loadUser };
    (mods as Mods & { relate: UserStoreRelate }).relate = relate;
  });

  const seedRec = async () => {
    const relate = (mods as Mods & { relate: UserStoreRelate }).relate;
    const writer = createRunWriter(relate, () => "2026-12-03T10:00:00.000Z");
    const store = createUserStore(relate, ticking());
    await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
    await store.addToLibrary("OL2W", "onboarding");
    const input = inputFor([]);
    const sid = await writer.startSession(input);
    const pixie = pixieRun(input, "run_20261203_01");
    await writer.writeRun(sid, pixie);
    const rec = pixie.recommendations.find((r) => !SEEDS.includes(r.book.id))!;
    return { target: rec.book.id, recId: `run_20261203_01_${rec.rank}` };
  };

  it("T57-A1 dopo un mi piace lo stato ha il libro in libreria e non tra gli esclusi", async () => {
    const { target, recId } = await seedRec();
    await mods.giveFeedback(recId, target, "like");
    expect(mods.state.library).toContain(target);
    expect(mods.state.liked.has(target)).toBe(true);
    expect(mods.state.excluded.has(target)).toBe(false);
  });

  it("T57-A2 Undo toglie il libro dagli esclusi dello stato", async () => {
    const { target, recId } = await seedRec();
    await mods.giveFeedback(recId, target, "dislike");
    expect(mods.state.excluded.has(target)).toBe(true);
    await mods.giveFeedback(recId, target, "undo");
    expect(mods.state.excluded.has(target)).toBe(false);
    expect(mods.state.liked.has(target)).toBe(false);
    expect(mods.state.library).not.toContain(target);
  });

  it("T57-A3 un nuovo Not for me rimette il libro tra gli esclusi, anche dopo il ricaricamento", async () => {
    const { target, recId } = await seedRec();
    await mods.giveFeedback(recId, target, "dislike");
    await mods.giveFeedback(recId, target, "undo");
    await mods.giveFeedback(recId, target, "dislike");
    expect(mods.state.excluded.has(target)).toBe(true);
    mods.state.excluded.clear();
    await mods.loadUser();
    expect(mods.state.excluded.has(target)).toBe(true);
  });
});
