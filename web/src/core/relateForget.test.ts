import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { memStorage } from "../test/memStorage";
import { importSnapshot, readCatalogVersion, type Execute, type Rows } from "./relateImport";
import { createRelateService } from "./relateService";
import { createRunWriter } from "./runWriter";
import { createUserStore, type UserStoreRelate } from "./userStore";
import { syncCatalogue, type CatalogueRelate } from "../app/catalogue";
import { hydrateState } from "../app/userState";
import type { ExportV1, Recommendation, RunResult, SessionInput } from "../types";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

const noop = () => {};
const BACKUP = "user-backup.json";

function memoryExecute(): Execute {
  const db = new RelateDb();
  return (cypher, params) => {
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as { rows?: Rows; error?: string };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
}

const relateOf = (execute: Execute): UserStoreRelate => ({ request: async (_type, payload) => execute(payload.cypher, payload.params) });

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
    algo: "pixie",
    graph_version: "ol-fixture-v1",
    params: { k: 2 },
    started_at: "2026-11-28T10:00:00.000Z",
    duration_ms: 5,
    llm: { used: false, model: null, calls: 0 },
  },
  profile: { seeds: [{ id: "OL1W", title: "Book 1", rank: 1, w: 1 }], languages: ["eng"], language_mode: "soft", genres: [] },
  recommendations: [
    rec(1, "OL4W", [{ id: "p1", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL4W"], weight: 1 }]),
    rec(2, "OL6W", [{ id: "p3", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL6W"], weight: 1 }]),
  ],
  trace: { kind: "tog", steps: [{ i: 1, cypher: "MATCH (n) RETURN n", chosen: ["OL4W"], pruned: [] }] } as never,
};

async function world() {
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
  await store.addFeedback("run_20261128_01_2", "like");
  await store.addFeedback("run_20261128_01_1", "dislike");
  const backup = memStorage({ [BACKUP]: new TextEncoder().encode("{}") });
  const service = createRelateService({
    acquireLock: async () => true,
    openStore: async () => execute,
    loadSnapshot: async () => fixtureSnapshot(),
    backup,
  });
  return { execute, relate, store, service, backup };
}

const count = (execute: Execute, label: string) =>
  Number(execute(`MATCH (n:${label}) RETURN count(n) AS c`)[0]?.c ?? 0);

describe("T45 esporta e dimentica tutto", () => {
  it("T45-A1 l'export ha il formato sottobanco-export-v1 con libreria, sessioni, run e giudizi", async () => {
    const { service } = await world();
    const data = (await service.handle("export", {}, noop)) as ExportV1;
    expect(data.format).toBe("sottobanco-export-v1");
    expect(data.graph_version).toBe("ol-fixture-v1");
    expect(data.user).toMatchObject({ languages: ["eng"], language_mode: "soft" });
    expect(data.library.map((l) => l.work_key).sort()).toEqual(["OL1W", "OL2W", "OL6W"]);
    expect(data.sessions).toHaveLength(1);
    const session = data.sessions[0]!;
    expect(session.seeds.map((s) => s.work_key)).toEqual(["OL1W", "OL2W"]);
    expect(session.runs).toHaveLength(1);
    expect(session.runs[0]!.steps).toHaveLength(1);
    expect(session.runs[0]!.recs.map((r) => r.id)).toEqual(["run_20261128_01_1", "run_20261128_01_2"]);
    expect(data.feedback.map((f) => `${f.rec_id}:${f.value}`).sort()).toEqual([
      "run_20261128_01_1:dislike",
      "run_20261128_01_2:like",
    ]);
  });

  it("T45-A1 l'export non contiene la chiave LLM", async () => {
    const { service } = await world();
    const data = await service.handle("export", {}, noop);
    const text = JSON.stringify(data);
    expect(text).not.toContain("apiKey");
    expect(text).not.toContain("sk-secret");
  });

  it("T45-A2 dopo dimentica tutto nello store resta solo il catalogo", async () => {
    const { service, execute } = await world();
    const works = count(execute, "Work");
    const authors = count(execute, "Author");
    expect(works).toBeGreaterThan(0);
    await service.handle("forget", {}, noop);
    for (const label of ["User", "Session", "Run", "Rec", "Step"]) expect(count(execute, label), label).toBe(0);
    expect(execute("MATCH (:User)-[f:FEEDBACK]->() RETURN f")).toHaveLength(0);
    expect(count(execute, "Work")).toBe(works);
    expect(count(execute, "Author")).toBe(authors);
    expect(readCatalogVersion(execute)).toBe("ol-fixture-v1");
  });

  it("T45-A2 dimentica tutto cancella il backup user-backup.json", async () => {
    const { service, backup } = await world();
    expect(backup.files.has(BACKUP)).toBe(true);
    await service.handle("forget", {}, noop);
    expect(backup.files.has(BACKUP)).toBe(false);
  });

  it("T45-A3 dopo dimentica tutto la ricarica riparte dall'onboarding senza reimportare il catalogo", async () => {
    const { service, relate } = await world();
    await service.handle("forget", {}, noop);
    const calls: string[] = [];
    const client = {
      request: (type: string, payload: unknown) => {
        calls.push(type);
        return service.handle(type, payload, noop) as Promise<never>;
      },
    } as CatalogueRelate;
    const current = { version: "ol-fixture-v1", built_at: "2026-11-01T00:00:00Z", works: 1, nodes: 1, edges: 1, size_bytes: 1 };
    await syncCatalogue(client, current);
    expect(calls).not.toContain("import");
    const data = await createUserStore(relate).load();
    expect(data).toBeNull();
    hydrateState(data);
    const { state } = await import("../app/state");
    expect(state.onboarded).toBe(false);
    expect(state.library).toEqual([]);
  });
});
