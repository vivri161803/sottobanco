import { describe, expect, it } from "vitest";
import { buildGraphState } from "./graph-state";
import { explanationHTML } from "./explain";
import type { Recommendation } from "../types";

const nodes = [
  { key: "OL1W", type: "book" as const, label: "Book 1", x: 0, y: 0 },
  { key: "OL2W", type: "book" as const, label: "Book 2", x: 1, y: 0 },
  { key: "OL3W", type: "book" as const, label: "Book 3", x: 2, y: 0 },
  { key: "OL4W", type: "book" as const, label: "Book 4", x: 3, y: 1 },
  { key: "subject:s1", type: "subject" as const, label: "Subject 1", x: 0, y: 1 },
  { key: "subject:s2", type: "subject" as const, label: "Subject 2", x: 1, y: 1 },
  { key: "author:OL1A", type: "author" as const, label: "Ada Writer", x: 2, y: 1 },
  { key: "list:OL1L", type: "list" as const, label: "List OL1L", x: 3, y: 2 },
];
const edges = [
  { source: "OL1W", target: "subject:s1" },
  { source: "OL4W", target: "subject:s1" },
  { source: "OL2W", target: "subject:s2" },
  { source: "OL4W", target: "subject:s2" },
  { source: "OL1W", target: "author:OL1A" },
  { source: "OL1W", target: "list:OL1L" },
];
const seeds = ["OL1W", "OL2W", "OL3W"];

const rec: Recommendation = {
  rank: 1,
  book: { id: "OL4W", title: "Book 4", authors: ["Bruno Pen"], languages: ["eng"], genre: "other", blurb: "" },
  score: 0.9,
  raw_score: 0.9,
  seeds: [{ id: "OL1W", share: 0.5 }, { id: "OL2W", share: 0.5 }],
  via: [],
  paths: [
    { id: "p1", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL4W"], weight: 1 },
    { id: "p2", seed: "OL2W", nodes: ["OL2W", "subject:s2", "OL4W"], weight: 1 },
  ],
  claims: [
    { id: "c1", kind: "shared_subject", seed: "OL1W", via: "subject:s1", path: "p1", hint: "" },
    { id: "c2", kind: "shared_subject", seed: "OL2W", via: "subject:s2", path: "p2", hint: "" },
  ],
  explanation: { source: "template", text: "Because of one [c1] and two [c2].", cited: ["c1", "c2"] },
};

const pair = (a: string, b: string) => [a, b].sort().join("|");
const litEdges = (s: ReturnType<typeof buildGraphState>) => new Set(s.edges.filter((e) => e.onPath).map((e) => pair(e.source, e.target)));
const node = (s: ReturnType<typeof buildGraphState>, key: string) => s.nodes.find((n) => n.key === key)!;

describe("buildGraphState", () => {
  it("T23-A1 senza raccomandazione il grafo e a riposo e i seed sono marcati", () => {
    const s = buildGraphState({ nodes, edges }, { seeds, rec: null, claim: null });
    expect(s.mode).toBe("rest");
    expect(s.nodes).toHaveLength(nodes.length);
    expect(s.edges).toHaveLength(edges.length);
    expect(node(s, "OL1W").state.isSeed).toBe(true);
    expect(node(s, "OL3W").state.isSeed).toBe(true);
    expect(node(s, "OL4W").state.isSeed).toBeFalsy();
    expect(node(s, "subject:s1").state.kind).toBe("subject");
    expect(node(s, "OL2W")).toMatchObject({ x: 1, y: 0, label: "Book 2", type: "book" });
    expect(litEdges(s).size).toBe(0);
  });

  it("T23-A1 gli archi portano il tipo di relazione", () => {
    const s = buildGraphState({ nodes, edges }, { seeds, rec: null, claim: null });
    const kind = (a: string, b: string) => s.edges.find((e) => pair(e.source, e.target) === pair(a, b))!.kind;
    expect(kind("OL1W", "author:OL1A")).toBe("written_by");
    expect(kind("OL1W", "subject:s1")).toBe("has_subject");
    expect(kind("OL1W", "list:OL1L")).toBe("in_list");
  });

  it("T23-A2 selezionando una raccomandazione si accendono gli archi dei suoi cammini", () => {
    const s = buildGraphState({ nodes, edges }, { seeds, rec, claim: null });
    expect(s.mode).toBe("path");
    expect(litEdges(s)).toEqual(new Set([
      pair("OL1W", "subject:s1"), pair("subject:s1", "OL4W"),
      pair("OL2W", "subject:s2"), pair("subject:s2", "OL4W"),
    ]));
    for (const k of ["OL1W", "OL2W", "OL4W", "subject:s1", "subject:s2"]) expect(node(s, k).state.onPath).toBe(true);
    for (const k of ["OL3W", "author:OL1A", "list:OL1L"]) expect(node(s, k).state.onPath).toBeFalsy();
  });

  it("T23-A2 il gruppo di un'affermazione citata si evidenzia", () => {
    const s = buildGraphState({ nodes, edges }, { seeds, rec, claim: "c1" });
    expect(node(s, "subject:s1").state.isBridge).toBe(true);
    expect(node(s, "subject:s2").state.isBridge).toBeFalsy();
    expect(litEdges(s).size).toBe(4);
  });

  it("T23-A2 senza affermazione scelta nessun gruppo e evidenziato", () => {
    const s = buildGraphState({ nodes, edges }, { seeds, rec, claim: null });
    expect(node(s, "subject:s1").state.isBridge).toBeFalsy();
    expect(node(s, "subject:s2").state.isBridge).toBeFalsy();
  });

  it("T23-A2 la frase che cita l'affermazione si evidenzia insieme al gruppo", () => {
    const html = explanationHTML(rec.explanation.text, "c1");
    expect(html).toMatch(/data-claim="c1" aria-expanded="true"/);
    expect(html).toMatch(/data-claim="c2" aria-expanded="false"/);
  });
});
