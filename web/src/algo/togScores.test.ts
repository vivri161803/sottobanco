import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { buildGraphIndex } from "../core/graphIndex";
import { buildSessionInput } from "../core/session";
import type { ExplainerClient } from "../core/explainer";
import { pathScore, rescaleScores, runTog } from "./tog";

const graphIndex = buildGraphIndex(fixtureSnapshot());
const SEED = "OL1W";

const isBridgeId = (id: string) => /^(author|subject|list):/.test(id);

interface Script {
  hop1Bridges: { id: string; score: number }[];
  hop1Books: Record<string, string[]>;
  hop1Scores: Record<string, number>;
  hop2Bridge?: (from: string) => string;
  hop2Books?: Record<string, string[]>;
  hop2Score?: number;
  sufficientAtFirst?: boolean;
}

function run(script: Script) {
  const input = buildSessionInput({
    mode: "seeds", seeds: [SEED], languages: ["eng"], language_mode: "soft",
    genres: [], exclude: [], graph_version: graphIndex.version,
  });
  let frontier: string[] = [];
  let hop = 0;
  let bookCalls = 0;
  const bookQueryBridges: string[] = [];

  const query = async (_cypher: string, params: Record<string, unknown> = {}) => {
    if ("frontier" in params) {
      hop++;
      frontier = params.frontier as string[];
      if (hop === 1) {
        return script.hop1Bridges.map((b) => ({ from: SEED, rel: "WRITTEN_BY", id: b.id, label: b.id, degree: 3 }));
      }
      return frontier.map((k) => ({ from: k, rel: "WRITTEN_BY", id: script.hop2Bridge!(k), label: script.hop2Bridge!(k), degree: 3 }));
    }
    const bridge = params.bridge as string;
    bookQueryBridges.push(bridge);
    const ids = (hop === 1 ? script.hop1Books[bridge] : script.hop2Books?.[bridge]) ?? [];
    return ids.map((id) => ({ id, title: id, genre: "other", languages: ["eng"], blurb: "" }));
  };

  const llm: ExplainerClient = {
    get calls() {
      return 0;
    },
    async chatJson(_m, o) {
      const candidates = o?.candidates ?? [];
      if (candidates.some(isBridgeId)) {
        const offered = candidates.filter(isBridgeId);
        if (hop === 1) {
          return { bridges: script.hop1Bridges.map((b) => ({ from: SEED, id: b.id, score: b.score, why: "x" })) };
        }
        return {
          bridges: offered.map((id) => ({
            from: frontier.find((k) => script.hop2Bridge!(k) === id)!,
            id,
            score: 1 / offered.length,
            why: "x",
          })),
        };
      }
      bookCalls++;
      if (bookCalls === 1) {
        return {
          books: candidates.filter((c) => c in script.hop1Scores).map((id) => ({ id, score: script.hop1Scores[id], why: "x" })),
          sufficient: script.sufficientAtFirst === true,
        };
      }
      return { books: candidates.map((id) => ({ id, score: script.hop2Score ?? 1 / candidates.length, why: "x" })), sufficient: false };
    },
  };

  return { run: () => runTog(input, { graphIndex, query, llm }), bookQueryBridges };
}

describe("rescaleScores", () => {
  it("T36-A1 four candidates with 0.4 0.3 0.2 0.1 become 1.6 1.2 0.8 0.4", () => {
    const out = rescaleScores(new Map([["a", 0.4], ["b", 0.3], ["c", 0.2], ["d", 0.1]]), 4);
    expect(out.get("a")).toBeCloseTo(1.6, 9);
    expect(out.get("b")).toBeCloseTo(1.2, 9);
    expect(out.get("c")).toBeCloseTo(0.8, 9);
    expect(out.get("d")).toBeCloseTo(0.4, 9);
  });

  it("T36-A1 scores that do not sum to 1 are first brought to sum 1", () => {
    const out = rescaleScores(new Map([["a", 8], ["b", 6], ["c", 4], ["d", 2]]), 4);
    expect(out.get("a")).toBeCloseTo(1.6, 9);
    expect(out.get("b")).toBeCloseTo(1.2, 9);
    expect(out.get("c")).toBeCloseTo(0.8, 9);
    expect(out.get("d")).toBeCloseTo(0.4, 9);
  });

  it("T36-A1 the multiplier is the number of candidates sent, not of those scored", () => {
    const out = rescaleScores(new Map([["a", 0.5], ["b", 0.5]]), 4);
    expect(out.get("a")).toBeCloseTo(2, 9);
    expect(out.get("b")).toBeCloseTo(2, 9);
  });
});

describe("pathScore", () => {
  it("T36-A2 a one-step path with 0.5 and 0.5 scores 0.5", () => {
    expect(pathScore([0.5, 0.5])).toBeCloseTo(0.5, 9);
  });

  it("T36-A2 a two-step path with 0.5 four times scores 0.5", () => {
    expect(pathScore([0.5, 0.5, 0.5, 0.5])).toBeCloseTo(0.5, 9);
  });

  it("T36-A2 the one-step and two-step scores are equal", () => {
    expect(pathScore([0.5, 0.5, 0.5, 0.5])).toBeCloseTo(pathScore([0.5, 0.5]), 9);
  });

  it("T36-A3 a path with a zero score is 0", () => {
    expect(pathScore([0, 1.5])).toBe(0);
    expect(pathScore([1.2, 0.8, 0, 1])).toBe(0);
  });
});

describe("runTog scores", () => {
  const base: Script = {
    hop1Bridges: [{ id: "author:A", score: 0.5 }, { id: "author:B", score: 0.5 }],
    hop1Books: { "author:A": ["W1", "W4"], "author:B": ["W2", "W3"] },
    hop1Scores: { W1: 0.4, W2: 0.3, W3: 0.2, W4: 0.1 },
    hop2Bridge: (from) => `author:H${from}`,
    hop2Books: { "author:HW1": ["XW1"], "author:HW2": ["XW2"], "author:HW3": ["XW3"] },
    hop2Score: 1 / 3,
  };

  it("T36-A1 the candidate score after one step is the geometric mean of rescaled bridge and book scores", async () => {
    const out = await run({ ...base, sufficientAtFirst: true }).run();
    const byId = new Map(out.map((c) => [c.id, c]));
    expect(byId.get("W1")!.score).toBeCloseTo(Math.sqrt(1 * 1.6), 9);
    expect(byId.get("W2")!.score).toBeCloseTo(Math.sqrt(1 * 1.2), 9);
    expect(byId.get("W3")!.score).toBeCloseTo(Math.sqrt(1 * 0.8), 9);
    expect(byId.get("W4")!.score).toBeCloseTo(Math.sqrt(1 * 0.4), 9);
  });

  it("T36-A2 a book two steps from the seed is scored with the geometric mean over four scores", async () => {
    const out = await run(base).run();
    const byId = new Map(out.map((c) => [c.id, c]));
    expect(byId.get("XW1")!.score).toBeCloseTo(Math.pow(1 * 1.6 * 1 * 1, 1 / 4), 9);
    expect(byId.get("XW2")!.score).toBeCloseTo(Math.pow(1 * 1.2 * 1 * 1, 1 / 4), 9);
    expect(byId.get("XW1")!.paths[0].weight).toBeCloseTo(byId.get("XW1")!.score, 9);
    expect(byId.get("XW1")!.paths[0].nodes).toEqual([SEED, "author:A", "W1", "author:HW1", "XW1"]);
  });

  it("T36-A2 seedWeight sums the path scores from the seed", async () => {
    const out = await run({ ...base, sufficientAtFirst: true }).run();
    const w1 = out.find((c) => c.id === "W1")!;
    expect(w1.seedWeight[SEED]).toBeCloseTo(w1.paths.reduce((s, p) => s + p.weight, 0), 9);
    expect(w1.seedWeight[SEED]).toBeCloseTo(Math.sqrt(1.6), 9);
  });

  it("T36-A3 a book missing from the answer has no paths above 0 and leaves the pool", async () => {
    const h = run({
      ...base,
      hop1Scores: { W1: 0.6, W2: 0.4 },
      sufficientAtFirst: true,
    });
    const out = await h.run();
    const ids = out.map((c) => c.id).sort();
    expect(ids).toEqual(["W1", "W2"]);
    for (const c of out) {
      expect(c.score).toBeGreaterThan(0);
      expect(Number.isFinite(c.score)).toBe(true);
      for (const p of c.paths) expect(p.weight).toBeGreaterThan(0);
    }
  });

  it("T36-A3 a bridge missing from the answer is not expanded", async () => {
    const h = run({
      ...base,
      hop1Bridges: [{ id: "author:A", score: 1 }],
      sufficientAtFirst: true,
    });
    const out = await h.run();
    expect(h.bookQueryBridges).not.toContain("author:B");
    expect(out.every((c) => c.score > 0 && Number.isFinite(c.score))).toBe(true);
  });
});
