import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../test/fixtureGraph";
import type { RunResult } from "../types";
import { explainWithLlm, type ExplainerClient } from "./explainer";
import { buildGraphIndex } from "./graphIndex";
import type { LlmMessage } from "./llm";
import { runPipeline } from "./pipeline";
import { buildSessionInput } from "./session";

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

const seedsResult = (): RunResult =>
  runPipeline(
    buildSessionInput({
      mode: "seeds", seeds: SEEDS, languages: ["eng"], language_mode: "soft",
      genres: [], exclude: [], graph_version: graphIndex.version,
    }),
    "pixie", params, "run_llm_01", { graphIndex, books },
  );

interface Recorded {
  messages: LlmMessage[];
  candidates?: readonly string[];
}

const fakeClient = (reply: (messages: LlmMessage[]) => unknown) => {
  const recorded: Recorded[] = [];
  let calls = 0;
  const client: ExplainerClient = {
    get calls() {
      return calls;
    },
    async chatJson(messages, opts) {
      calls++;
      recorded.push({ messages, candidates: opts?.candidates });
      return reply(messages);
    },
  };
  return { client, recorded };
};

const withClaims = (r: RunResult) => r.recommendations.filter((x) => x.claims.length > 0);

describe("explainWithLlm", () => {
  it("T33-A1 fixture run has recommendations with claims", () => {
    expect(withClaims(seedsResult()).length).toBeGreaterThan(0);
  });

  it("T33-A1 one single call is made for all recommendations", async () => {
    const { client, recorded } = fakeClient(() => ({ rec: [] }));
    await explainWithLlm(seedsResult(), client, "m-test");
    expect(recorded).toHaveLength(1);
    expect(client.calls).toBe(1);
  });

  it("T33-A1 the call has a system message and a user message with one data block", async () => {
    const { client, recorded } = fakeClient(() => ({ rec: [] }));
    await explainWithLlm(seedsResult(), client, "m-test");
    const msgs = recorded[0].messages;
    expect(msgs.map((m) => m.role)).toEqual(["system", "user"]);
    expect(msgs[1].content.match(/<data>/g)).toHaveLength(1);
    expect(msgs[1].content).toMatch(/<data>[\s\S]*<\/data>/);
  });

  it("T33-A1 the data block has titles, authors and seed titles of the books with claims", async () => {
    const { client, recorded } = fakeClient(() => ({ rec: [] }));
    const r = seedsResult();
    await explainWithLlm(r, client, "m-test");
    const user = recorded[0].messages[1].content;
    for (const rec of withClaims(r)) {
      expect(user).toContain(rec.book.id);
      expect(user).toContain(rec.book.title);
      expect(user).toContain(rec.book.authors[0]);
      for (const c of rec.claims) expect(user).toContain(c.hint);
    }
  });

  it("T33-A1 the data block does not leak scores, params, paths, profile or intent", async () => {
    const { client, recorded } = fakeClient(() => ({ rec: [] }));
    const r = seedsResult();
    await explainWithLlm(r, client, "m-test");
    const all = recorded[0].messages.map((m) => m.content).join("\n");
    for (const w of ["raw_score", "rng_seed", "graph_version", "language_mode", "query_vector", "\"paths\"", "\"profile\"", "\"score\"", "\"intent\""]) {
      expect(all).not.toContain(w);
    }
    expect(all).not.toContain(r.run.id);
    expect(all).not.toContain(r.run.graph_version);
  });

  it("T33-A1 claim ids are renamed with the book rank", async () => {
    const { client, recorded } = fakeClient(() => ({ rec: [] }));
    const r = seedsResult();
    await explainWithLlm(r, client, "m-test");
    const user = recorded[0].messages[1].content;
    for (const rec of withClaims(r)) {
      rec.claims.forEach((_, i) => expect(user).toContain(`r${rec.rank}c${i + 1}`));
    }
    expect(user).not.toMatch(/"c\d+"/);
  });

  it("T33-A1 candidates are the sent book ids plus the renamed claim ids", async () => {
    const { client, recorded } = fakeClient(() => ({ rec: [] }));
    const r = seedsResult();
    await explainWithLlm(r, client, "m-test");
    const cands = recorded[0].candidates!;
    expect(cands).toBeDefined();
    for (const rec of withClaims(r)) {
      expect(cands).toContain(rec.book.id);
      rec.claims.forEach((_, i) => expect(cands).toContain(`r${rec.rank}c${i + 1}`));
    }
    for (const rec of r.recommendations.filter((x) => x.claims.length === 0)) {
      expect(cands).not.toContain(rec.book.id);
    }
  });

  it("T33-A1 books answered by the LLM get an llm explanation with local claim ids", async () => {
    const r = seedsResult();
    const target = withClaims(r)[0];
    const { client } = fakeClient(() => ({
      rec: [{ id: target.book.id, text: `A lovely match [r${target.rank}c1].`, cited: [`r${target.rank}c1`] }],
    }));
    const out = await explainWithLlm(r, client, "m-test");
    const got = out.recommendations.find((x) => x.book.id === target.book.id)!;
    expect(got.explanation.source).toBe("llm");
    expect(got.explanation.text).toBe("A lovely match [c1].");
    expect(got.explanation.cited).toEqual(["c1"]);
    expect(got.explanation.text).not.toContain(`r${target.rank}c1`);
  });

  it("T33-A1 books missing from the response keep the template explanation", async () => {
    const r = seedsResult();
    const withC = withClaims(r);
    const target = withC[0];
    const { client } = fakeClient(() => ({
      rec: [{ id: target.book.id, text: `Nice [r${target.rank}c1].`, cited: [`r${target.rank}c1`] }],
    }));
    const out = await explainWithLlm(r, client, "m-test");
    for (const rec of out.recommendations) {
      if (rec.book.id === target.book.id) continue;
      const before = r.recommendations.find((x) => x.book.id === rec.book.id)!;
      expect(rec.explanation).toEqual(before.explanation);
      expect(rec.explanation.source).toBe("template");
    }
  });

  it("T33-A1 run.llm records model and number of calls", async () => {
    const { client } = fakeClient(() => ({ rec: [] }));
    const out = await explainWithLlm(seedsResult(), client, "m-test");
    expect(out.run.llm).toEqual({ used: true, model: "m-test", calls: 1 });
  });

  it("T33-A1 a failing client leaves template explanations with fallback", async () => {
    const r = seedsResult();
    let calls = 0;
    const client: ExplainerClient = {
      get calls() {
        return calls;
      },
      async chatJson() {
        calls++;
        throw new Error("boom");
      },
    };
    const out = await explainWithLlm(r, client, "m-test");
    for (const rec of out.recommendations) {
      expect(rec.explanation.source).toBe("template");
      expect(rec.explanation.fallback).toBe(true);
    }
    expect(out.run.llm.calls).toBe(1);
  });

  it("T33-A1 no call is made when no recommendation has claims", async () => {
    const r = seedsResult();
    const bare: RunResult = {
      ...r,
      recommendations: r.recommendations.map((x) => ({ ...x, claims: [] })),
    };
    const { client, recorded } = fakeClient(() => ({ rec: [] }));
    const out = await explainWithLlm(bare, client, "m-test");
    expect(recorded).toHaveLength(0);
    expect(out.recommendations).toEqual(bare.recommendations);
  });

  it("T33-A2 the prompt of a taste session does not contain the user text", async () => {
    const phrase = "I feel lonely and want the sea";
    const input = buildSessionInput({
      mode: "taste", query: phrase, query_vector: [], seeds: SEEDS, languages: ["eng"],
      language_mode: "soft", genres: [], exclude: [], graph_version: graphIndex.version,
    });
    const r = runPipeline(input, "pixie", params, "run_taste_01", { graphIndex, books });
    const { client, recorded } = fakeClient(() => ({ rec: [] }));
    await explainWithLlm(r, client, "m-test");
    expect(recorded).toHaveLength(1);
    for (const m of recorded[0].messages) {
      expect(m.content).not.toContain(phrase);
      expect(m.content).not.toContain("lonely");
    }
  });
});
