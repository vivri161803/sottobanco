import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { buildGraphIndex } from "../core/graphIndex";
import { buildSessionInput } from "../core/session";
import { closeTogRun, type PipelineBook } from "../core/pipeline";
import type { ExplainerClient } from "../core/explainer";
import { runTog } from "./tog";

const snap = fixtureSnapshot();
const graphIndex = buildGraphIndex(snap);
const worksB = new Map<string, string[]>();
for (const [kind, list] of Object.entries(snap.edges)) {
  for (const [w, b] of list as [string, string][]) worksB.set(w, [...(worksB.get(w) ?? []), `${kind}|${b}`]);
}
const byKey = new Map(snap.works.map((w) => [w.key, w]));
const labelOf = new Map(
  [...snap.authors, ...snap.subjects, ...snap.lists].map((b) => [b.key, { label: b.label, degree: b.degree }]),
);
const books = (keys: string[]): PipelineBook[] =>
  keys.flatMap((k) => {
    const w = byKey.get(k);
    return w ? [{ id: w.key, title: w.title, authors: w.authors, languages: w.languages, genre: "other" as const, blurb: w.blurb }] : [];
  });

const isBridgeId = (id: string) => /^(author|subject|list):/.test(id);
type Kind = "seeds" | "bridges" | "books" | "rank";

function harness(seedIds: string[], failAt: { kind: Kind; nth: number } | null) {
  const input = buildSessionInput({
    mode: "seeds", seeds: seedIds, languages: ["eng"], language_mode: "soft",
    genres: [], exclude: [], graph_version: graphIndex.version,
  });
  const kinds: Kind[] = [];
  const errors: unknown[] = [];
  let frontier: string[] = [];

  const query = async (_cypher: string, params: Record<string, unknown> = {}) => {
    if ("frontier" in params) {
      frontier = params.frontier as string[];
      return frontier.flatMap((k) =>
        (worksB.get(k) ?? []).map((e) => {
          const [rel, id] = e.split("|");
          const meta = labelOf.get(id)!;
          return { from: k, rel, id, label: meta.label, degree: meta.degree };
        }),
      );
    }
    const bridge = params.bridge as string;
    const seen = new Set(params.seen as string[]);
    return [...worksB.entries()]
      .filter(([k, bs]) => !seen.has(k) && bs.some((e) => e.split("|")[1] === bridge))
      .map(([k]) => {
        const w = byKey.get(k)!;
        return { id: k, title: w.title, genre: w.genre, languages: w.languages, blurb: w.blurb };
      });
  };

  const kindOf = (candidates: readonly string[], temperature?: number): Kind => {
    if (candidates.some(isBridgeId)) return "bridges";
    if (temperature === 0) return "rank";
    if (candidates.length > 0 && candidates.every((c) => seedIds.includes(c))) return "seeds";
    return "books";
  };

  const llm: ExplainerClient = {
    get calls() {
      return kinds.length;
    },
    async chatJson(_messages, o) {
      const candidates = o?.candidates ?? [];
      const kind = kindOf(candidates, o?.temperature);
      kinds.push(kind);
      if (failAt && kind === failAt.kind && kinds.filter((k) => k === kind).length === failAt.nth) {
        throw new Error("LLM down");
      }
      if (kind === "bridges") {
        const offered = candidates.filter(isBridgeId);
        return {
          bridges: offered.slice(0, 3).map((id) => ({
            from: frontier.find((k) => (worksB.get(k) ?? []).some((e) => e.split("|")[1] === id)) ?? frontier[0],
            id,
            score: 1 / Math.min(3, offered.length),
            why: "fits",
          })),
        };
      }
      if (kind === "seeds") return { seeds: candidates.slice(0, 3) };
      if (kind === "rank") return { rec: [] };
      return { books: candidates.slice(0, 4).map((id) => ({ id, score: 0.25, why: "fits" })), sufficient: false };
    },
  };

  const run = () => runTog(input, { graphIndex, query, llm, onLlmError: (e) => errors.push(e) });
  return { input, kinds, errors, llm, run };
}

const SEEDS3 = ["OL1W", "OL4W", "OL7W"];
const SEEDS5 = ["OL1W", "OL2W", "OL4W", "OL5W", "OL7W"];
const params = { k: 10, lambda: 0.7, tau: 0.15 };

describe("T37 errori dell'LLM durante l'esplorazione di ToG", () => {
  it("T37-A2 una potatura dei libri fallita al secondo passo tiene il pool del primo e segnala l'errore", async () => {
    const h = harness(SEEDS3, { kind: "books", nth: 2 });
    const pool = await h.run();
    expect(pool.length).toBeGreaterThan(0);
    expect(h.errors).toHaveLength(1);
    expect(h.kinds).toEqual(["bridges", "books", "bridges", "books"]);
  });

  it("T37-A2 una potatura dei ponti fallita al secondo passo tiene il pool del primo e segnala l'errore", async () => {
    const h = harness(SEEDS3, { kind: "bridges", nth: 2 });
    const pool = await h.run();
    expect(pool.length).toBeGreaterThan(0);
    expect(h.errors).toHaveLength(1);
    expect(h.kinds).toEqual(["bridges", "books", "bridges"]);
  });

  it("T37-A3 una scelta dei seed fallita dà un pool vuoto e segnala l'errore", async () => {
    const h = harness(SEEDS5, { kind: "seeds", nth: 1 });
    const pool = await h.run();
    expect(pool).toEqual([]);
    expect(h.errors).toHaveLength(1);
    expect(h.kinds).toEqual(["seeds"]);
  });

  it("T37-A2 senza errori non viene segnalato nulla", async () => {
    const h = harness(SEEDS3, null);
    await h.run();
    expect(h.errors).toHaveLength(0);
  });

  it("T37-A2 dopo un errore dell'esplorazione la chiusura non fa la chiamata finale e usa il template in ordine di punteggio", async () => {
    const h = harness(SEEDS3, { kind: "books", nth: 2 });
    const pool = await h.run();
    const before = h.kinds.length;
    const out = await closeTogRun(h.input, pool, params, "run_tog_err", {
      graphIndex, books, llm: h.llm, model: "m", llmFailed: true,
    });
    expect(h.kinds.length).toBe(before);
    expect(out.recommendations.length).toBeGreaterThan(0);
    const expected = [...pool].sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1)).slice(0, 10).map((c) => c.id);
    expect(out.recommendations.map((r) => r.book.id)).toEqual(expected);
    for (const rec of out.recommendations) {
      expect(rec.explanation.source).toBe("template");
      expect(rec.explanation.fallback).toBe(true);
    }
    expect(out.run.llm.calls).toBe(before);
  });

  it("T37-A3 dopo un errore con il pool vuoto la chiusura non ha raccomandazioni e non chiama l'LLM", async () => {
    const h = harness(SEEDS5, { kind: "seeds", nth: 1 });
    const pool = await h.run();
    const out = await closeTogRun(h.input, pool, params, "run_tog_err2", {
      graphIndex, books, llm: h.llm, model: "m", llmFailed: true,
    });
    expect(out.recommendations).toEqual([]);
    expect(h.kinds).toEqual(["seeds"]);
  });
});
