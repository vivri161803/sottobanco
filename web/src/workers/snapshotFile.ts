import type { Snapshot } from "../core/snapshot";

export const snapshotFileName = (version: string) => `snapshot-${version}.json.gz`;

export async function readStoredSnapshot(version: string): Promise<Blob | null> {
  try {
    const dir = await navigator.storage.getDirectory();
    const handle = await dir.getFileHandle(snapshotFileName(version));
    return await handle.getFile();
  } catch {
    return null;
  }
}

export async function storeSnapshot(version: string, data: Blob): Promise<void> {
  const dir = await navigator.storage.getDirectory();
  const handle = await dir.getFileHandle(snapshotFileName(version), { create: true });
  const writable = await handle.createWritable();
  await writable.write(data);
  await writable.close();
}

export async function downloadSnapshot(url: string, onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`snapshot download failed: HTTP ${response.status}`);
  const total = Number(response.headers.get("content-length") ?? 0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let done = 0;
  for (;;) {
    const next = await reader.read();
    if (next.done) break;
    chunks.push(next.value);
    done += next.value.byteLength;
    onProgress?.(done, Math.max(total, done));
  }
  return new Blob(chunks as BlobPart[], { type: "application/gzip" });
}

async function isGzip(data: Blob): Promise<boolean> {
  const head = new Uint8Array(await data.slice(0, 2).arrayBuffer());
  return head[0] === 0x1f && head[1] === 0x8b;
}

export async function parseSnapshot(data: Blob): Promise<Snapshot> {
  const stream = (await isGzip(data)) ? data.stream().pipeThrough(new DecompressionStream("gzip")) : data.stream();
  return JSON.parse(await new Response(stream).text()) as Snapshot;
}

export async function loadSnapshot(version: string, url: string): Promise<Snapshot> {
  const stored = await readStoredSnapshot(version);
  if (stored) return parseSnapshot(stored);
  const downloaded = await downloadSnapshot(url);
  await storeSnapshot(version, downloaded);
  return parseSnapshot(downloaded);
}
