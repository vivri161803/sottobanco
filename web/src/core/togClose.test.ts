import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { buildGraphIndex } from "./graphIndex";
import { buildSessionInput } from "./session";
import { closeTogRun, type PipelineBook } from "./pipeline";
import { createLlmClient, type LlmSettings } from "./llm";
import type { ExplainerClient } from "./explainer";
import type { Candidate } from "../types";

const graphIndex = buildGraphIndex(fixtureSnapshot());
const params = { k: 10, lambda: 0.7, tau: 0.15 };
const bookId = (lang: string, n: number) => `${lang === "eng" ? "E" : "I"}${String(n).padStart(2, "0")}W`;
const isBook = (id: string) => /^[EI]\d+W$/.test(id);

const candidate = (id: string, score: number): Candidate => ({
  id,
  score,
  seedWeight: { OL1W: score },
  via: { "author:OL1A": 1 },
  paths: [{ id: "p1", seed: "OL1W", nodes: ["OL1W", "author:OL1A", id], weight: score }],
});

const buildPool = (perLang: number): Candidate[] => {
  const out: Candidate[] = [];
  for (let n = 1; n <= perLang; n++) {
    out.push(candidate(bookId("eng", n), 1 - n * 0.01));
    out.push(candidate(bookId("ita", n), 1 - n * 0.01 - 0.005));
  }
  return out;
};

const books = (keys: string[]): PipelineBook[] =>
  keys.map((k) => ({
    id: k,
    title: `Title ${k}`,
    authors: ["Ada Writer"],
    languages: k.startsWith("E") ? ["eng"] : ["ita"],
    genre: "other" as const,
    blurb: `Blurb ${k}`,
  }));

const makeInput = (mode: "soft" | "hard" = "hard") =>
  buildSessionInput({
    mode: "seeds", seeds: ["OL1W"], languages: ["eng"], language_mode: mode,
    genres: [], exclude: [], graph_version: graphIndex.version,
  });

interface Sent {
  messages: { role: string; content: string }[];
  candidates: readonly string[];
  temperature?: number;
}

const sentBooks = (s: Sent) => s.candidates.filter(isBook);

const claimOf = (s: Sent, rank: number) => s.candidates.find((c) => new RegExp(`^r${rank}c\\d+$`).test(c))!;

const goodAnswer = (s: Sent, pick: (ids: string[]) => string[], badRanks: number[] = []) => {
  const ids = sentBooks(s);
  return {
    rec: pick(ids).map((id) => {
      const rank = ids.indexOf(id) + 1;
      if (badRanks.includes(rank)) return { id, text: "Fits well [r99c9].", cited: ["r99c9"] };
      const claim = claimOf(s, rank);
      return { id, text: `Fits well [${claim}].`, cited: [claim] };
    }),
  };
};

const scriptedClient = (reply: (s: Sent) => unknown) => {
  const sent: Sent[] = [];
  const client: ExplainerClient = {
    get calls() {
      return sent.length;
    },
    async chatJson(messages, opts) {
      const s = { messages, candidates: opts?.candidates ?? [], temperature: opts?.temperature };
      sent.push(s);
      return reply(s);
    },
  };
  return { client, sent };
};

const close = (pool: Candidate[], client: ExplainerClient, mode: "soft" | "hard" = "hard") =>
  closeTogRun(makeInput(mode), pool, params, "run_tog_01", { graphIndex, books, llm: client, model: "m" });

const failingClient = () => {
  const settings: LlmSettings = { provider: "openai-compatible", baseUrl: "http://h:1/v1", model: "m", apiKey: "" };
  const fetchFn = async () => {
    throw new TypeError("network");
  };
  return createLlmClient(settings, fetchFn as unknown as typeof fetch, { sleep: async () => {} });
};

const topByScore = (pool: Candidate[], lang: string) =>
  pool.filter((c) => c.id.startsWith(lang === "eng" ? "E" : "I")).sort((a, b) => b.score - a.score).map((c) => c.id);

describe("T37 chiusura del run ToG", () => {
  it("T37-A1 in modalità vincolante la chiamata finale riceve solo libri nelle lingue scelte", async () => {
    const { client, sent } = scriptedClient((s) => goodAnswer(s, (ids) => ids.slice(0, 10)));
    await close(buildPool(30), client);
    expect(sent).toHaveLength(1);
    const ids = sentBooks(sent[0]);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.every((id) => id.startsWith("E"))).toBe(true);
    expect(sent[0].messages.map((m) => m.content).join("\n")).not.toMatch(/\bI\d{2}W\b/);
  });

  it("T37-A1 la chiamata finale riceve al massimo 20 libri e sono diversi tra loro", async () => {
    const { client, sent } = scriptedClient((s) => goodAnswer(s, (ids) => ids.slice(0, 10)));
    await close(buildPool(30), client);
    const ids = sentBooks(sent[0]);
    expect(ids.length).toBeLessThanOrEqual(20);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("T37-A1 un libro presente due volte nel pool viene mandato una volta sola", async () => {
    const { client, sent } = scriptedClient((s) => goodAnswer(s, (ids) => ids.slice(0, 10)));
    const pool = buildPool(30);
    await close([...pool, candidate("E01W", 0.5)], client);
    const ids = sentBooks(sent[0]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("T37-A1 con il pool a metà in italiano le raccomandazioni finali sono tutte inglesi", async () => {
    const { client } = scriptedClient((s) => goodAnswer(s, (ids) => ids.slice(0, 10)));
    const out = await close(buildPool(30), client);
    expect(out.recommendations).toHaveLength(10);
    expect(out.recommendations.every((r) => r.book.languages.includes("eng"))).toBe(true);
    expect(out.run.algo).toBe("tog");
    expect(out.trace.kind).toBe("tog");
  });

  it("T37-A2 con il ranking fallito due volte il run si chiude con i libri del pool in ordine di punteggio", async () => {
    const pool = buildPool(30);
    const out = await close(pool, failingClient());
    expect(out.recommendations.map((r) => r.book.id)).toEqual(topByScore(pool, "eng").slice(0, 10));
    expect(out.recommendations.map((r) => r.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(out.run.llm.calls).toBe(2);
  });

  it("T37-A2 con il ranking fallito ogni raccomandazione ha il template segnato come ripiego", async () => {
    const out = await close(buildPool(30), failingClient());
    for (const rec of out.recommendations) {
      expect(rec.explanation.source).toBe("template");
      expect(rec.explanation.fallback).toBe(true);
      expect(rec.explanation.text.length).toBeGreaterThan(0);
    }
  });

  it("T37-A2 con il ranking che restituisce solo id non validi si usa il pool in ordine di punteggio", async () => {
    const pool = buildPool(30);
    const { client } = scriptedClient(() => ({ rec: [{ id: "ZZZ", text: "x [r1c1].", cited: ["r1c1"] }] }));
    const out = await close(pool, client);
    expect(out.recommendations.map((r) => r.book.id)).toEqual(topByScore(pool, "eng").slice(0, 10));
    expect(out.recommendations.every((r) => r.explanation.source === "template" && r.explanation.fallback === true)).toBe(true);
  });

  it("T37-A2 con meno di 10 id validi la lista si completa dal pool in ordine di punteggio", async () => {
    const pool = buildPool(30);
    const { client, sent } = scriptedClient((s) => goodAnswer(s, (ids) => [ids[14], ids[12], ids[11]]));
    const out = await close(pool, client);
    const ordered = topByScore(pool, "eng");
    const llmPicks = [ordered[14], ordered[12], ordered[11]];
    expect(sent).toHaveLength(1);
    expect(out.recommendations).toHaveLength(10);
    expect(out.recommendations.slice(0, 3).map((r) => r.book.id)).toEqual(llmPicks);
    expect(out.recommendations.slice(3).map((r) => r.book.id)).toEqual(
      ordered.filter((id) => !llmPicks.includes(id)).slice(0, 7),
    );
    expect(new Set(out.recommendations.map((r) => r.book.id)).size).toBe(10);
  });

  it("T37-A2 i libri scelti dall'LLM tengono la spiegazione LLM e quelli completati il template di ripiego", async () => {
    const { client } = scriptedClient((s) => goodAnswer(s, (ids) => [ids[0], ids[1], ids[2]]));
    const out = await close(buildPool(30), client);
    for (const rec of out.recommendations.slice(0, 3)) {
      expect(rec.explanation.source).toBe("llm");
      expect(rec.explanation.fallback).toBeFalsy();
    }
    for (const rec of out.recommendations.slice(3)) {
      expect(rec.explanation.source).toBe("template");
      expect(rec.explanation.fallback).toBe(true);
    }
  });

  it("T37-A2 il pool con meno di 10 libri validi dà una lista più corta senza errori", async () => {
    const out = await close(buildPool(4), failingClient());
    expect(out.recommendations).toHaveLength(4);
  });

  it("T37-A3 con il pool vuoto ToG non ha raccomandazioni e non chiama l'LLM", async () => {
    const { client, sent } = scriptedClient(() => ({ rec: [] }));
    const out = await close([], client);
    expect(out.recommendations).toEqual([]);
    expect(out.run.algo).toBe("tog");
    expect(sent).toHaveLength(0);
  });

  it("T37-A3 con il pool tutto fuori lingua in modalità vincolante ToG non ha raccomandazioni", async () => {
    const { client } = scriptedClient(() => ({ rec: [] }));
    const onlyItalian = buildPool(5).filter((c) => c.id.startsWith("I"));
    const out = await close(onlyItalian, client);
    expect(out.recommendations).toEqual([]);
  });

  it("T37-A4 un libro con citazioni non valide prende il template e gli altri restano LLM", async () => {
    const { client } = scriptedClient((s) => goodAnswer(s, (ids) => ids.slice(0, 10), [3]));
    const out = await close(buildPool(30), client);
    expect(out.recommendations).toHaveLength(10);
    const bad = out.recommendations[2];
    expect(bad.explanation.source).toBe("template");
    expect(bad.explanation.fallback).toBe(true);
    expect(bad.explanation.cited).toEqual(["c1"]);
    for (const rec of out.recommendations.filter((r) => r !== bad)) {
      expect(rec.explanation.source).toBe("llm");
      expect(rec.explanation.fallback).toBeFalsy();
    }
  });

  it("T37-A4 una citazione di un altro libro manda il libro al template", async () => {
    const { client } = scriptedClient((s) => {
      const ids = sentBooks(s).slice(0, 10);
      return {
        rec: ids.map((id, i) => {
          const rank = i === 0 ? 2 : i + 1;
          const claim = claimOf(s, rank);
          return { id, text: `Fits [${claim}].`, cited: [claim] };
        }),
      };
    });
    const out = await close(buildPool(30), client);
    expect(out.recommendations[0].explanation.source).toBe("template");
    expect(out.recommendations[0].explanation.fallback).toBe(true);
    expect(out.recommendations[1].explanation.source).toBe("llm");
  });

  it("T37-A4 le citazioni valide diventano gli id locali delle affermazioni del libro", async () => {
    const { client } = scriptedClient((s) => goodAnswer(s, (ids) => ids.slice(0, 10)));
    const out = await close(buildPool(30), client);
    const rec = out.recommendations[0];
    expect(rec.explanation.cited).toEqual(["c1"]);
    expect(rec.explanation.text).toContain("[c1]");
    expect(rec.claims.map((c) => c.id)).toContain("c1");
  });
});
