import { describe, expect, it } from "vitest";
import { buildGraphIndex } from "./graphIndex";
import { neighborhood } from "./neighborhood";
import { evidenceSnapshot } from "../test/evidenceFixture";

describe("neighborhood with path bridges", () => {
  const index = buildGraphIndex(evidenceSnapshot());

  it("T23-A2 the bridges of an indirect path enter the graph with their edges", () => {
    const { nodes, edges } = neighborhood(index, {
      seeds: ["SEEDW"],
      extra: ["MIDW", "BOOKW"],
      limit: 300,
      bridges: ["subject:S2", "list:L2"],
    });
    const keys = new Set(nodes.map((n) => n.key));
    expect(keys.has("list:L2")).toBe(true);
    const pair = (a: string, b: string) => edges.some((e) => (e.source === a && e.target === b) || (e.source === b && e.target === a));
    expect(pair("SEEDW", "subject:S2")).toBe(true);
    expect(pair("MIDW", "subject:S2")).toBe(true);
    expect(pair("MIDW", "list:L2")).toBe(true);
    expect(pair("BOOKW", "list:L2")).toBe(true);
  });
});
