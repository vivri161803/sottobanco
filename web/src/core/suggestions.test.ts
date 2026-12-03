import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { importSnapshot } from "./relateImport";
import { canContinue, SUGGESTED_BOOKS, topConnectedWorks, visibleSuggestions } from "./suggestions";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));
initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });

type Query = (cypher: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>[]>;

function memoryQuery(): Query {
  const db = new RelateDb();
  const run = (cypher: string, params?: Record<string, unknown>) => {
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as {
      rows?: Record<string, unknown>[];
      error?: string;
    };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
  importSnapshot((cypher, params) => run(cypher, params), fixtureSnapshot());
  return async (cypher, params) => run(cypher, params);
}

function expectedRanking(): string[] {
  const snap = fixtureSnapshot();
  const count = new Map<string, number>();
  for (const w of snap.works) count.set(w.key, 0);
  for (const kind of ["WRITTEN_BY", "HAS_SUBJECT", "IN_LIST"] as const) {
    for (const [work] of snap.edges[kind]) count.set(work, (count.get(work) ?? 0) + 1);
  }
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k]) => k);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("suggestions", () => {
  it("T56-A1 i suggerimenti sono 10", () => {
    expect(SUGGESTED_BOOKS).toBe(10);
  });

  it("T56-A1 topConnectedWorks restituisce i 10 libri piu collegati in ordine", async () => {
    const result = await topConnectedWorks(memoryQuery());
    expect(result).toEqual(expectedRanking().slice(0, 10));
    expect(result).toHaveLength(10);
  });

  it("T56-A1 a parita di collegamenti vince la chiave crescente", async () => {
    const result = await topConnectedWorks(memoryQuery());
    const snap = fixtureSnapshot();
    const deg = new Map<string, number>();
    for (const kind of ["WRITTEN_BY", "HAS_SUBJECT", "IN_LIST"] as const) {
      for (const [work] of snap.edges[kind]) deg.set(work, (deg.get(work) ?? 0) + 1);
    }
    for (let i = 1; i < result.length; i++) {
      const a = deg.get(result[i - 1])!;
      const b = deg.get(result[i])!;
      expect(a).toBeGreaterThanOrEqual(b);
      if (a === b) expect(result[i - 1] < result[i]).toBe(true);
    }
  });

  it("T56-A1 limit minore restituisce meno libri", async () => {
    const result = await topConnectedWorks(memoryQuery(), 3);
    expect(result).toEqual(expectedRanking().slice(0, 3));
  });

  it("T56-A1 nessun libro inventato", async () => {
    const keys = new Set(fixtureSnapshot().works.map((w) => w.key));
    const result = await topConnectedWorks(memoryQuery());
    for (const k of result) expect(keys.has(k)).toBe(true);
    expect(new Set(result).size).toBe(result.length);
  });

  it("T56-A2 visibleSuggestions toglie i scelti mantenendo l'ordine", () => {
    expect(visibleSuggestions(["a", "b", "c", "d", "e"], ["c", "a"])).toEqual(["b", "d", "e"]);
    expect(visibleSuggestions(["a", "b"], [])).toEqual(["a", "b"]);
  });

  it("T56-A2 con tre clic Next si abilita e i tre spariscono dai suggerimenti", async () => {
    const suggested = await topConnectedWorks(memoryQuery());
    const picked: string[] = [];
    for (let i = 0; i < 3; i++) {
      picked.push(visibleSuggestions(suggested, picked)[0]);
      expect(canContinue(picked)).toBe(i === 2);
    }
    expect(picked).toEqual(suggested.slice(0, 3));
    const left = visibleSuggestions(suggested, picked);
    for (const p of picked) expect(left).not.toContain(p);
    expect(left).toEqual(suggested.slice(3));
  });

  it("T56-A2 con due scelti canContinue e false", () => {
    expect(canContinue([])).toBe(false);
    expect(canContinue(["a", "b"])).toBe(false);
    expect(canContinue(["a", "b", "c"])).toBe(true);
  });

  it("T56-A4 offline topConnectedWorks non chiama la rete", async () => {
    const fetchMock = vi.fn(() => {
      throw new Error("network down");
    });
    vi.stubGlobal("fetch", fetchMock);
    const result = await topConnectedWorks(memoryQuery());
    expect(result).toEqual(expectedRanking().slice(0, 10));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
