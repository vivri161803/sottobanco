import init, { RelateDb } from "@relate/relate-wasm";
import wasmUrl from "@relate/relate-wasm/relate_bg.wasm?url";
import type { Snapshot } from "../core/snapshot";
import type { ImportPhase, Request, Response } from "../core/protocol";
import {
  CREATE_EDGES, CREATE_NODES, FULLTEXT_INDEX, IMPORT_BATCH, KEY_INDEXES, READ_CATALOG_VERSION, SEARCH_TEXT,
  WRITE_CATALOG_VERSION, decodeEmbedding, fullTextQuery,
} from "../core/relateSchema";
import { downloadSnapshot, parseSnapshot, storeSnapshot } from "./snapshotFile";

type Rows = Record<string, unknown>[];

const storeName = self.name || "books";
let dbPromise: Promise<RelateDb> | null = null;

function openDb(): Promise<RelateDb> {
  dbPromise ??= init({ module_or_path: wasmUrl }).then(() => RelateDb.open(`opfs://${storeName}`));
  return dbPromise;
}

function execute(db: RelateDb, cypher: string, params?: Record<string, unknown>): Rows {
  const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as { rows?: Rows; error?: string };
  if (envelope.error) throw new Error(envelope.error);
  return envelope.rows ?? [];
}

function progress(phase: ImportPhase, done: number, total: number) {
  self.postMessage({ type: "importProgress", payload: { phase, done, total } });
}

function catalogVersion(db: RelateDb): string | null {
  const rows = execute(db, READ_CATALOG_VERSION);
  return rows.length ? String(rows[0].version) : null;
}

function inBatches<T>(rows: T[], run: (batch: T[]) => void, onBatch: (count: number) => void) {
  for (let i = 0; i < rows.length; i += IMPORT_BATCH) {
    const batch = rows.slice(i, i + IMPORT_BATCH);
    run(batch);
    onBatch(batch.length);
  }
}

function importSnapshot(db: RelateDb, snapshot: Snapshot) {
  db.reset();
  for (const statement of KEY_INDEXES) execute(db, statement);
  const workRows = snapshot.works.map(({ emb, ...work }) => ({ ...work, embedding: decodeEmbedding(emb) }));
  const edgeKinds = ["WRITTEN_BY", "HAS_SUBJECT", "IN_LIST"] as const;
  const total =
    workRows.length + snapshot.authors.length + snapshot.subjects.length + snapshot.lists.length +
    edgeKinds.reduce((sum, kind) => sum + snapshot.edges[kind].length, 0);
  let done = 0;
  const step = (count: number) => { done += count; progress("import", done, total); };
  inBatches(workRows, (rows) => execute(db, CREATE_NODES.Work, { rows }), step);
  inBatches(snapshot.authors, (rows) => execute(db, CREATE_NODES.Author, { rows }), step);
  inBatches(snapshot.subjects, (rows) => execute(db, CREATE_NODES.Subject, { rows }), step);
  inBatches(snapshot.lists, (rows) => execute(db, CREATE_NODES.List, { rows }), step);
  for (const kind of edgeKinds) inBatches(snapshot.edges[kind], (rows) => execute(db, CREATE_EDGES[kind], { rows }), step);
  progress("index", 0, 1);
  execute(db, FULLTEXT_INDEX);
  execute(db, WRITE_CATALOG_VERSION, {
    version: snapshot.version, built_at: snapshot.built_at, max_work_degree: snapshot.max_work_degree,
  });
  progress("index", 1, 1);
}

const handlers: Record<string, (payload: never) => Promise<unknown>> = {
  status: async () => ({ version: catalogVersion(await openDb()) }),
  import: async ({ version, url }: { version: string; url: string }) => {
    const db = await openDb();
    const data = await downloadSnapshot(url, (done, total) => progress("download", done, total));
    await storeSnapshot(version, data);
    importSnapshot(db, await parseSnapshot(data));
    return { version };
  },
  query: async ({ cypher, params }: { cypher: string; params?: Record<string, unknown> }) => execute(await openDb(), cypher, params),
  write: async ({ cypher, params }: { cypher: string; params?: Record<string, unknown> }) => execute(await openDb(), cypher, params),
  searchText: async ({ text, k }: { text: string; k: number }) => {
    const q = fullTextQuery(text);
    if (!q) return [];
    return execute(await openDb(), SEARCH_TEXT, { q, k }).map((row) => ({ key: String(row.key), score: Number(row.score) }));
  },
};

self.onmessage = async (event: MessageEvent<Request>) => {
  const { id, type, payload } = event.data;
  let response: Response;
  try {
    const handler = handlers[type];
    if (!handler) throw new Error(`unknown request: ${type}`);
    response = { id, ok: true, result: await handler(payload as never) };
  } catch (error) {
    response = { id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(response);
};
