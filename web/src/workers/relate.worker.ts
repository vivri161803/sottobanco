import init, { RelateDb } from "@relate/relate-wasm";
import wasmUrl from "@relate/relate-wasm/relate_bg.wasm?url";
import type { ImportPhase, Request, Response } from "../core/protocol";
import { importSnapshot, readCatalogVersion, searchText, type Rows } from "../core/relateImport";
import { downloadSnapshot, parseSnapshot, storeSnapshot } from "./snapshotFile";

const storeName = self.name || "books";
let dbPromise: Promise<RelateDb> | null = null;

function openDb(): Promise<RelateDb> {
  dbPromise ??= init({ module_or_path: wasmUrl }).then(() => RelateDb.open(`opfs://${storeName}`));
  return dbPromise;
}

function executor(db: RelateDb) {
  return (cypher: string, params?: Record<string, unknown>): Rows => {
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as { rows?: Rows; error?: string };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
}

function progress(phase: ImportPhase, done: number, total: number) {
  self.postMessage({ type: "importProgress", payload: { phase, done, total } });
}

const handlers: Record<string, (payload: never) => Promise<unknown>> = {
  status: async () => ({ version: readCatalogVersion(executor(await openDb())) }),
  import: async ({ version, url }: { version: string; url: string }) => {
    const db = await openDb();
    const data = await downloadSnapshot(url, (done, total) => progress("download", done, total));
    await storeSnapshot(version, data);
    const snapshot = await parseSnapshot(data);
    db.reset();
    importSnapshot(executor(db), snapshot, progress);
    return { version };
  },
  query: async ({ cypher, params }: { cypher: string; params?: Record<string, unknown> }) => executor(await openDb())(cypher, params),
  write: async ({ cypher, params }: { cypher: string; params?: Record<string, unknown> }) => executor(await openDb())(cypher, params),
  searchText: async ({ text, k }: { text: string; k: number }) => searchText(executor(await openDb()), text, k),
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
