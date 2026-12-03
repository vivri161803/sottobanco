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
const isBridge = (id: string) => /^(author|subject|list):/.test(id);
const SEEDS = ["OL1W", "OL4W", "OL7W"];
const MEMORY = "likes: Alpha, Beta; dislikes: Gamma; subjects: Subject 1";

async function play(memory?: string) {
  const input = buildSessionInput({
    mode: "seeds", seeds: SEEDS, languages: ["eng"], language_mode: "soft",
    genres: [], exclude: [], graph_version: graphIndex.version,
  });
  const calls: { messages: LlmMessage[]; kind: "bridges" | "books" }[] = [];
  let frontier: string[] = [];
  const query = async (_cypher: string, p: Record<string, unknown> = {}) => {
    if ("frontier" in p) {
      frontier = p.frontier as string[];
      return frontier.flatMap((k) =>
        (worksB.get(k) ?? []).map((e) => {
          const [rel, id] = e.split("|");
          const meta = labelOf.get(id)!;
          return { from: k, rel, id, label: meta.label, degree: meta.degree };
        }),
      );
    }
    const seen = new Set(p.seen as string[]);
    return [...worksB.entries()]
      .filter(([k, bs]) => !seen.has(k) && bs.some((e) => e.split("|")[1] === p.bridge))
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
      if (candidates.some(isBridge)) {
        calls.push({ messages, kind: "bridges" });
        const ids = candidates.filter(isBridge).slice(0, 3);
        return { bridges: ids.map((id) => ({ from: frontier[0], id, score: 1 / ids.length, why: "fits" })) };
      }
      calls.push({ messages, kind: "books" });
      return { books: candidates.slice(0, 4).map((id) => ({ id, score: 0.25, why: "fits" })), sufficient: false };
    },
  };
  await runTog(input, { graphIndex, query, llm, ...(memory === undefined ? {} : { memory }) });
  return calls;
}

const text = (c: { messages: LlmMessage[] }) => c.messages.map((m) => m.content).join("\n");

describe("runTog con memoria", () => {
  it("T47-A1 il prompt di ogni potatura dei ponti contiene la memoria passata nel contesto", async () => {
    const calls = (await play(MEMORY)).filter((c) => c.kind === "bridges");
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) expect(text(c)).toContain(MEMORY);
  });

  it("T47-A1 la memoria non aggiunge ne toglie chiamate LLM", async () => {
    const withMemory = await play(MEMORY);
    const without = await play();
    expect(withMemory.length).toBeGreaterThan(0);
    expect(withMemory.map((c) => c.kind)).toEqual(without.map((c) => c.kind));
  });

  it("T47-A2 senza memoria nel contesto nessun prompt contiene il riassunto", async () => {
    const calls = await play();
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) expect(text(c)).not.toMatch(/Reader memory/);
  });
});
