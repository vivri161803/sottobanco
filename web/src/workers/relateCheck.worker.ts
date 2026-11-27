import init, { RelateDb } from "@relate/relate-wasm";
import wasmUrl from "@relate/relate-wasm/relate_bg.wasm?url";

import type { CheckCase } from "../check/checkCase";
import { runRelateCases } from "../check/relateCases";

type Envelope = { rows?: Record<string, unknown>[]; error?: string };

function run(db: RelateDb, statement: string, params?: Record<string, unknown>): Envelope {
  return JSON.parse(db.execute(statement, params ? JSON.stringify(params) : null)) as Envelope;
}

async function opfsSmokeCase(): Promise<CheckCase> {
  const name = "open OPFS store and run a simple query";
  let db: RelateDb | undefined;
  try {
    await init({ module_or_path: wasmUrl });
    db = await RelateDb.open("opfs://relate-check");
    db.reset();
    const created = run(db, "CREATE (:Probe {key: $key})", { key: "probe-1" });
    if (created.error) return { name, pass: false, detail: created.error };
    const read = run(db, "MATCH (p:Probe) RETURN p.key AS key");
    if (read.error) return { name, pass: false, detail: read.error };
    const keys = (read.rows ?? []).map((row) => row.key);
    const pass = keys.length === 1 && keys[0] === "probe-1";
    return { name, pass, detail: JSON.stringify(keys) };
  } catch (error) {
    return { name, pass: false, detail: String(error) };
  } finally {
    try {
      db?.free();
    } catch {
      return { name, pass: false, detail: "store handle could not be released" };
    }
  }
}

async function d10Cases(): Promise<CheckCase[]> {
  const db = await RelateDb.open("opfs://relate-check-d10");
  try {
    db.reset();
    return runRelateCases((cypher, params) => {
      const envelope = run(db, cypher, params);
      if (envelope.error) throw new Error(envelope.error);
      return envelope.rows ?? [];
    });
  } finally {
    db.free();
  }
}

function isolationCase(smoke: CheckCase): CheckCase {
  return {
    name: "OPFS store without cross-origin isolation",
    pass: smoke.pass,
    detail: `crossOriginIsolated=${String(self.crossOriginIsolated)}; OPFS store ${smoke.pass ? "opened" : "failed"}`,
  };
}

async function allCases(): Promise<CheckCase[]> {
  const smoke = await opfsSmokeCase();
  return [smoke, isolationCase(smoke), ...(await d10Cases())];
}

allCases()
  .catch((error: unknown): CheckCase[] => [{ name: "relate check worker", pass: false, detail: String(error) }])
  .then((results) => self.postMessage(results));
