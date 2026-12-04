import type { Snapshot } from "./snapshot";
import { clearCatalog, importCatalog, readCatalogVersion, searchText, searchVector, writeCatalogVersion, type Execute, type OnProgress } from "./relateImport";
import { importUser } from "./relateImportUser";
import { BACKUP_FILE, BACKUP_TMP_FILE, exportUser, forgetUser, memoryBackupStorage, prepareBackup, relinkUser, type BackupStorage } from "./relateReimport";

export const STORE_LOCKED_MESSAGE = "Sottobanco is already open in another tab. Close it, then reload this page.";

export interface RelateServiceDeps {
  acquireLock(): Promise<boolean>;
  openStore(): Promise<Execute>;
  loadSnapshot(version: string, url: string, onProgress: OnProgress): Promise<Snapshot>;
  backup?: BackupStorage;
}

type Handler = (execute: Execute, payload: never, onProgress: OnProgress) => Promise<unknown> | unknown;

export function createRelateService(deps: RelateServiceDeps) {
  let locked: Promise<boolean> | null = null;
  let opened: Promise<Execute> | null = null;
  const backupStorage = deps.backup ?? memoryBackupStorage();

  async function store(): Promise<Execute> {
    locked ??= deps.acquireLock();
    if (!(await locked)) throw new Error(STORE_LOCKED_MESSAGE);
    opened ??= deps.openStore().catch((error: unknown) => {
      opened = null;
      throw error;
    });
    return opened;
  }

  const handlers: Record<string, Handler> = {
    status: (execute) => ({ version: readCatalogVersion(execute) }),
    import: async (execute, { version, url }: { version: string; url: string }, onProgress) => {
      const snapshot = await deps.loadSnapshot(version, url, onProgress);
      const backup = await prepareBackup(execute, backupStorage);
      clearCatalog(execute);
      importCatalog(execute, snapshot, onProgress);
      relinkUser(execute, backup);
      writeCatalogVersion(execute, snapshot, onProgress);
      await backupStorage.remove(BACKUP_FILE);
      return { version };
    },
    export: (execute) => exportUser(execute),
    importUser: (execute, { text }: { text: string }) => importUser(execute, text),
    forget: async (execute) => {
      forgetUser(execute);
      await backupStorage.remove(BACKUP_FILE);
      await backupStorage.remove(BACKUP_TMP_FILE);
      return {};
    },
    query: (execute, { cypher, params }: { cypher: string; params?: Record<string, unknown> }) => execute(cypher, params),
    write: (execute, { cypher, params }: { cypher: string; params?: Record<string, unknown> }) => execute(cypher, params),
    searchText: (execute, { text, k }: { text: string; k: number }) => searchText(execute, text, k),
    searchVector: (execute, { vector, k }: { vector: number[]; k: number }) => searchVector(execute, vector, k),
  };

  return {
    async handle(type: string, payload: unknown, onProgress: OnProgress): Promise<unknown> {
      const execute = await store();
      const handler = handlers[type];
      if (!handler) throw new Error(`unknown request: ${type}`);
      return handler(execute, payload as never, onProgress);
    },
  };
}
