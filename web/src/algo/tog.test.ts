import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { buildGraphIndex } from "../core/graphIndex";
import { buildSessionInput } from "../core/session";
import type { ExplainerClient } from "../core/explainer";
import type { LlmMessage } from "../core/llm";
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
const vectorOf = (id: string) => {
  const w = byKey.get(id);
  return w ? new Int8Array(Buffer.from(w.emb, "base64")) : undefined;
};

const isBridgeId = (id: string) => /^(author|subject|list):/.test(id);
const UNKNOWN = "OL999W";
const UNKNOWN_BRIDGE = "author:OL999A";

interface Options {
  sufficientAt?: number;
  junk?: boolean;
  exclude?: string[];
  chosenSeeds?: string[];
}

interface Call {
  messages: LlmMessage[];
  candidates: readonly string[];
  kind: "seeds" | "bridges" | "books";
}

interface Query {
  cypher: string;
  params: Record<string, unknown>;
}

function harness(seedIds: string[], opts: Options = {}) {
  const input = buildSessionInput({
    mode: "seeds", seeds: seedIds, languages: ["eng"], language_mode: "soft",
    genres: [], exclude: opts.exclude ?? [], graph_version: graphIndex.version,
  });
  const calls: Call[] = [];
  const queries: Query[] = [];
  let frontier: string[] = [];
  let bookCalls = 0;

  const query = async (cypher: string, params: Record<string, unknown> = {}) => {
    queries.push({ cypher, params });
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

  const llm: ExplainerClient = {
    get calls() {
      return calls.length;
    },
    async chatJson(messages, o) {
      const candidates = o?.candidates ?? [];
      if (candidates.some(isBridgeId)) {
        calls.push({ messages, candidates, kind: "bridges" });
        const bridgeIds = candidates.filter(isBridgeId);
        const picked = bridgeIds.slice(0, 3).map((id) => ({
          from: frontier.find((k) => (worksB.get(k) ?? []).some((e) => e.split("|")[1] === id)) ?? frontier[0],
          id,
          score: 1 / Math.min(3, bridgeIds.length),
          why: "fits",
        }));
        if (opts.junk) picked.push({ from: frontier[0], id: UNKNOWN_BRIDGE, score: 0.1, why: "invented" });
        return { bridges: picked };
      }
      if (candidates.length > 0 && candidates.every((c) => seedIds.includes(c))) {
        calls.push({ messages, candidates, kind: "seeds" });
        return { seeds: opts.chosenSeeds ?? candidates.slice(0, 3) };
      }
      calls.push({ messages, candidates, kind: "books" });
      bookCalls++;
      const picked = candidates.slice(0, 4).map((id) => ({ id, score: 1 / Math.min(4, candidates.length), why: "fits" }));
      if (opts.junk) picked.push({ id: UNKNOWN, score: 0.2, why: "invented" });
      return { books: picked, sufficient: opts.sufficientAt === bookCalls };
    },
  };

  const run = () => runTog(input, { graphIndex, query, llm, vectors: vectorOf });
  const frontierQueries = () => queries.filter((q) => "frontier" in q.params);
  const bookQueries = () => queries.filter((q) => "bridge" in q.params);
  return { input, calls, queries, run, frontierQueries, bookQueries };
}

const SEEDS3 = ["OL1W", "OL4W", "OL7W"];
const SEEDS5 = ["OL1W", "OL2W", "OL4W", "OL5W", "OL7W"];

describe("runTog", () => {
  it("T35-A1 with 3 seeds there is no seed-choice call", async () => {
    const h = harness(SEEDS3);
    await h.run();
    expect(h.calls.filter((c) => c.kind === "seeds")).toHaveLength(0);
    expect(h.calls.length).toBeGreaterThan(0);
  });

  it("T35-A1 with 3 seeds the first frontier is the Pixie seeds", async () => {
    const h = harness(SEEDS3);
    await h.run();
    expect([...(h.frontierQueries()[0].params.frontier as string[])].sort()).toEqual([...SEEDS3].sort());
    expect(h.input.seeds.map((s) => s.id).sort()).toEqual([...SEEDS3].sort());
  });

  it("T35-A1 with 3 seeds there are at most 5 LLM calls", async () => {
    const h = harness(SEEDS3);
    const out = await h.run();
    expect(h.calls.length).toBeLessThanOrEqual(5);
    expect(out.length).toBeGreaterThan(0);
  });

  it("T35-A1 the pool has candidates with paths that start at a seed and end at the candidate", async () => {
    const h = harness(SEEDS3);
    const out = await h.run();
    for (const c of out) {
      expect(c.paths.length).toBeGreaterThan(0);
      for (const p of c.paths) {
        expect(SEEDS3).toContain(p.seed);
        expect(p.nodes[0]).toBe(p.seed);
        expect(p.nodes[p.nodes.length - 1]).toBe(c.id);
      }
    }
  });

  it("T35-A2 with 5 seeds one extra call chooses the seeds", async () => {
    const h = harness(SEEDS5);
    await h.run();
    const seedCalls = h.calls.filter((c) => c.kind === "seeds");
    expect(seedCalls).toHaveLength(1);
    expect([...seedCalls[0].candidates].sort()).toEqual([...SEEDS5].sort());
    expect(h.calls[0].kind).toBe("seeds");
  });

  it("T35-A2 with 5 seeds there are at most 6 LLM calls", async () => {
    const h = harness(SEEDS5);
    await h.run();
    expect(h.calls.length).toBeLessThanOrEqual(6);
  });

  it("T35-A2 with 5 seeds the first frontier is made of the chosen seeds", async () => {
    const chosen = ["OL2W", "OL5W", "OL7W"];
    const h = harness(SEEDS5, { chosenSeeds: chosen });
    await h.run();
    expect([...(h.frontierQueries()[0].params.frontier as string[])].sort()).toEqual(chosen);
  });

  it("T35-A3 a sufficient answer at the first step skips the second", async () => {
    const h = harness(SEEDS3, { sufficientAt: 1 });
    const out = await h.run();
    expect(h.frontierQueries()).toHaveLength(1);
    expect(h.calls).toHaveLength(2);
    expect(out.length).toBeGreaterThan(0);
  });

  it("T35-A3 without sufficient there are two steps", async () => {
    const h = harness(SEEDS3);
    await h.run();
    expect(h.frontierQueries()).toHaveLength(2);
    expect(h.calls).toHaveLength(4);
  });

  it("T35-A4 unknown ids in the pruning answers are discarded without errors", async () => {
    const h = harness(SEEDS3, { junk: true });
    const out = await h.run();
    expect(out.map((c) => c.id)).not.toContain(UNKNOWN);
    expect(h.bookQueries().map((q) => q.params.bridge)).not.toContain(UNKNOWN_BRIDGE);
    expect(out.length).toBeGreaterThan(0);
  });

  it("T35-A4 evaluated books do not come back as candidates", async () => {
    const h = harness(SEEDS3);
    const out = await h.run();
    const ids = out.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SEEDS3) expect(ids).not.toContain(s);
    const bookQs = h.bookQueries();
    const firstStepEvaluated = h.calls.find((c) => c.kind === "books")!.candidates;
    const last = bookQs[bookQs.length - 1];
    for (const id of firstStepEvaluated) expect(last.params.seen as string[]).toContain(id);
    for (const s of SEEDS3) expect(bookQs[0].params.seen as string[]).toContain(s);
  });

  it("T35-A4 excluded books start in seen and are never candidates", async () => {
    const h = harness(SEEDS3, { exclude: ["OL2W", "OL3W"] });
    const out = await h.run();
    for (const q of h.bookQueries()) {
      expect(q.params.seen as string[]).toContain("OL2W");
      expect(q.params.seen as string[]).toContain("OL3W");
    }
    expect(out.map((c) => c.id)).not.toContain("OL2W");
    expect(out.map((c) => c.id)).not.toContain("OL3W");
  });

  it("T35-A4 each bridge is searched once at most per step", async () => {
    const h = harness(SEEDS3);
    await h.run();
    const bridges = h.bookQueries().map((q) => q.params.bridge as string);
    expect(bridges.length).toBeGreaterThan(0);
    expect(new Set(bridges).size).toBe(bridges.length);
    expect(bridges.length).toBeLessThanOrEqual(6);
  });
});
