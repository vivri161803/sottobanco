import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { memStorage } from "../test/memStorage";
import type { CheckCase } from "./checkCase";
import type { Execute } from "./relateCases";
import { reimportCases } from "./reimportCases";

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

beforeAll(async () => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
  cases = await reimportCases(memoryExecute(), memStorage());
});

const named = (re: RegExp) => cases.filter((c) => re.test(c.name));

describe("relate-check reimport", () => {
  it("T44-A2 c'è un caso sul reimport senza uno dei gruppi citati e passa", () => {
    const found = named(/without|missing|dropped|removed/i);
    expect(found.length).toBeGreaterThan(0);
    for (const c of found) expect(c.pass, c.detail).toBe(true);
  });

  it("T44-A3 c'è un caso sull'aggiornamento interrotto dopo la cancellazione e passa", () => {
    const found = named(/interrupted.*(delet|clear)|(delet|clear).*interrupted/i);
    expect(found.length).toBeGreaterThan(0);
    for (const c of found) expect(c.pass, c.detail).toBe(true);
  });

  it("T44-A3 c'è un caso sull'aggiornamento interrotto due volte che non rigenera il backup e passa", () => {
    const found = named(/twice|two times|again/i);
    expect(found.length).toBeGreaterThan(0);
    for (const c of found) expect(c.pass, c.detail).toBe(true);
  });

  it("T44-A4 c'è un caso sull'aggiornamento interrotto mentre ricollega l'utente e passa", () => {
    const found = named(/relink|re-link|reconnect|step 4|duplicate/i);
    expect(found.length).toBeGreaterThan(0);
    for (const c of found) expect(c.pass, c.detail).toBe(true);
  });

  it("T44-A3 ogni caso ha un dettaglio e tutti passano", () => {
    expect(cases.length).toBeGreaterThanOrEqual(4);
    for (const c of cases) {
      expect(c.detail.trim().length).toBeGreaterThan(0);
      expect(c.pass, c.detail).toBe(true);
    }
  });
});
