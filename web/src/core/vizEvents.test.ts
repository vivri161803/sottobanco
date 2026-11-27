import { describe, expect, it } from "vitest";
import { buildGraphIndex } from "./graphIndex";
import { buildSessionInput } from "./session";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { runPixie } from "../algo/pixie";
import { edgeKey, finalReplayState, replayDuration, replayFrame, type VizVisit } from "./vizEvents";

const params = {
  N: 100000, alpha: 0.5, n_p: 1e9, n_v: 4, beta_lang: 0.25, beta_genre: 0.25,
  tau: 0.15, k: 10, lambda: 0.7, rng_seed: 42,
};
const graphIndex = buildGraphIndex(fixtureSnapshot());
const input = () =>
  buildSessionInput({
    mode: "seeds", seeds: ["OL1W", "OL4W", "OL7W"], languages: ["eng"], language_mode: "soft",
    genres: [], exclude: [], graph_version: graphIndex.version,
  });

function collect() {
  const batches: VizVisit[] = [];
  const out = runPixie(input(), { graphIndex, emit: (e) => { if (e.kind === "visit") batches.push({ keys: e.keys, edges: e.edges }); } }, params);
  return { batches, out };
}

const sample: VizVisit[] = [
  { keys: ["OL1W", "OL2W"], edges: [["OL1W", "author:OL1A"], ["author:OL1A", "OL2W"]] },
  { keys: ["OL2W", "OL3W"], edges: [["OL2W", "author:OL1A"], ["author:OL1A", "OL3W"]] },
  { keys: ["OL2W"], edges: [["OL2W", "subject:s2"]] },
  { keys: ["OL4W"], edges: [["OL4W", "subject:s1"]] },
];

describe("vizEvents", () => {
  it("T24-A1 emits at most 2000 visits for a 100000-step run", () => {
    const { batches, out } = collect();
    expect(out.trace.steps_total).toBe(100000);
    const total = batches.reduce((n, b) => n + b.keys.length, 0);
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(2000);
  });

  it("T24-A1 emits batches of at most 200 visits", () => {
    const { batches } = collect();
    expect(batches.length).toBeGreaterThan(0);
    for (const b of batches) {
      expect(b.keys.length).toBeGreaterThan(0);
      expect(b.keys.length).toBeLessThanOrEqual(200);
    }
  });

  it("T24-A1 emitted visit keys are nodes of the graph", () => {
    const { batches } = collect();
    for (const b of batches) for (const k of b.keys) expect(graphIndex.indexOf(k)).toBeGreaterThanOrEqual(0);
  });

  it("T24-A1 emitting does not change the run result", () => {
    const { out } = collect();
    const plain = runPixie(input(), { graphIndex }, params);
    expect(out.candidates).toEqual(plain.candidates);
  });

  it("T24-A2 replay lasts between 3 and 5 seconds", () => {
    const d = replayDuration(false);
    expect(d).toBeGreaterThanOrEqual(3000);
    expect(d).toBeLessThanOrEqual(5000);
  });

  it("T24-A2 replay frame at time zero has no heat", () => {
    const f = replayFrame(sample, 0, 4000);
    expect(Object.values(f.nodeHeat).filter((h) => h > 0)).toHaveLength(0);
    expect(Object.values(f.edgeHeat).filter((h) => h > 0)).toHaveLength(0);
  });

  it("T24-A2 replay frame grows monotonically with time", () => {
    let prev = 0;
    for (const t of [0, 1000, 2000, 3000, 4000]) {
      const f = replayFrame(sample, t, 4000);
      const n = Object.values(f.nodeHeat).filter((h) => h > 0).length;
      expect(n).toBeGreaterThanOrEqual(prev);
      prev = n;
    }
    expect(prev).toBe(4);
  });

  it("T24-A2 midway frame shows only part of the visits", () => {
    const f = replayFrame(sample, 2000, 4000);
    expect(f.nodeHeat["OL1W"]).toBeGreaterThan(0);
    expect(f.nodeHeat["OL4W"] ?? 0).toBe(0);
  });

  it("T24-A2 heat is normalised between 0 and 1 and the most visited node is hottest", () => {
    const f = replayFrame(sample, 4000, 4000);
    for (const h of [...Object.values(f.nodeHeat), ...Object.values(f.edgeHeat)]) {
      expect(h).toBeGreaterThanOrEqual(0);
      expect(h).toBeLessThanOrEqual(1);
    }
    expect(f.nodeHeat["OL2W"]).toBe(1);
    expect(f.nodeHeat["OL2W"]).toBeGreaterThan(f.nodeHeat["OL1W"]);
    expect(f.edgeHeat[edgeKey("OL2W", "author:OL1A")]).toBeGreaterThan(0);
  });

  it("T24-A2 final state adds the most visited books", () => {
    const frame = replayFrame(sample, 4000, 4000);
    const fin = finalReplayState(sample, ["OL5W", "OL2W"]);
    expect(fin.nodeHeat["OL5W"]).toBeGreaterThan(0.5);
    expect(fin.nodeHeat["OL2W"]).toBeGreaterThan(0.5);
    expect(frame.nodeHeat["OL5W"] ?? 0).toBe(0);
  });

  it("T24-A3 replay duration is zero with reduced motion", () => {
    expect(replayDuration(true)).toBe(0);
  });

  it("T24-A3 with zero duration the frame is already the final one", () => {
    const f = replayFrame(sample, 0, 0);
    expect(Object.keys(f.nodeHeat).sort()).toEqual(["OL1W", "OL2W", "OL3W", "OL4W"]);
    expect(f).toEqual(replayFrame(sample, 4000, 4000));
  });
});
