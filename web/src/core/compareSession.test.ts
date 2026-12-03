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
import { compareSummary } from "../lib/graph-compare";
import type { Recommendation, RunResult, SessionInput } from "../types";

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
const snap = fixtureSnapshot();
const graphIndex = buildGraphIndex(snap);
const byKey = new Map(snap.works.map((w) => [w.key, w]));
const books = (keys: string[]) =>
  keys.map((k) => {
    const w = byKey.get(k)!;
    return { id: w.key, title: w.title, authors: w.authors, languages: w.languages, genre: "other" as const, blurb: w.blurb };
  });

const input: SessionInput = buildSessionInput({
  mode: "seeds", seeds: ["OL1W", "OL4W"], languages: ["eng"], language_mode: "soft", genres: [], exclude: [], graph_version: graphIndex.version,
});

const pixieRun = (id: string): RunResult => runPipeline(input, "pixie", params, id, { graphIndex, books });

function togFrom(pixie: RunResult, id: string): RunResult {
  const recs = pixie.recommendations;
  const shared = recs.slice(0, 2).map((r, i): Recommendation => ({ ...r, rank: 2 - i }));
  const used = new Set(recs.map((r) => r.book.id));
  const extraKey = snap.works.map((w) => w.key).find((k) => !used.has(k) && !input.seeds.some((s) => s.id === k))!;
  const extra: Recommendation = {
    ...recs[0],
    rank: 3,
    book: { ...books([extraKey])[0] },
    claims: [{ id: "c1", kind: "indirect", seed: input.seeds[0].id, via: "subject:s9", path: "p1", hint: "" }],
    paths: [{ id: "p1", seed: input.seeds[0].id, nodes: [input.seeds[0].id, "subject:s9", extraKey], weight: 1 }],
  };
  return {
    ...pixie,
    run: { ...pixie.run, id, algo: "tog" },
    recommendations: [...shared, extra].sort((a, b) => a.rank - b.rank),
    trace: { kind: "tog", steps: [] },
  };
}

async function setup() {
  const relate = memoryRelate();
  await createUserStore(relate).saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
  const writer = createRunWriter(relate, () => "2026-11-27T10:00:00.000Z");
  const sid = await writer.startSession(input);
  const pixie = pixieRun("run_20261127_01");
  const tog = togFrom(pixie, "run_20261127_02");
  await writer.writeRun(sid, pixie);
  await writer.writeRun(sid, tog);
  return { relate, sid, pixie, tog };
}

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

describe("confronto Pixie/ToG dallo store", () => {
  it("T43-A1 compareSession restituisce i consigli dei due algoritmi con claims e paths", async () => {
    const { relate, sid, pixie, tog } = await setup();
    const data = await createUserStore(relate).compareSession(sid);
    expect(data).not.toBeNull();
    expect(data!.id).toBe(sid);
    expect(data!.seeds).toEqual(input.seeds.map((s) => s.id));
    expect(data!.pixie.map((r) => r.workKey)).toEqual(pixie.recommendations.map((r) => r.book.id));
    expect(data!.tog.map((r) => r.workKey)).toEqual(tog.recommendations.map((r) => r.book.id));
    expect(data!.pixie.map((r) => r.rank)).toEqual(pixie.recommendations.map((r) => r.rank));
    const first = data!.pixie[0];
    expect(first.title).toBe(pixie.recommendations[0].book.title);
    expect(first.claims).toEqual(pixie.recommendations[0].claims);
    expect(first.paths).toEqual(pixie.recommendations[0].paths);
    const last = data!.tog[data!.tog.length - 1];
    expect(last.claims.map((c) => c.kind)).toEqual(["indirect"]);
  });

  it("T43-A1 dopo un ricaricamento un nuovo store dà gli stessi dati", async () => {
    const { relate, sid } = await setup();
    const before = await createUserStore(relate).compareSession(sid);
    const after = await createUserStore(relate).compareSession(sid);
    expect(after).toEqual(before);
  });

  it("T43-A1 una sessione inesistente dà null", async () => {
    const { relate } = await setup();
    expect(await createUserStore(relate).compareSession("ses_nope")).toBeNull();
  });

  it("T43-A1 il riepilogo dallo store dà libri in comune ed esclusivi", async () => {
    const { relate, sid, pixie, tog } = await setup();
    const data = (await createUserStore(relate).compareSession(sid))!;
    const summary = compareSummary(data);
    const p = new Set(pixie.recommendations.map((r) => r.book.id));
    const t = new Set(tog.recommendations.map((r) => r.book.id));
    expect([...summary.common].sort()).toEqual([...p].filter((k) => t.has(k)).sort());
    expect([...summary.onlyPixie].sort()).toEqual([...p].filter((k) => !t.has(k)).sort());
    expect([...summary.onlyTog].sort()).toEqual([...t].filter((k) => !p.has(k)).sort());
    expect(summary.common.length).toBeGreaterThanOrEqual(1);
    expect(summary.onlyTog.length).toBe(1);
  });
});
