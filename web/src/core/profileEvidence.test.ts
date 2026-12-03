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
  runPipeline(input, "pixie", params, id, { graphIndex, books, now: () => 0 });


async function likedWorld(subjectKey: string) {
  const relate = memoryRelate();
  const store = createUserStore(relate, () => "2026-12-03T10:00:00.000Z");
  await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
  const writer = createRunWriter(relate, () => "2026-12-03T10:00:00.000Z");
  const input = inputFor(await store.exclusions());
  const sid = await writer.startSession(input);
  const base = pixieRun(input, "run_20261203_01");
  const picked = base.recommendations.filter((r) => !SEEDS.includes(r.book.id)).slice(0, 4);
  const saved = picked.map((rec) => ({
    ...rec,
    paths: [
      { id: `p${rec.rank}`, seed: "OL1W", nodes: ["OL1W", "author:OL3A", subjectKey, rec.book.id], weight: 1 },
    ],
  }));
  await writer.writeRun(sid, { ...base, recommendations: saved });
  const recommendations = saved.slice(0, 3);
  for (const rec of recommendations) await store.addFeedback(`run_20261203_01_${rec.rank}`, "like");
  return { relate, store, input, base, recommendations };
}

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

describe("profilo dalle prove dei consigli piaciuti", () => {
  it("T46-A1 tre consigli piaciuti con lo stesso autore nelle prove: l'autore compare con conteggio 3", async () => {
    const { relate } = await likedWorld("subject:s3");
    const profile = await createUserStore(relate).profileEvidence();
    const author = profile.find((item) => item.key === "author:OL3A");
    expect(author).toMatchObject({ key: "author:OL3A", label: "Carla Elder", type: "Author", count: 3 });
  });

  it("T46-A1 un consiglio non piaciuto non entra nel conteggio", async () => {
    const { relate, store, base, recommendations } = await likedWorld("subject:s3");
    const other = base.recommendations.find(
      (r) => !SEEDS.includes(r.book.id) && !recommendations.some((x) => x.rank === r.rank),
    );
    expect(other).toBeDefined();
    await store.addFeedback(`run_20261203_01_${other!.rank}`, "dislike");
    const profile = await createUserStore(relate).profileEvidence();
    expect(profile.find((item) => item.key === "author:OL3A")!.count).toBe(3);
  });

  it("T46-A1 i subject delle prove compaiono con il loro conteggio", async () => {
    const { relate } = await likedWorld("subject:s3");
    const profile = await createUserStore(relate).profileEvidence();
    expect(profile.find((item) => item.key === "subject:s3")).toMatchObject({ type: "Subject", count: 3 });
  });

  it("T46-A2 un subject nascosto non compare piu alla riapertura del profilo", async () => {
    const { relate, store } = await likedWorld("subject:s3");
    await store.hideFromProfile("subject:s3");
    const reopened = createUserStore(relate);
    const profile = await reopened.profileEvidence();
    expect(profile.map((item) => item.key)).not.toContain("subject:s3");
    expect(profile.map((item) => item.key)).toContain("author:OL3A");
    expect((await reopened.load())!.hidden).toEqual(["subject:s3"]);
  });

  it("T46-A2 nascondere lo stesso subject due volte lo registra una volta sola", async () => {
    const { relate, store } = await likedWorld("subject:s3");
    await store.hideFromProfile("subject:s3");
    await store.hideFromProfile("subject:s3");
    expect((await createUserStore(relate).load())!.hidden).toEqual(["subject:s3"]);
  });

  it("T46-A2 nascondere un subject non cambia i risultati degli algoritmi", async () => {
    const { store, input } = await likedWorld("subject:s3");
    const exclusionsBefore = await store.exclusions();
    const before = pixieRun(inputFor(exclusionsBefore), "run_20261204_01");
    await store.hideFromProfile("subject:s3");
    const exclusionsAfter = await store.exclusions();
    expect(exclusionsAfter).toEqual(exclusionsBefore);
    expect(inputFor(exclusionsAfter)).toEqual(inputFor(exclusionsBefore));
    expect(pixieRun(inputFor(exclusionsAfter), "run_20261204_01")).toEqual(before);
    expect(input.seeds).toEqual(inputFor(exclusionsAfter).seeds);
  });
});
