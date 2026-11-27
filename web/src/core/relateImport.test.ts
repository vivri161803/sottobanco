import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { importSnapshot, readCatalogVersion, searchText, type Execute, type Rows } from "./relateImport";
import { fullTextQuery } from "./relateSchema";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));

function memoryStore(): { execute: Execute; statements: string[] } {
  const db = new RelateDb();
  const statements: string[] = [];
  const execute: Execute = (cypher, params) => {
    statements.push(cypher);
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as { rows?: Rows; error?: string };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
  return { execute, statements };
}

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

describe("relateImport", () => {
  it("T1-A2 an empty store has no catalogue version", () => {
    expect(readCatalogVersion(memoryStore().execute)).toBeNull();
  });

  it("T1-A2 import reports real progress and writes CatalogVersion last", () => {
    const snapshot = fixtureSnapshot();
    const { execute, statements } = memoryStore();
    const progress: [string, number, number][] = [];
    importSnapshot(execute, snapshot, (phase, done, total) => progress.push([phase, done, total]));
    const imports = progress.filter(([phase]) => phase === "import");
    const total = 12 + 4 + 6 + 2 + Object.values(snapshot.edges).reduce((n, e) => n + e.length, 0);
    expect(imports.at(-1)).toEqual(["import", total, total]);
    expect(progress.at(-1)).toEqual(["index", 1, 1]);
    expect(statements.at(-1)).toMatch(/CatalogVersion/);
    expect(readCatalogVersion(execute)).toBe(snapshot.version);
  });

  it("T1-A2 imported books keep title, authors, languages and edges", () => {
    const { execute } = memoryStore();
    importSnapshot(execute, fixtureSnapshot());
    const rows = execute("MATCH (w:Work {key: 'OL1W'})-[r]->(b) RETURN w.title AS title, w.authors AS authors, w.languages AS languages, b.key AS b ORDER BY b");
    expect(rows.map((r) => r.b)).toEqual(["author:OL1A", "list:OL1L", "subject:s1"]);
    expect(rows[0]).toMatchObject({ title: "Book 1", authors: ["Ada Writer"], languages: ["eng"] });
  });

  it("T1-A3 full-text search finds books by a title word and by an author word", () => {
    const { execute } = memoryStore();
    importSnapshot(execute, fixtureSnapshot());
    expect(searchText(execute, "book 7", 10).map((h) => h.key)).toContain("OL7W");
    expect(searchText(execute, "Ada", 10).map((h) => h.key).sort()).toEqual(["OL1W", "OL2W", "OL3W"]);
    expect(searchText(execute, "writ", 10).map((h) => h.key).sort()).toEqual(["OL1W", "OL2W", "OL3W"]);
  });

  it("T1-A3 empty or punctuation-only searches return nothing without errors", () => {
    const { execute } = memoryStore();
    importSnapshot(execute, fixtureSnapshot());
    expect(searchText(execute, "", 10)).toEqual([]);
    expect(searchText(execute, "\"' ()*", 10)).toEqual([]);
  });

  it("T1-A3 fullTextQuery turns words into prefix terms joined by AND", () => {
    expect(fullTextQuery("Café  Nights!")).toBe("cafe* AND nights*");
    expect(fullTextQuery("  ")).toBeNull();
  });
});
