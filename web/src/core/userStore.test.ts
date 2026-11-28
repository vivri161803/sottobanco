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

function clock(...dates: string[]): () => string {
  let i = 0;
  return () => dates[Math.min(i++, dates.length - 1)];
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
const recommend = (exclude: string[]) =>
  runPipeline(
    buildSessionInput({
      mode: "seeds", seeds: SEEDS, languages: ["eng"], language_mode: "soft",
      genres: [], exclude, graph_version: graphIndex.version,
    }),
    "pixie", params, "run_t17", { graphIndex, books },
  ).recommendations.map((r) => r.book.id);

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

describe("userStore", () => {
  it("T17-A1 load without a user node returns null", async () => {
    expect(await createUserStore(memoryRelate()).load()).toBeNull();
  });

  it("T17-A1 library entries keep their source and date after a reload", async () => {
    const relate = memoryRelate();
    const store = createUserStore(relate, clock("2026-11-01T10:00:00.000Z", "2026-11-02T10:00:00.000Z"));
    await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
    await store.addToLibrary("OL2W", "onboarding");
    await store.addToLibrary("OL5W", "search");
    const data = await createUserStore(relate).load();
    expect(data!.library).toEqual([
      { work_key: "OL2W", source: "onboarding", at: "2026-11-01T10:00:00.000Z" },
      { work_key: "OL5W", source: "search", at: "2026-11-02T10:00:00.000Z" },
    ]);
  });

  it("T17-A1 adding a book twice keeps one entry with the first source and date", async () => {
    const relate = memoryRelate();
    const store = createUserStore(relate, clock("2026-11-01T10:00:00.000Z", "2026-11-05T10:00:00.000Z"));
    await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
    await store.addToLibrary("OL2W", "onboarding");
    await store.addToLibrary("OL2W", "search");
    const data = await createUserStore(relate).load();
    expect(data!.library).toEqual([{ work_key: "OL2W", source: "onboarding", at: "2026-11-01T10:00:00.000Z" }]);
  });

  it("T17-A1 a work key missing from the catalogue creates nothing", async () => {
    const relate = memoryRelate();
    const store = createUserStore(relate);
    await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
    await store.addToLibrary("OL999W", "search");
    expect((await createUserStore(relate).load())!.library).toEqual([]);
    expect(await store.exclusions()).toEqual([]);
  });

  it("T17-A1 a removed book is gone after a reload", async () => {
    const relate = memoryRelate();
    const store = createUserStore(relate);
    await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
    await store.addToLibrary("OL2W", "onboarding");
    await store.addToLibrary("OL3W", "search");
    await store.removeFromLibrary("OL2W");
    expect((await createUserStore(relate).load())!.library.map((e) => e.work_key)).toEqual(["OL3W"]);
  });

  it("T17-A2 languages, mode and genres are the same after a reload", async () => {
    const relate = memoryRelate();
    await createUserStore(relate).saveProfile({ languages: ["eng", "ita"], language_mode: "hard", genres: ["scifi", "poetry"] });
    const data = await createUserStore(relate).load();
    expect(data).toMatchObject({ languages: ["eng", "ita"], language_mode: "hard", genres: ["scifi", "poetry"], hidden: [], library: [] });
  });

  it("T17-A2 a second save replaces the first values", async () => {
    const relate = memoryRelate();
    const store = createUserStore(relate);
    await store.saveProfile({ languages: ["eng", "ita"], language_mode: "hard", genres: ["scifi"] });
    await store.saveProfile({ languages: ["ita"], language_mode: "soft", genres: ["crime", "memoir"] });
    const data = await createUserStore(relate).load();
    expect(data).toMatchObject({ languages: ["ita"], language_mode: "soft", genres: ["crime", "memoir"] });
  });

  it("T17-A2 saving the profile keeps the library", async () => {
    const relate = memoryRelate();
    const store = createUserStore(relate);
    await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
    await store.addToLibrary("OL2W", "onboarding");
    await store.saveProfile({ languages: ["ita"], language_mode: "hard", genres: [] });
    const data = await createUserStore(relate).load();
    expect(data!.library.map((e) => e.work_key)).toEqual(["OL2W"]);
  });

  it("T17-A3 exclusions lists the library work keys", async () => {
    const relate = memoryRelate();
    const store = createUserStore(relate);
    await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
    await store.addToLibrary("OL2W", "onboarding");
    await store.addToLibrary("OL5W", "search");
    expect([...(await store.exclusions())].sort()).toEqual(["OL2W", "OL5W"]);
  });

  it("T17-A3 a library book that is not a seed is never recommended", async () => {
    const relate = memoryRelate();
    const store = createUserStore(relate);
    await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
    const target = recommend([]).find((id) => !SEEDS.includes(id))!;
    expect(target).toBeDefined();
    for (const key of [...SEEDS, target]) await store.addToLibrary(key, "onboarding");
    const exclude = await store.exclusions();
    expect(exclude).toContain(target);
    const ids = recommend(exclude);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).not.toContain(target);
  });
});
