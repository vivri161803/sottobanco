import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import type { CheckCase } from "./checkCase";
import { runRelateCases, type Execute } from "./relateCases";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));

const NAMES = [
  "UNWIND with list parameter",
  "type(r)",
  "relationship types with |",
  "IN on a parameter",
  "FOREACH",
  "MERGE on a relationship",
  "DETACH DELETE",
  "SET n = map",
  "key index",
  "full-text index",
  "vector index",
  "int8 vector",
  "partial writes after a failed statement",
];

const MUST_PASS = [
  "UNWIND with list parameter",
  "type(r)",
  "relationship types with |",
  "IN on a parameter",
  "MERGE on a relationship",
  "DETACH DELETE",
  "SET n = map",
  "key index",
  "full-text index",
];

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
  cases = runRelateCases(memoryExecute());
});

const byName = (name: string): CheckCase => {
  const found = cases.find((c) => c.name === name);
  if (!found) throw new Error(`missing case ${name}`);
  return found;
};

describe("runRelateCases", () => {
  it("T2-A1 returns exactly one case for each of the 13 D10 constructs", () => {
    expect(cases.map((c) => c.name).sort()).toEqual([...NAMES].sort());
  });

  it("T2-A1 every case has a boolean pass and a non-empty detail", () => {
    for (const c of cases) {
      expect(typeof c.pass).toBe("boolean");
      expect(typeof c.detail).toBe("string");
      expect(c.detail.trim().length).toBeGreaterThan(0);
    }
  });

  it.each(MUST_PASS)("T2-A1 base construct passes: %s", (name) => {
    expect(byName(name).pass, byName(name).detail).toBe(true);
  });

  it.each(["FOREACH", "vector index", "int8 vector"])("T2-A1 uncertain construct reports an outcome: %s", (name) => {
    const c = byName(name);
    expect(typeof c.pass).toBe("boolean");
    expect(c.detail.trim().length).toBeGreaterThan(0);
  });

  it("T2-A2 partial writes case declares yes or no in detail", () => {
    expect(byName("partial writes after a failed statement").detail).toMatch(/partial writes: (yes|no)/);
  });

  it("T2-A2 runRelateCases does not throw when every statement fails", () => {
    const failing: Execute = () => {
      throw new Error("boom");
    };
    let result: CheckCase[] = [];
    expect(() => {
      result = runRelateCases(failing);
    }).not.toThrow();
    expect(result.map((c) => c.name).sort()).toEqual([...NAMES].sort());
    for (const c of result) {
      expect(typeof c.pass).toBe("boolean");
      expect(c.detail.trim().length).toBeGreaterThan(0);
    }
  });
});
