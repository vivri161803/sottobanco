import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { importSnapshot } from "./relateImport";
import { buildGraphIndex } from "./graphIndex";
import { closeTogRun, runPipeline } from "./pipeline";
import { buildSessionInput } from "./session";
import { createUserStore, type UserStoreRelate } from "./userStore";
import { createRunWriter } from "./runWriter";
import { runTog } from "../algo/tog";
import type { ExplainerClient } from "./explainer";
import type { LlmMessage } from "./llm";
import type { Recommendation, RunResult, SessionInput } from "../types";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));
const AT = "2026-12-03T10:00:00.000Z";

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
const togParams = { k: 10, lambda: 0.7, tau: 0.15 };
const SEEDS = ["OL1W", "OL4W", "OL7W"];
const snap = fixtureSnapshot();
const graphIndex = buildGraphIndex(snap);
const byKey = new Map(snap.works.map((w) => [w.key, w]));
const books = (keys: string[]) =>
  keys.flatMap((k) => {
    const w = byKey.get(k);
    return w
      ? [{ id: w.key, title: w.title, authors: w.authors, languages: w.languages, genre: "other" as const, blurb: w.blurb }]
      : [];
  });
const vectorOf = (id: string) => {
  const w = byKey.get(id);
  return w ? new Int8Array(Buffer.from(w.emb, "base64")) : undefined;
};

const inputFor = (): SessionInput =>
  buildSessionInput({
    mode: "seeds", seeds: SEEDS, languages: ["eng"], language_mode: "soft", genres: [],
    exclude: [], graph_version: graphIndex.version,
  });

const letter = (i: number) => String.fromCharCode(65 + i);
const likedTitle = (i: number) => `Liked${letter(i)}Book`;
const droppedTitle = (i: number) => `Dropped${letter(i)}Book`;

async function world(liked: number, dropped: number) {
  const relate = memoryRelate();
  const store = createUserStore(relate, () => AT);
  await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
  const writer = createRunWriter(relate, () => AT);
  const input = inputFor();
  const sid = await writer.startSession(input);
  const base: RunResult = runPipeline(input, "pixie", params, "run_20261203_01", { graphIndex, books, now: () => 0 });
  const template = base.recommendations[0];
  const make = (rank: number, id: string, title: string, nodes: string[]): Recommendation => ({
    ...template,
    rank,
    book: { ...template.book, id, title },
    paths: [{ id: "p1", seed: "OL1W", nodes: ["OL1W", ...nodes, id], weight: 1 }],
  });
  const recs: Recommendation[] = [];
  for (let i = 0; i < liked; i++) {
    const subjects = [1, 2, 3, 4, 5, 6].filter((j) => i + 1 <= 7 - j).map((j) => `subject:s${j}`);
    recs.push(make(recs.length + 1, `X${i}W`, likedTitle(i), ["author:OL3A", ...subjects]));
  }
  for (let i = 0; i < dropped; i++) {
    recs.push(make(recs.length + 1, `Y${i}W`, droppedTitle(i), ["author:OL3A"]));
  }
  await writer.writeRun(sid, { ...base, recommendations: recs });
  for (let i = 0; i < liked; i++) await store.addFeedback(`run_20261203_01_${i + 1}`, "like");
  for (let i = 0; i < dropped; i++) await store.addFeedback(`run_20261203_01_${liked + i + 1}`, "dislike");
  return { relate, store, input };
}

const count = (text: string, re: RegExp) => (text.match(re) ?? []).length;

interface Sent {
  messages: LlmMessage[];
  candidates: readonly string[];
}

const isBridge = (id: string) => /^(author|subject|list):/.test(id);
const isClaim = (id: string) => /^r\d+c\d+$/.test(id);

function scriptedLlm() {
  const sent: Sent[] = [];
  const client: ExplainerClient = {
    get calls() {
      return sent.length;
    },
    async chatJson(messages, opts) {
      const candidates = opts?.candidates ?? [];
      sent.push({ messages, candidates });
      const bridgeIds = candidates.filter(isBridge);
      if (bridgeIds.length > 0) {
        const frontier = candidates.filter((c) => !isBridge(c));
        return {
          bridges: bridgeIds.slice(0, 3).map((id) => ({ from: frontier[0], id, score: 1 / Math.min(3, bridgeIds.length), why: "fits" })),
        };
      }
      if (candidates.some(isClaim)) return { rec: [] };
      return { books: candidates.slice(0, 4).map((id) => ({ id, score: 0.25, why: "fits" })), sufficient: false };
    },
  };
  return { client, sent };
}

async function runWith(relate: UserStoreRelate, memory: string | undefined) {
  const { client, sent } = scriptedLlm();
  const input = inputFor();
  const pool = await runTog(input, {
    graphIndex,
    query: (cypher, p) => relate.request("query", { cypher, params: p }),
    llm: client,
    vectors: vectorOf,
    ...(memory === undefined ? {} : { memory }),
  });
  await closeTogRun(input, pool, togParams, "run_20261204_01", {
    graphIndex, books, vectors: vectorOf, now: () => 0, llm: client, model: "m", ...(memory === undefined ? {} : { memory }),
  });
  const text = (s: Sent) => s.messages.map((m) => m.content).join("\n");
  const bridgeCalls = sent.filter((s) => s.candidates.some(isBridge));
  const rankingCalls = sent.filter((s) => s.candidates.some(isClaim));
  return { sent, bridgeCalls, rankingCalls, text };
}

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

describe("memoria dell'agente ToG", () => {
  it("T47-A1 il riassunto contiene al massimo 5 libri piaciuti", async () => {
    const { store } = await world(8, 7);
    const summary = await store.memorySummary();
    const n = count(summary, /Liked[A-Z]Book/g);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(5);
  });

  it("T47-A1 il riassunto contiene al massimo 5 libri scartati", async () => {
    const { store } = await world(8, 7);
    const summary = await store.memorySummary();
    const n = count(summary, /Dropped[A-Z]Book/g);
    expect(n).toBeGreaterThan(0);
    expect(n).toBeLessThanOrEqual(5);
  });

  it("T47-A1 il riassunto contiene al massimo 5 subject ricorrenti, i piu frequenti", async () => {
    const { store } = await world(8, 7);
    const summary = await store.memorySummary();
    expect(count(summary, /Subject \d/g)).toBe(5);
    for (const n of [1, 2, 3, 4, 5]) expect(summary).toContain(`Subject ${n}`);
    expect(summary).not.toContain("Subject 6");
  });

  it("T47-A1 con meno di 5 libri per tipo il riassunto li riporta tutti", async () => {
    const { store } = await world(3, 2);
    const summary = await store.memorySummary();
    expect(count(summary, /Liked[A-Z]Book/g)).toBe(3);
    expect(count(summary, /Dropped[A-Z]Book/g)).toBe(2);
  });

  it("T47-A1 il riassunto e una stringa costruita senza LLM e identica a ogni lettura", async () => {
    const { store } = await world(8, 7);
    const first = await store.memorySummary();
    expect(typeof first).toBe("string");
    expect(await store.memorySummary()).toBe(first);
  });

  it("T47-A1 il prompt della potatura dei ponti contiene il riassunto a ogni salto", async () => {
    const { relate, store } = await world(8, 7);
    const summary = await store.memorySummary();
    expect(summary.length).toBeGreaterThan(0);
    const { bridgeCalls, text } = await runWith(relate, summary);
    expect(bridgeCalls.length).toBeGreaterThan(0);
    for (const call of bridgeCalls) expect(text(call)).toContain(summary);
  });

  it("T47-A1 il prompt del ranking contiene il riassunto", async () => {
    const { relate, store } = await world(8, 7);
    const summary = await store.memorySummary();
    expect(summary.length).toBeGreaterThan(0);
    const { rankingCalls, text } = await runWith(relate, summary);
    expect(rankingCalls).toHaveLength(1);
    expect(text(rankingCalls[0])).toContain(summary);
  });

  it("T47-A1 il numero di chiamate LLM non cambia con la memoria", async () => {
    const { relate, store } = await world(8, 7);
    const summary = await store.memorySummary();
    expect(summary.length).toBeGreaterThan(0);
    const withMemory = await runWith(relate, summary);
    const without = await runWith(relate, undefined);
    expect(withMemory.sent.length).toBeGreaterThan(0);
    expect(withMemory.sent).toHaveLength(without.sent.length);
  });

  it("T47-A2 senza memoria nessun prompt contiene il riassunto ne titoli delle sessioni passate", async () => {
    const { relate } = await world(8, 7);
    const { sent, text } = await runWith(relate, undefined);
    expect(sent.length).toBeGreaterThan(0);
    for (const call of sent) {
      expect(text(call)).not.toMatch(/Reader memory/);
      expect(text(call)).not.toMatch(/Liked[A-Z]Book|Dropped[A-Z]Book/);
    }
  });
});
