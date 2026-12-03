import type { GraphStorage } from "./graphIndex";
import type { BackupStorage } from "./relateReimport";

function isNotFoundError(error: unknown): boolean {
  return typeof error === "object" && error !== null && "name" in error && error.name === "NotFoundError";
}

async function rootDirectory(): Promise<FileSystemDirectoryHandle> {
  if (typeof navigator === "undefined" || !navigator.storage?.getDirectory) {
    throw new Error("OPFS storage is not available");
  }
  return navigator.storage.getDirectory();
}

export function opfsStorage(): GraphStorage {
  return {
    async read(name: string): Promise<Uint8Array | null> {
      const dir = await rootDirectory();
      try {
        const handle = await dir.getFileHandle(name);
        const file = await handle.getFile();
        return new Uint8Array(await file.arrayBuffer());
      } catch (error) {
        if (isNotFoundError(error)) return null;
        throw error;
      }
    },
    async write(name: string, bytes: Uint8Array): Promise<void> {
      const dir = await rootDirectory();
      const handle = await dir.getFileHandle(name, { create: true });
      const writable = await handle.createWritable();
      try {
        const payload = bytes.buffer instanceof ArrayBuffer
          ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
          : bytes.slice();
        await writable.write(payload);
        await writable.close();
      } catch (error) {
        await writable.abort().catch((abortError) => console.warn(`Failed to abort OPFS write for ${name}:`, abortError));
        throw error;
      }
    },
  };
}

export function opfsBackupStorage(prefix = ""): BackupStorage {
  const files = opfsStorage();
  const remove = async (name: string) => {
    const dir = await rootDirectory();
    try {
      await dir.removeEntry(prefix + name);
    } catch (error) {
      if (!isNotFoundError(error)) throw error;
    }
  };
  return {
    read: (name) => files.read(prefix + name),
    write: (name, bytes) => files.write(prefix + name, bytes),
    async rename(from, to) {
      const bytes = await files.read(prefix + from);
      if (!bytes) throw new Error(`${from} not found`);
      await files.write(prefix + to, bytes);
      await remove(from);
    },
    remove,
  };
}
