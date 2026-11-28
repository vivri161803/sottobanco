import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { importSnapshot, searchVector, type Execute, type Rows } from "./relateImport";
import { decodeEmbedding } from "./relateSchema";
import { createRelateService } from "./relateService";
import { nearestWorks, pickTasteSeeds } from "./taste";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));

function memoryStore(): Execute {
  const db = new RelateDb();
  return (cypher, params) => {
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as { rows?: Rows; error?: string };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
}

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

const snapshot = fixtureSnapshot();
const vectors = new Map(snapshot.works.map((w) => [w.key, decodeEmbedding(w.emb)]));
const query = vectors.get("OL3W")!;
const serviceFor = (execute: Execute) =>
  createRelateService({ acquireLock: async () => true, openStore: async () => execute, loadSnapshot: async () => snapshot });

describe("vector index", () => {
  it("T22-A3 the vector search returns book keys ordered by closeness", () => {
    const execute = memoryStore();
    importSnapshot(execute, snapshot);
    const hits = searchVector(execute, query, 5);
    expect(hits).toHaveLength(5);
    expect(hits[0].key).toBe("OL3W");
    for (const h of hits) expect(vectors.has(h.key)).toBe(true);
    for (let i = 1; i < hits.length; i++) expect(hits[i - 1].score).toBeGreaterThanOrEqual(hits[i].score);
  });

  it("T22-A3 the service answers searchVector like the function", async () => {
    const execute = memoryStore();
    importSnapshot(execute, snapshot);
    const viaService = await serviceFor(execute).handle("searchVector", { vector: query, k: 5 }, () => {});
    expect(viaService).toEqual(searchVector(execute, query, 5));
  });

  it("T22-A3 the index and the exhaustive cosine give the same seeds", () => {
    const execute = memoryStore();
    importSnapshot(execute, snapshot);
    const fromIndex = searchVector(execute, query, 12).map((h) => h.key);
    const fromBrowser = nearestWorks(query, vectors, 12).map((h) => h.key);
    expect([...fromIndex].sort()).toEqual([...fromBrowser].sort());
    const vectorOf = (k: string) => vectors.get(k);
    expect(pickTasteSeeds(query, fromIndex, vectorOf, 3)).toEqual(pickTasteSeeds(query, fromBrowser, vectorOf, 3));
  });

  it("T22-A3 a store imported without the vector index rejects searchVector", async () => {
    const execute = memoryStore();
    execute("CREATE (:Work {key: 'OLXW', title: 'Old', embedding: [1, 2, 3]})");
    await expect(serviceFor(execute).handle("searchVector", { vector: [1, 2, 3], k: 5 }, () => {})).rejects.toThrow();
  });
});
