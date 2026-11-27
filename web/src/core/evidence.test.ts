import { describe, expect, it } from "vitest";
import { bigFixture, evidenceSnapshot } from "../test/evidenceFixture";
import { buildGraphIndex } from "./graphIndex";
import { findEvidence } from "./evidence";

const graph = buildGraphIndex(evidenceSnapshot());
const usage = {
  SEEDW: { "author:AX": 10, "subject:S1": 5, "list:L1": 3, "subject:S2": 0, "list:L2": 0 },
};
const base = { book: "BOOKW", seeds: ["SEEDW"], usage };

describe("evidence", () => {
  it("T19-A1 has one claim per kind with paths of 2 and 4 edges", () => {
    const r = findEvidence(graph, base, { maxPerBook: 10 });
    expect(new Set(r.claims.map((c) => c.kind))).toEqual(
      new Set(["same_author", "shared_subject", "same_list", "indirect"]),
    );
    expect(r.claims.length).toBe(4);
    expect(new Set(r.paths.map((p) => p.nodes.length - 1))).toEqual(new Set([2, 4]));
    for (const c of r.claims) expect(r.paths.map((p) => p.id)).toContain(c.path);
  });

  it("T19-A1 keeps at most the 2 heaviest paths per book", () => {
    const r = findEvidence(graph, base);
    expect(r.paths.length).toBe(2);
    expect(r.paths.map((p) => p.weight)).toEqual([10, 5]);
    expect(r.paths[0].nodes).toEqual(["SEEDW", "author:AX", "BOOKW"]);
    expect(r.paths[1].nodes).toEqual(["SEEDW", "subject:S1", "BOOKW"]);
    expect(r.claims.map((c) => c.kind)).toEqual(["same_author", "shared_subject"]);
    for (const p of r.paths) expect(p.seed).toBe("SEEDW");
  });

  it("T19-A2 seed without paths within 4 edges stays a contributor with no claims", () => {
    const r = findEvidence(graph, { book: "ISOW", seeds: ["SEEDW"], usage });
    expect(r.contributors).toEqual(["SEEDW"]);
    expect(r.paths).toEqual([]);
    expect(r.claims).toEqual([]);
  });

  it("T19-A3 examines at most 200 intermediate nodes with two subjects of 300 books", () => {
    const big = buildGraphIndex(bigFixture(300));
    const r = findEvidence(big, { book: "TARGETW", seeds: ["SEEDW"], usage: { SEEDW: {} } });
    expect(r.examined).toBeGreaterThan(0);
    expect(r.examined).toBeLessThanOrEqual(200);
    expect(r.paths.length).toBeGreaterThan(0);
    expect(r.paths.length).toBeLessThanOrEqual(2);
    for (const p of r.paths) expect(p.nodes.length - 1).toBe(4);
  });
});
