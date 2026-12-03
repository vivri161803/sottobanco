import init, { RelateDb } from "@relate/relate-wasm";
import wasmUrl from "@relate/relate-wasm/relate_bg.wasm?url";
import type { ImportPhase, Request, Response } from "../core/protocol";
import type { Rows } from "../core/relateImport";
import { createRelateService } from "../core/relateService";
import { acquireStoreLock } from "../core/storeLock";
import { opfsBackupStorage } from "../core/opfsStorage";
import { downloadSnapshot, parseSnapshot, readStoredSnapshot, storeSnapshot } from "./snapshotFile";

const storeName = self.name || "books";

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

const service = createRelateService({
  acquireLock: () => acquireStoreLock(navigator.locks, storeName),
  openStore: async () => {
    await init({ module_or_path: wasmUrl });
    return executor(await RelateDb.open(`opfs://${storeName}`));
  },
  loadSnapshot: async (version, url, onProgress) => {
    const stored = await readStoredSnapshot(version);
    if (stored) return parseSnapshot(stored);
    const data = await downloadSnapshot(url, (done, total) => onProgress("download", done, total));
    await storeSnapshot(version, data);
    return parseSnapshot(data);
  },
  backup: opfsBackupStorage(storeName === "books" ? "" : `${storeName}-`),
});

self.onmessage = async (event: MessageEvent<Request>) => {
  const { id, type, payload } = event.data;
  let response: Response;
  try {
    response = { id, ok: true, result: await service.handle(type, payload, progress) };
  } catch (error) {
    response = { id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(response);
};
