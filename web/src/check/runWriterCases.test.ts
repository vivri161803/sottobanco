import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import type { CheckCase } from "./checkCase";
import type { Execute } from "./relateCases";
import { runWriterCases } from "./runWriterCases";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));

function memoryExecute(): Execute {
  const db = new RelateDb();
  return (cypher, params) => {
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as {
      rows?: Record<string, unknown>[];
      error?: string;
    };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
}

let cases: CheckCase[];

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
  cases = runWriterCases(memoryExecute());
});

describe("relate-check runWriter", () => {
  it("T40-A2 esiste un caso runWriter con pass e dettaglio", () => {
    const found = cases.filter((c) => /runWriter/i.test(c.name));
    expect(found.length).toBeGreaterThan(0);
    for (const c of found) expect(c.detail.trim().length).toBeGreaterThan(0);
  });

  it("T40-A2 gli archi EVIDENCE del caso runWriter corrispondono ai nodi dei cammini", () => {
    const found = cases.filter((c) => /runWriter/i.test(c.name));
    expect(found.length).toBeGreaterThan(0);
    for (const c of found) expect(c.pass, c.detail).toBe(true);
  });
});
