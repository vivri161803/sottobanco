import init, { RelateDb } from "@relate/relate-wasm";
import wasmUrl from "@relate/relate-wasm/relate_bg.wasm?url";

import type { CheckCase } from "../check/checkCase";
import { runRelateCases } from "../check/relateCases";
import { runWriterCases } from "../check/runWriterCases";
import { reimportCases } from "../check/reimportCases";
import { buildGraphIndex, graphIndexFileName, loadGraphIndex, type GraphIndex } from "../core/graphIndex";
import { opfsBackupStorage, opfsStorage } from "../core/opfsStorage";
import type { Snapshot } from "../core/snapshot";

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

async function runWriterStoreCases(): Promise<CheckCase[]> {
  const db = await RelateDb.open("opfs://relate-check-runwriter");
  try {
    db.reset();
    return runWriterCases((cypher, params) => {
      const envelope = run(db, cypher, params);
      if (envelope.error) throw new Error(envelope.error);
      return envelope.rows ?? [];
    });
  } finally {
    db.free();
  }
}

async function reimportStoreCases(): Promise<CheckCase[]> {
  const db = await RelateDb.open("opfs://relate-check-reimport");
  try {
    db.reset();
    return await reimportCases((cypher, params) => {
      const envelope = run(db, cypher, params);
      if (envelope.error) throw new Error(envelope.error);
      return envelope.rows ?? [];
    }, opfsBackupStorage("relate-check-"));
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

async function secondOpenCase(): Promise<CheckCase> {
  const name = "second open of the same store is locked";
  const first = await RelateDb.open("opfs://relate-check-lock");
  try {
    const second = await RelateDb.open("opfs://relate-check-lock");
    second.free();
    return { name, pass: false, detail: "second open succeeded: no lock" };
  } catch (error) {
    const message = String(error);
    return { name, pass: /locked/.test(message), detail: `second open refused: ${message}` };
  } finally {
    first.free();
  }
}

function beginCase(): CheckCase {
  const name = "BEGIN is refused (commit per statement)";
  const db = new RelateDb();
  try {
    const envelope = run(db, "BEGIN");
    return { name, pass: Boolean(envelope.error), detail: envelope.error ? `BEGIN refused: ${envelope.error}` : "BEGIN accepted" };
  } finally {
    db.free();
  }
}

function checkSnapshot(): Snapshot {
  return {
    version: "relate-check-v1",
    built_at: "2026-11-27T00:00:00Z",
    max_work_degree: 3,
    embedding: { model: "check", dim: 4, prefix_query: "query: ", prefix_passage: "passage: " },
    works: [
      { key: "OL1W", title: "Silent Tower", first_year: 2024, languages: ["eng"], genre: "other", blurb: "", authors: ["Ada Writer"], emb: "" },
      { key: "OL2W", title: "Red Sea", first_year: 2024, languages: ["eng"], genre: "other", blurb: "", authors: ["Ada Writer"], emb: "" },
      { key: "OL3W", title: "Blue Sky", first_year: 2024, languages: ["ita"], genre: "other", blurb: "", authors: ["Bruno Pen"], emb: "" },
    ],
    authors: [
      { key: "author:A1", label: "Ada Writer", degree: 2 },
      { key: "author:A2", label: "Bruno Pen", degree: 1 },
    ],
    subjects: [
      { key: "subject:sea", label: "Sea", degree: 2 },
      { key: "subject:sky", label: "Sky", degree: 1 },
    ],
    lists: [
      { key: "list:L1", label: "Favorites", degree: 2 },
    ],
    edges: {
      WRITTEN_BY: [["OL1W", "author:A1"], ["OL2W", "author:A1"], ["OL3W", "author:A2"]],
      HAS_SUBJECT: [["OL1W", "subject:sea"], ["OL2W", "subject:sea"], ["OL3W", "subject:sky"]],
      IN_LIST: [["OL1W", "list:L1"], ["OL3W", "list:L1"]],
    },
  };
}

function sameGraphIndex(a: GraphIndex, b: GraphIndex): boolean {
  if (a.version !== b.version || a.maxWorkDegree !== b.maxWorkDegree || a.size !== b.size || a.workCount !== b.workCount) {
    return false;
  }
  for (let i = 0; i < b.size; i++) {
    if (
      a.keyOf(i) !== b.keyOf(i) ||
      a.indexOf(b.keyOf(i)) !== i ||
      a.label(i) !== b.label(i) ||
      a.isWork(i) !== b.isWork(i) ||
      a.degree(i) !== b.degree(i)
    ) {
      return false;
    }
    const na = a.neighbors(i);
    const nb = b.neighbors(i);
    if (na.length !== nb.length) return false;
    for (let j = 0; j < nb.length; j++) {
      if (na[j] !== nb[j]) return false;
    }
  }
  return a.indexOf("NOPE") === -1;
}

async function removeOpfsEntry(name: string): Promise<void> {
  const dir = await navigator.storage.getDirectory();
  try {
    await dir.removeEntry(name);
  } catch (error) {
    if (!(typeof error === "object" && error !== null && "name" in error && error.name === "NotFoundError")) {
      throw error;
    }
  }
}

async function graphIndexCacheCase(): Promise<CheckCase> {
  const name = "graphIndex cache on OPFS";
  const snap = checkSnapshot();
  const fileName = graphIndexFileName(snap.version);
  const storage = opfsStorage();
  const expected = buildGraphIndex(snap);
  await removeOpfsEntry(fileName);
  try {
    let firstCalls = 0;
    const first = await loadGraphIndex(storage, snap.version, async () => {
      firstCalls += 1;
      return snap;
    });
    let secondCalls = 0;
    const second = await loadGraphIndex(storage, snap.version, async () => {
      secondCalls += 1;
      return snap;
    });
    const identical = sameGraphIndex(first, expected) && sameGraphIndex(second, expected);
    const pass = firstCalls === 1 && secondCalls === 0 && identical;
    return {
      name,
      pass,
      detail: `firstCalls=${firstCalls}, secondCalls=${secondCalls}, identical=${String(identical)}, size=${second.size}`,
    };
  } finally {
    await removeOpfsEntry(fileName).catch((error) => console.warn(`Failed to clean up ${fileName}:`, error));
  }
}

async function caught(name: string, make: () => Promise<CheckCase> | CheckCase): Promise<CheckCase> {
  try {
    return await make();
  } catch (error) {
    return { name, pass: false, detail: String(error) };
  }
}

async function allCases(): Promise<CheckCase[]> {
  const smoke = await opfsSmokeCase();
  return [
    smoke,
    isolationCase(smoke),
    ...(await d10Cases()),
    ...(await runWriterStoreCases()),
    ...(await reimportStoreCases()),
    await caught("second open of the same store is locked", secondOpenCase),
    await caught("BEGIN is refused (commit per statement)", beginCase),
    await caught("graphIndex cache on OPFS", graphIndexCacheCase),
  ];
}

allCases()
  .catch((error: unknown): CheckCase[] => [{ name: "relate check worker", pass: false, detail: String(error) }])
  .then((results) => self.postMessage(results));
