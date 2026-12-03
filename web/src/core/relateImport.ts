import type { Snapshot } from "./snapshot";
import type { ImportPhase } from "./protocol";
import {
  CREATE_EDGES, CREATE_NODES, FULLTEXT_INDEX, IMPORT_BATCH, KEY_INDEXES, READ_CATALOG_VERSION, SEARCH_TEXT,
  SEARCH_VECTOR, WRITE_CATALOG_VERSION, createWorkNodes, decodeEmbedding, fullTextQuery, vectorIndex,
} from "./relateSchema";

export type Rows = Record<string, unknown>[];
export type Execute = (cypher: string, params?: Record<string, unknown>) => Rows;
export type OnProgress = (phase: ImportPhase, done: number, total: number) => void;

const EDGE_KINDS = ["WRITTEN_BY", "HAS_SUBJECT", "IN_LIST"] as const;
const CATALOG_LABELS = ["Work", "Author", "Subject", "List"] as const;

export function clearCatalog(execute: Execute) {
  execute("MATCH (c:CatalogVersion) DETACH DELETE c");
  for (const label of CATALOG_LABELS) {
    for (;;) {
      const rows = execute(`MATCH (n:${label}) WITH n LIMIT ${IMPORT_BATCH} DETACH DELETE n RETURN count(*) AS n`);
      if (!rows.length || Number(rows[0].n) === 0) break;
    }
  }
}

function inBatches<T>(rows: T[], run: (batch: T[]) => void, onBatch: (count: number) => void) {
  for (let i = 0; i < rows.length; i += IMPORT_BATCH) {
    const batch = rows.slice(i, i + IMPORT_BATCH);
    run(batch);
    onBatch(batch.length);
  }
}

export function importCatalog(execute: Execute, snapshot: Snapshot, onProgress: OnProgress = () => {}) {
  for (const statement of KEY_INDEXES) execute(statement);
  const dim = snapshot.embedding.dim;
  const workRows = snapshot.works.map(({ emb, ...props }) => ({ props, embedding: decodeEmbedding(emb) }));
  const total =
    workRows.length + snapshot.authors.length + snapshot.subjects.length + snapshot.lists.length +
    EDGE_KINDS.reduce((sum, kind) => sum + snapshot.edges[kind].length, 0);
  let done = 0;
  const step = (count: number) => { done += count; onProgress("import", done, total); };
  const createWorks = createWorkNodes(dim);
  inBatches(workRows, (rows) => execute(createWorks, { rows }), step);
  inBatches(snapshot.authors, (rows) => execute(CREATE_NODES.Author, { rows }), step);
  inBatches(snapshot.subjects, (rows) => execute(CREATE_NODES.Subject, { rows }), step);
  inBatches(snapshot.lists, (rows) => execute(CREATE_NODES.List, { rows }), step);
  for (const kind of EDGE_KINDS) inBatches(snapshot.edges[kind], (rows) => execute(CREATE_EDGES[kind], { rows }), step);
  onProgress("index", 0, 1);
  execute(FULLTEXT_INDEX);
  execute(vectorIndex(dim));
}

export function writeCatalogVersion(execute: Execute, snapshot: Snapshot, onProgress: OnProgress = () => {}) {
  execute(WRITE_CATALOG_VERSION, {
    version: snapshot.version, built_at: snapshot.built_at, max_work_degree: snapshot.max_work_degree,
  });
  onProgress("index", 1, 1);
}

export function importSnapshot(execute: Execute, snapshot: Snapshot, onProgress: OnProgress = () => {}) {
  importCatalog(execute, snapshot, onProgress);
  writeCatalogVersion(execute, snapshot, onProgress);
}

export function readCatalogVersion(execute: Execute): string | null {
  const rows = execute(READ_CATALOG_VERSION);
  return rows.length ? String(rows[0].version) : null;
}

export function searchText(execute: Execute, text: string, k: number): { key: string; score: number }[] {
  const q = fullTextQuery(text);
  if (!q) return [];
  return execute(SEARCH_TEXT, { q, k }).map((row) => ({ key: String(row.key), score: Number(row.score) }));
}

export function searchVector(execute: Execute, vector: number[], k: number): { key: string; score: number }[] {
  return execute(SEARCH_VECTOR, { v: vector, k }).map((row) => ({ key: String(row.key), score: Number(row.score) }));
}
