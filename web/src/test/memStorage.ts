export interface GraphStorage {
  read(name: string): Promise<Uint8Array | null>;
  write(name: string, bytes: Uint8Array): Promise<void>;
}

export interface BackupStorage extends GraphStorage {
  rename(from: string, to: string): Promise<void>;
  remove(name: string): Promise<void>;
}

export function memStorage(initial: Record<string, Uint8Array> = {}): BackupStorage & { files: Map<string, Uint8Array> } {
  const files = new Map<string, Uint8Array>(Object.entries(initial));
  return {
    files,
    async read(name) {
      const b = files.get(name);
      return b ? b.slice() : null;
    },
    async write(name, bytes) {
      files.set(name, bytes.slice());
    },
    async rename(from, to) {
      const b = files.get(from);
      if (!b) throw new Error(`${from} not found`);
      files.set(to, b);
      files.delete(from);
    },
    async remove(name) {
      files.delete(name);
    },
  };
}
