export interface GraphStorage {
  read(name: string): Promise<Uint8Array | null>;
  write(name: string, bytes: Uint8Array): Promise<void>;
}

export function memStorage(initial: Record<string, Uint8Array> = {}): GraphStorage & { files: Map<string, Uint8Array> } {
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
  };
}
