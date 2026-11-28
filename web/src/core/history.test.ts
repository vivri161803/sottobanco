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
import { historyHTML } from "../screens/history";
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
const snap = fixtureSnapshot();
const graphIndex = buildGraphIndex(snap);
const byKey = new Map(snap.works.map((w) => [w.key, w]));
const books = (keys: string[]) =>
  keys.map((k) => {
    const w = byKey.get(k)!;
    return { id: w.key, title: w.title, authors: w.authors, languages: w.languages, genre: "other" as const, blurb: w.blurb };
  });

const inputFor = (mode: "taste" | "seeds", seeds: string[], query = ""): SessionInput =>
  mode === "taste"
    ? buildSessionInput({
        mode, query, query_vector: Array.from({ length: 384 }, (_, j) => ((j * 7) % 255 - 127) / 127),
        seeds, languages: ["eng"], language_mode: "soft", genres: [], exclude: [], graph_version: graphIndex.version,
      })
    : buildSessionInput({
        mode, seeds, languages: ["eng"], language_mode: "soft", genres: [], exclude: [], graph_version: graphIndex.version,
      });

const pixieRun = (input: SessionInput, id: string): RunResult =>
  runPipeline(input, "pixie", params, id, { graphIndex, books });

const togRun = (input: SessionInput, id: string): RunResult => {
  const base = pixieRun(input, id);
  return { ...base, run: { ...base.run, id, algo: "tog" }, trace: { kind: "tog", steps: [] } };
};

async function setup(...dates: string[]) {
  const relate = memoryRelate();
  await createUserStore(relate).saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
  let i = 0;
  const now = () => dates[Math.min(i++, dates.length - 1)];
  return { relate, writer: createRunWriter(relate, now) };
}

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

describe("storico delle sessioni", () => {
  it("T41-A1 dopo un ricaricamento le sessioni escono dalla più recente", async () => {
    const { relate, writer } = await setup("2026-11-26T10:00:00.000Z", "2026-11-27T10:00:00.000Z");
    const older = inputFor("seeds", ["OL1W", "OL4W"]);
    const newer = inputFor("taste", ["OL2W", "OL5W"], "Poems for the evening");
    const s1 = await writer.startSession(older);
    await writer.writeRun(s1, pixieRun(older, "run_20261126_01"));
    const s2 = await writer.startSession(newer);
    await writer.writeRun(s2, pixieRun(newer, "run_20261127_01"));
    const reloaded = createUserStore(relate);
    const history = await reloaded.history();
    expect(history.map((s) => s.id)).toEqual([s2, s1]);
  });

  it("T41-A1 ogni sessione porta modalità, frase e algoritmi usati", async () => {
    const { relate, writer } = await setup("2026-11-26T10:00:00.000Z", "2026-11-27T10:00:00.000Z");
    const older = inputFor("seeds", ["OL1W", "OL4W"]);
    const newer = inputFor("taste", ["OL2W", "OL5W"], "Poems for the evening");
    const s1 = await writer.startSession(older);
    await writer.writeRun(s1, pixieRun(older, "run_20261126_01"));
    await writer.writeRun(s1, togRun(older, "run_20261126_02"));
    const s2 = await writer.startSession(newer);
    await writer.writeRun(s2, pixieRun(newer, "run_20261127_01"));
    const history = await createUserStore(relate).history();
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({ id: s2, mode: "taste", query: "Poems for the evening", algos: ["pixie"] });
    expect(history[1]).toMatchObject({ id: s1, mode: "seeds", query: "" });
    expect([...history[1].algos].sort()).toEqual(["pixie", "tog"]);
  });

  it("T41-A1 la schermata mostra le sessioni in ordine con modalità, frase e algoritmo", async () => {
    const { relate, writer } = await setup("2026-11-26T10:00:00.000Z", "2026-11-27T10:00:00.000Z");
    const older = inputFor("seeds", ["OL1W"]);
    const newer = inputFor("taste", ["OL2W"], "Poems for the evening");
    const s1 = await writer.startSession(older);
    await writer.writeRun(s1, togRun(older, "run_20261126_01"));
    const s2 = await writer.startSession(newer);
    await writer.writeRun(s2, pixieRun(newer, "run_20261127_01"));
    const html = historyHTML(await createUserStore(relate).history(), (key) => byKey.get(key)?.title ?? key);
    expect(html).toContain("Poems for the evening");
    expect(html).toContain("By mood");
    expect(html).toContain("From my books");
    expect(html).toContain("Pixie");
    expect(html).toContain("ToG");
    expect(html.indexOf("Poems for the evening")).toBeLessThan(html.indexOf("From my books"));
  });

  it("T41-A2 la sessione porta i seed in ordine di rank", async () => {
    const { relate, writer } = await setup("2026-11-27T10:00:00.000Z");
    const input = inputFor("seeds", ["OL1W", "OL4W", "OL7W"]);
    const sid = await writer.startSession(input);
    await writer.writeRun(sid, pixieRun(input, "run_20261127_01"));
    const [session] = await createUserStore(relate).history();
    expect(session.seeds.map((s) => s.work_key)).toEqual(input.seeds.map((s) => s.id));
    expect(session.seeds.map((s) => s.rank)).toEqual(input.seeds.map((s) => s.rank));
  });

  it("T41-A2 la sessione conta i mi piace dei Rec di tutti i suoi run", async () => {
    const { relate, writer } = await setup("2026-11-27T10:00:00.000Z");
    const input = inputFor("seeds", ["OL1W", "OL4W"]);
    const sid = await writer.startSession(input);
    const pixie = pixieRun(input, "run_20261127_01");
    const tog = togRun(input, "run_20261127_02");
    await writer.writeRun(sid, pixie);
    await writer.writeRun(sid, tog);
    const like = (id: string, value: string) =>
      relate.request("write", {
        cypher: "MATCH (u:User {id: 'me'}), (x:Rec {id: $id}) CREATE (u)-[:FEEDBACK {value: $value, at: '2026-11-27T11:00:00.000Z'}]->(x)",
        params: { id, value },
      });
    await like("run_20261127_01_1", "like");
    await like("run_20261127_02_2", "like");
    await like("run_20261127_01_2", "dislike");
    const [session] = await createUserStore(relate).history();
    expect(session.liked).toBe(2);
  });

  it("T41-A2 una sessione senza feedback ha zero mi piace", async () => {
    const { relate, writer } = await setup("2026-11-27T10:00:00.000Z");
    const input = inputFor("seeds", ["OL1W"]);
    const sid = await writer.startSession(input);
    await writer.writeRun(sid, pixieRun(input, "run_20261127_01"));
    const [session] = await createUserStore(relate).history();
    expect(session.liked).toBe(0);
  });

  it("T41-A2 la schermata mostra i titoli dei seed e il numero di mi piace", () => {
    const html = historyHTML(
      [{ id: "ses_20261127T100000000Z", at: "2026-11-27T10:00:00.000Z", mode: "seeds", query: "", seeds: [{ work_key: "OL1W", rank: 1, w: 1 }, { work_key: "OL4W", rank: 2, w: 1 }], algos: ["pixie"], liked: 7 }] as never,
      (key) => ({ OL1W: "First Seed Title", OL4W: "Second Seed Title" })[key] ?? key,
    );
    expect(html).toContain("First Seed Title");
    expect(html).toContain("Second Seed Title");
    expect(html).toContain("7 liked");
  });

  it("T41-A3 con più di 50 sessioni lo storico ne mostra 50, le più recenti", async () => {
    const relate = memoryRelate();
    await createUserStore(relate).saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
    const pad = (n: number) => String(n).padStart(2, "0");
    for (let n = 0; n < 60; n++) {
      const at = `2026-10-${pad(1 + Math.floor(n / 24))}T${pad(n % 24)}:00:00.000Z`;
      await relate.request("write", {
        cypher:
          "MATCH (u:User {id: 'me'}) CREATE (u)-[:HAD]->(s:Session {id: $sid, at: $at, mode: 'seeds', query: ''})-[:RAN]->(:Run {id: $rid, algo: 'pixie'})",
        params: { sid: `ses_${n}`, at, rid: `run_${n}` },
      });
    }
    const history = await createUserStore(relate).history();
    expect(history).toHaveLength(50);
    expect(history[0].at >= history[49].at).toBe(true);
    expect(history.map((s) => s.id)).not.toContain("ses_0");
  });

  it("T41-A3 con 50 sessioni a due run lo storico mostra comunque sessioni intere", async () => {
    const relate = memoryRelate();
    await createUserStore(relate).saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
    for (let n = 0; n < 52; n++) {
      const at = `2026-10-${pad2(1 + Math.floor(n / 24))}T${pad2(n % 24)}:00:00.000Z`;
      await relate.request("write", {
        cypher:
          "MATCH (u:User {id: 'me'}) CREATE (u)-[:HAD]->(s:Session {id: $sid, at: $at, mode: 'seeds', query: ''}), (s)-[:RAN]->(:Run {id: $r1, algo: 'pixie'}), (s)-[:RAN]->(:Run {id: $r2, algo: 'tog'})",
        params: { sid: `ses_${n}`, at, r1: `run_${n}_a`, r2: `run_${n}_b` },
      });
    }
    const history = await createUserStore(relate).history();
    expect(history).toHaveLength(50);
    for (const s of history) expect([...s.algos].sort()).toEqual(["pixie", "tog"]);
  });
});

const pad2 = (n: number) => String(n).padStart(2, "0");
