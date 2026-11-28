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
import type { Recommendation, RunResult, SessionInput } from "../types";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));

type Call = { type: "query" | "write"; cypher: string; params?: Record<string, unknown> };

function memoryRelate(): UserStoreRelate & { calls: Call[] } {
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
  const calls: Call[] = [];
  return {
    calls,
    request: async (type, payload) => {
      calls.push({ type, cypher: payload.cypher, params: payload.params });
      return run(payload.cypher, payload.params);
    },
  };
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
const input: SessionInput = buildSessionInput({
  mode: "seeds", seeds: SEEDS, languages: ["eng"], language_mode: "soft",
  genres: [], exclude: [], graph_version: graphIndex.version,
});

const pixieRun = (id: string): RunResult =>
  runPipeline(input, "pixie", params, id, { graphIndex, books });

function withTenRecs(base: RunResult, id: string): RunResult {
  const template = base.recommendations[0];
  const workKeys = snap.works.map((w) => w.key).filter((k) => !SEEDS.includes(k)).slice(0, 10);
  const recommendations: Recommendation[] = workKeys.map((key, i) => ({
    ...template,
    rank: i + 1,
    book: { ...template.book, id: key, title: byKey.get(key)!.title },
    paths: template.paths.map((p, j) => ({ ...p, id: `p${i}_${j}` })),
  }));
  return { ...base, run: { ...base.run, id }, recommendations };
}

function togRun(id: string, withRecs: boolean): RunResult {
  const base = pixieRun(id);
  const steps = [
    { i: 1, cypher: ["MATCH (a) RETURN a", "MATCH (b) RETURN b"], chosen: ["author:a1"], pruned: ["subject:s1"] },
    { i: 2, cypher: ["MATCH (c) RETURN c"], chosen: ["OL2W"], pruned: [] },
  ];
  return {
    ...base,
    run: { ...base.run, id, algo: "tog" },
    recommendations: withRecs ? base.recommendations : [],
    trace: { kind: "tog", steps },
  };
}

async function setup(...dates: string[]) {
  const relate = memoryRelate();
  await createUserStore(relate).saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
  relate.calls.length = 0;
  let i = 0;
  const now = () => dates[Math.min(i++, dates.length - 1)];
  return { relate, writer: createRunWriter(relate, now) };
}

const rows = (relate: UserStoreRelate, cypher: string, p?: Record<string, unknown>) =>
  relate.request("query", { cypher, params: p });

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

describe("runWriter", () => {
  it("T40-A1 un run con 10 raccomandazioni parte in un solo statement", async () => {
    const { relate, writer } = await setup("2026-11-28T10:00:00.000Z");
    const sessionId = await writer.startSession(input);
    const run = withTenRecs(pixieRun("run_20261128_01"), "run_20261128_01");
    relate.calls.length = 0;
    await writer.writeRun(sessionId, run);
    const writes = relate.calls.filter((c) => c.type === "write");
    expect(writes).toHaveLength(1);
    const recsParam = Object.values(writes[0].params ?? {}).find((v) => Array.isArray(v) && v.length === 10);
    expect(recsParam).toBeDefined();
  });

  it("T40-A1 i parametri portano per ogni Rec i suoi cammini", async () => {
    const { relate, writer } = await setup("2026-11-28T10:00:00.000Z");
    const sessionId = await writer.startSession(input);
    const run = withTenRecs(pixieRun("run_20261128_01"), "run_20261128_01");
    relate.calls.length = 0;
    await writer.writeRun(sessionId, run);
    const serialized = JSON.stringify(relate.calls.filter((c) => c.type === "write")[0].params);
    for (const rec of run.recommendations) {
      for (const path of rec.paths) {
        for (const node of path.nodes) expect(serialized).toContain(node);
      }
    }
  });

  it("T40-A1 nello store restano il run, 10 Rec con rank e legame al Work", async () => {
    const { relate, writer } = await setup("2026-11-28T10:00:00.000Z");
    const sessionId = await writer.startSession(input);
    const run = withTenRecs(pixieRun("run_20261128_01"), "run_20261128_01");
    await writer.writeRun(sessionId, run);
    const found = await rows(
      relate,
      "MATCH (:Session {id: $sid})-[:RAN]->(r:Run {id: $rid})-[:PRODUCED]->(x:Rec)-[:OF]->(w:Work) RETURN x.id AS id, x.rank AS rank, w.key AS key ORDER BY rank",
      { sid: sessionId, rid: "run_20261128_01" },
    );
    expect(found.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(found.map((r) => r.id)).toEqual(run.recommendations.map((r) => `run_20261128_01_${r.rank}`));
    expect(found.map((r) => r.key)).toEqual(run.recommendations.map((r) => r.book.id));
  });

  it("T40-A1 params, claims e paths del Rec sono stringhe JSON", async () => {
    const { relate, writer } = await setup("2026-11-28T10:00:00.000Z");
    const sessionId = await writer.startSession(input);
    const run = pixieRun("run_20261128_01");
    await writer.writeRun(sessionId, run);
    const [r] = await rows(relate, "MATCH (r:Run {id: 'run_20261128_01'}) RETURN r.params AS params, r.algo AS algo, r.graph_version AS gv");
    expect(JSON.parse(String(r.params))).toEqual(run.run.params);
    expect(r.algo).toBe("pixie");
    expect(r.gv).toBe(run.run.graph_version);
    const [x] = await rows(relate, "MATCH (x:Rec {rank: 1}) RETURN x.paths AS paths, x.claims AS claims, x.explanation AS explanation, x.work_key AS work_key, x.title AS title");
    const storedPaths = String(x.paths);
    expect(() => JSON.parse(storedPaths)).not.toThrow();
    for (const path of run.recommendations[0].paths) for (const node of path.nodes) expect(storedPaths).toContain(node);
    expect(JSON.parse(String(x.claims))).toEqual(run.recommendations[0].claims);
    expect(x.explanation).toBe(run.recommendations[0].explanation.text);
    expect(x.work_key).toBe(run.recommendations[0].book.id);
    expect(x.title).toBe(run.recommendations[0].book.title);
  });

  it("T40-A1 la sessione e i suoi seed sono scritti all'avvio, con id ses_ e ms", async () => {
    const { relate, writer } = await setup("2026-11-28T10:11:12.345Z");
    const sessionId = await writer.startSession(input);
    expect(sessionId).toBe("ses_20261128T101112345Z");
    const found = await rows(
      relate,
      "MATCH (:User {id: 'me'})-[:HAD]->(s:Session {id: $sid})-[sb:SEEDED_BY]->(w:Work) RETURN s.mode AS mode, s.at AS at, w.key AS key, sb.rank AS rank, sb.w AS w ORDER BY rank",
      { sid: sessionId },
    );
    expect(found.map((r) => r.key)).toEqual(input.seeds.map((s) => s.id));
    expect(found.map((r) => r.rank)).toEqual(input.seeds.map((s) => s.rank));
    expect(found[0].mode).toBe("seeds");
    expect(found[0].at).toBe("2026-11-28T10:11:12.345Z");
    const runs = await rows(relate, "MATCH (:Session {id: $sid})-[:RAN]->(r:Run) RETURN r.id AS id", { sid: sessionId });
    expect(runs).toEqual([]);
  });

  it("T40-A1 l'id del run è run_<data UTC>_<NN> col numero dei run del giorno più uno", async () => {
    const { relate, writer } = await setup("2026-11-28T10:00:00.000Z", "2026-11-28T10:00:01.000Z", "2026-11-28T10:00:02.000Z", "2026-11-28T10:00:03.000Z", "2026-11-28T10:00:04.000Z", "2026-11-28T10:00:05.000Z");
    const sessionId = await writer.startSession(input);
    const first = await writer.nextRunId();
    expect(first).toBe("run_20261128_01");
    await writer.writeRun(sessionId, pixieRun(first));
    const second = await writer.nextRunId();
    expect(second).toBe("run_20261128_02");
    await writer.writeRun(sessionId, pixieRun(second));
    expect(await writer.nextRunId()).toBe("run_20261128_03");
    const count = await rows(relate, "MATCH (r:Run) RETURN count(r) AS n");
    expect(count[0].n).toBe(2);
  });

  it("T40-A1 un run il cui statement fallisce non lascia un run a metà", async () => {
    const { relate, writer } = await setup("2026-11-28T10:00:00.000Z");
    const sessionId = await writer.startSession(input);
    const run = pixieRun("run_20261128_01");
    run.recommendations[0] = { ...run.recommendations[0], book: { ...run.recommendations[0].book, id: "OL_MISSING" } };
    const failing: UserStoreRelate = {
      request: (type, payload) =>
        type === "write" && payload.cypher.includes("PRODUCED") && JSON.stringify(payload.params).includes("BROKEN")
          ? Promise.reject(new Error("boom"))
          : relate.request(type, payload),
    };
    const broken = createRunWriter(failing, () => "2026-11-28T10:00:00.000Z");
    const bad = { ...run, recommendations: [{ ...run.recommendations[0], explanation: { ...run.recommendations[0].explanation, text: "BROKEN" } }] };
    await expect(broken.writeRun(sessionId, bad)).rejects.toThrow();
    const left = await rows(relate, "MATCH (r:Run) RETURN count(r) AS n");
    expect(left[0].n).toBe(0);
  });

  it("T40-A3 un run ToG senza raccomandazioni si salva con i passi e senza Rec", async () => {
    const { relate, writer } = await setup("2026-11-28T10:00:00.000Z");
    const sessionId = await writer.startSession(input);
    const run = togRun("run_20261128_01", false);
    await writer.writeRun(sessionId, run);
    const runs = await rows(relate, "MATCH (:Session {id: $sid})-[:RAN]->(r:Run) RETURN r.id AS id, r.algo AS algo", { sid: sessionId });
    expect(runs).toEqual([{ id: "run_20261128_01", algo: "tog" }]);
    const recs = await rows(relate, "MATCH (x:Rec) RETURN count(x) AS n");
    expect(recs[0].n).toBe(0);
    const steps = await rows(
      relate,
      "MATCH (:Run {id: 'run_20261128_01'})-[st:STEP]->(s:Step) RETURN st.i AS i, s.cypher AS cypher, s.chosen AS chosen, s.pruned AS pruned ORDER BY i",
    );
    expect(steps.map((s) => s.i)).toEqual([1, 2]);
    expect(steps.map((s) => JSON.parse(String(s.cypher)))).toEqual([
      ["MATCH (a) RETURN a", "MATCH (b) RETURN b"],
      ["MATCH (c) RETURN c"],
    ]);
    expect(steps.map((s) => JSON.parse(String(s.chosen)))).toEqual([["author:a1"], ["OL2W"]]);
    expect(steps.map((s) => JSON.parse(String(s.pruned)))).toEqual([["subject:s1"], []]);
  });

  it("T40-A3 il run ToG senza raccomandazioni parte in un solo statement", async () => {
    const { relate, writer } = await setup("2026-11-28T10:00:00.000Z");
    const sessionId = await writer.startSession(input);
    relate.calls.length = 0;
    await writer.writeRun(sessionId, togRun("run_20261128_01", false));
    expect(relate.calls.filter((c) => c.type === "write")).toHaveLength(1);
  });

  it("T40-A4 una sessione entrambi finita ha due run nella stessa sessione", async () => {
    const { relate, writer } = await setup("2026-11-28T10:00:00.000Z");
    const sessionId = await writer.startSession(input);
    await writer.writeRun(sessionId, pixieRun(await writer.nextRunId()));
    await writer.writeRun(sessionId, togRun(await writer.nextRunId(), true));
    const found = await rows(
      relate,
      "MATCH (:User {id: 'me'})-[:HAD]->(s:Session)-[:RAN]->(r:Run) RETURN s.id AS sid, r.id AS id, r.algo AS algo ORDER BY id",
    );
    expect(found).toEqual([
      { sid: sessionId, id: "run_20261128_01", algo: "pixie" },
      { sid: sessionId, id: "run_20261128_02", algo: "tog" },
    ]);
    const sessions = await rows(relate, "MATCH (s:Session) RETURN count(s) AS n");
    expect(sessions[0].n).toBe(1);
  });
});
