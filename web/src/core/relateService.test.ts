import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { importSnapshot, type Execute, type Rows } from "./relateImport";
import { createRelateService, STORE_LOCKED_MESSAGE, type RelateServiceDeps } from "./relateService";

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

function deps(execute: Execute, locked = true): RelateServiceDeps & { openStore: ReturnType<typeof vi.fn> } {
  return {
    acquireLock: async () => locked,
    openStore: vi.fn(async () => execute),
    loadSnapshot: async () => fixtureSnapshot(),
  };
}

const counts = (execute: Execute) => {
  const out: Record<string, number> = {};
  for (const label of ["Work", "Author", "Subject", "List", "CatalogVersion", "User"]) {
    out[label] = Number(execute(`MATCH (n:${label}) RETURN count(n) AS n`)[0].n);
  }
  for (const type of ["WRITTEN_BY", "HAS_SUBJECT", "IN_LIST"]) {
    out[type] = Number(execute(`MATCH ()-[r:${type}]->() RETURN count(r) AS n`)[0].n);
  }
  return out;
};

describe("relateService", () => {
  it("T12-A1 every request fails with the locked message and the store is never opened", async () => {
    const d = deps(memoryStore(), false);
    const service = createRelateService(d);
    const noop = () => {};
    await expect(service.handle("status", {}, noop)).rejects.toThrow(new Error(STORE_LOCKED_MESSAGE));
    await expect(service.handle("import", { version: "v", url: "u" }, noop)).rejects.toMatchObject({ message: STORE_LOCKED_MESSAGE });
    await expect(service.handle("query", { cypher: "MATCH (n) RETURN n" }, noop)).rejects.toMatchObject({ message: STORE_LOCKED_MESSAGE });
    expect(d.openStore).not.toHaveBeenCalled();
  });

  it("T12-A1 the locked message is the one in the design", () => {
    expect(STORE_LOCKED_MESSAGE).toBe("Sottobanco is already open in another tab. Close it, then reload this page.");
  });

  it("T12-A1 the lock is requested once, before opening the store", async () => {
    const execute = memoryStore();
    const order: string[] = [];
    const acquireLock = vi.fn(async () => { order.push("lock"); return true; });
    const openStore = vi.fn(async () => { order.push("open"); return execute; });
    const service = createRelateService({ acquireLock, openStore, loadSnapshot: async () => fixtureSnapshot() });
    await service.handle("status", {}, () => {});
    await service.handle("status", {}, () => {});
    expect(acquireLock).toHaveBeenCalledTimes(1);
    expect(order[0]).toBe("lock");
  });

  it("T12-A2 an interrupted import is redone from scratch without duplicate nodes and keeps user nodes", async () => {
    const execute = memoryStore();
    execute("CREATE (:User {key: 'me'})");
    let statements = 0;
    const dying: Execute = (cypher, params) => {
      if (++statements > 6) throw new Error("tab closed");
      return execute(cypher, params);
    };
    expect(() => importSnapshot(dying, fixtureSnapshot())).toThrow("tab closed");
    expect(counts(execute).CatalogVersion).toBe(0);
    expect(counts(execute).Work).toBeGreaterThan(0);

    const service = createRelateService(deps(execute));
    await expect(service.handle("status", {}, () => {})).resolves.toEqual({ version: null });
    await expect(service.handle("import", { version: "ol-fixture-v1", url: "u" }, () => {})).resolves.toEqual({ version: "ol-fixture-v1" });

    const reference = memoryStore();
    importSnapshot(reference, fixtureSnapshot());
    expect(counts(execute)).toEqual({ ...counts(reference), User: 1 });
    expect(counts(execute).CatalogVersion).toBe(1);
    const keys = execute("MATCH (w:Work) RETURN w.key AS key").map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
    await expect(service.handle("status", {}, () => {})).resolves.toEqual({ version: "ol-fixture-v1" });
  });

  it("T12-A2 an import over a complete catalogue keeps user nodes and does not duplicate", async () => {
    const execute = memoryStore();
    importSnapshot(execute, fixtureSnapshot());
    execute("CREATE (:Session {key: 's1'})");
    const service = createRelateService(deps(execute));
    await service.handle("import", { version: "ol-fixture-v1", url: "u" }, () => {});
    const reference = memoryStore();
    importSnapshot(reference, fixtureSnapshot());
    expect(counts(execute)).toEqual(counts(reference));
    expect(execute("MATCH (s:Session) RETURN s.key AS key")).toEqual([{ key: "s1" }]);
  });
});
