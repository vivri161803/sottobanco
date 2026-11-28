import { describe, expect, it } from "vitest";
import { buildGraphState } from "./graph-state";

const nodes = [
  { key: "OL1W", type: "book" as const, label: "Book 1", x: 0, y: 0 },
  { key: "OL4W", type: "book" as const, label: "Book 4", x: 1, y: 0 },
  { key: "OL5W", type: "book" as const, label: "Book 5", x: 2, y: 0 },
  { key: "subject:s1", type: "subject" as const, label: "S1", x: 0, y: 1 },
  { key: "subject:s2", type: "subject" as const, label: "S2", x: 1, y: 1 },
];
const edges = [
  { source: "OL1W", target: "subject:s1" },
  { source: "OL4W", target: "subject:s1" },
  { source: "OL1W", target: "subject:s2" },
  { source: "OL5W", target: "subject:s2" },
];
const tog = { frontier: ["OL1W"], chosen: ["subject:s1", "OL4W"], pruned: ["subject:s2", "OL5W"] };
const build = () => buildGraphState({ nodes, edges }, { seeds: ["OL1W"], rec: null, claim: null, tog });
const node = (s: ReturnType<typeof build>, k: string) => s.nodes.find((n) => n.key === k)!;
const edge = (s: ReturnType<typeof build>, a: string, b: string) =>
  s.edges.find((e) => [e.source, e.target].sort().join() === [a, b].sort().join())!;

describe("buildGraphState con ToG", () => {
  it("T38-A2 il grafo passa in modalita tog", () => {
    expect(build().mode).toBe("tog");
  });

  it("T38-A2 la frontiera e evidenziata", () => {
    expect(node(build(), "OL1W").state.tog).toBe("frontier");
  });

  it("T38-A2 i nodi scelti sono marcati come scelti", () => {
    const s = build();
    expect(node(s, "subject:s1").state.tog).toBe("chosen");
    expect(node(s, "OL4W").state.tog).toBe("chosen");
  });

  it("T38-A2 i rami potati sono marcati come potati", () => {
    const s = build();
    expect(node(s, "subject:s2").state.tog).toBe("pruned");
    expect(node(s, "OL5W").state.tog).toBe("pruned");
  });

  it("T38-A2 gli archi verso nodi potati sono sbiaditi e quelli scelti evidenziati", () => {
    const s = build();
    expect(edge(s, "OL1W", "subject:s2").pruned).toBe(true);
    expect(edge(s, "OL5W", "subject:s2").pruned).toBe(true);
    expect(edge(s, "OL4W", "subject:s1").chosen).toBe(true);
    expect(edge(s, "OL4W", "subject:s1").pruned).toBeFalsy();
  });

  it("T38-A2 senza stato ToG il grafo resta com'era", () => {
    const s = buildGraphState({ nodes, edges }, { seeds: ["OL1W"], rec: null, claim: null });
    expect(s.mode).toBe("rest");
    expect(s.nodes.every((n) => n.state.tog === undefined)).toBe(true);
  });
});
