import type { Snapshot } from "./snapshot";

export interface GraphIndex {
  readonly version: string;
  readonly maxWorkDegree: number;
  readonly size: number;
  readonly workCount: number;
  indexOf(key: string): number;
  keyOf(i: number): string;
  isWork(i: number): boolean;
  neighbors(i: number): Int32Array;
  degree(i: number): number;
  label(i: number): string;
}

export interface GraphStorage {
  read(name: string): Promise<Uint8Array | null>;
  write(name: string, bytes: Uint8Array): Promise<void>;
}

interface GraphIndexData {
  version: string;
  keys: string[];
  labels: string[];
  workCount: number;
  maxWorkDegree: number;
  offsets: Int32Array;
  targets: Int32Array;
}

interface ArrayDescriptor {
  type: "Int32Array";
  byteOffset: number;
  length: number;
}

interface CacheHeader {
  version: string;
  keys: string[];
  labels: string[];
  workCount: number;
  maxWorkDegree: number;
  arrays: {
    offsets: ArrayDescriptor;
    targets: ArrayDescriptor;
  };
}

const ALIGN = 8;
const align8 = (n: number) => n + ((ALIGN - (n % ALIGN)) % ALIGN);

export const graphIndexFileName = (version: string) => `graphindex-${version}.bin`;

function buildGraphIndexData(snapshot: Snapshot): GraphIndexData {
  const keys: string[] = [];
  const labels: string[] = [];
  for (const w of snapshot.works) { keys.push(w.key); labels.push(w.title); }
  const workCount = keys.length;
  for (const group of [snapshot.authors, snapshot.subjects, snapshot.lists]) {
    for (const b of group) { keys.push(b.key); labels.push(b.label); }
  }
  const index = new Map<string, number>();
  keys.forEach((key, i) => index.set(key, i));

  const adjacency: number[][] = keys.map(() => []);
  for (const pairs of [snapshot.edges.WRITTEN_BY, snapshot.edges.HAS_SUBJECT, snapshot.edges.IN_LIST]) {
    for (const [workKey, bKey] of pairs) {
      const w = index.get(workKey);
      const b = index.get(bKey);
      if (w === undefined || b === undefined) continue;
      adjacency[w].push(b);
      adjacency[b].push(w);
    }
  }

  const offsets = new Int32Array(keys.length + 1);
  adjacency.forEach((list, i) => { offsets[i + 1] = offsets[i] + list.length; });
  const targets = new Int32Array(offsets[keys.length]);
  adjacency.forEach((list, i) => {
    list.sort((a, b) => (keys[a] < keys[b] ? -1 : keys[a] > keys[b] ? 1 : 0));
    targets.set(list, offsets[i]);
  });

  let maxWorkDegree = 0;
  for (let i = 0; i < workCount; i++) maxWorkDegree = Math.max(maxWorkDegree, offsets[i + 1] - offsets[i]);

  return {
    version: snapshot.version,
    keys,
    labels,
    workCount,
    maxWorkDegree,
    offsets,
    targets,
  };
}

function materializeGraphIndex(data: GraphIndexData): GraphIndex {
  const { version, keys, labels, workCount, maxWorkDegree, offsets, targets } = data;
  const index = new Map<string, number>();
  keys.forEach((key, i) => index.set(key, i));

  return {
    version,
    maxWorkDegree,
    size: keys.length,
    workCount,
    indexOf: (key) => index.get(key) ?? -1,
    keyOf: (i) => keys[i],
    isWork: (i) => i >= 0 && i < workCount,
    neighbors: (i) => targets.subarray(offsets[i], offsets[i + 1]),
    degree: (i) => offsets[i + 1] - offsets[i],
    label: (i) => labels[i],
  };
}

function serializeGraphIndex(data: GraphIndexData): Uint8Array {
  const offsetsByteOffset = 0;
  const targetsByteOffset = align8(data.offsets.byteLength);
  const header: CacheHeader = {
    version: data.version,
    keys: data.keys,
    labels: data.labels,
    workCount: data.workCount,
    maxWorkDegree: data.maxWorkDegree,
    arrays: {
      offsets: { type: "Int32Array", byteOffset: offsetsByteOffset, length: data.offsets.length },
      targets: { type: "Int32Array", byteOffset: targetsByteOffset, length: data.targets.length },
    },
  };
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const dataStart = align8(4 + headerBytes.byteLength);
  const totalBytes = dataStart + targetsByteOffset + data.targets.byteLength;
  const out = new Uint8Array(totalBytes);
  new DataView(out.buffer, out.byteOffset, 4).setUint32(0, headerBytes.byteLength, true);
  out.set(headerBytes, 4);
  out.set(new Uint8Array(data.offsets.buffer, data.offsets.byteOffset, data.offsets.byteLength), dataStart + offsetsByteOffset);
  out.set(new Uint8Array(data.targets.buffer, data.targets.byteOffset, data.targets.byteLength), dataStart + targetsByteOffset);
  return out;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

function isArrayDescriptor(value: unknown): value is ArrayDescriptor {
  if (typeof value !== "object" || value === null) return false;
  const d = value as Record<string, unknown>;
  return (
    d.type === "Int32Array" &&
    typeof d.byteOffset === "number" &&
    Number.isInteger(d.byteOffset) &&
    d.byteOffset >= 0 &&
    d.byteOffset % ALIGN === 0 &&
    typeof d.length === "number" &&
    Number.isInteger(d.length) &&
    d.length >= 0
  );
}

function deserializeGraphIndex(bytes: Uint8Array, expectedVersion: string): GraphIndexData | null {
  if (bytes.byteLength < 4) return null;
  const headerLength = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true);
  if (headerLength === 0 || 4 + headerLength > bytes.byteLength) return null;

  let parsed: unknown;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(4, 4 + headerLength));
    parsed = JSON.parse(text);
  } catch {
    return null;
  }

  if (typeof parsed !== "object" || parsed === null) return null;
  const h = parsed as Record<string, unknown>;
  if (h.version !== expectedVersion) return null;
  if (!isStringArray(h.keys) || !isStringArray(h.labels) || h.keys.length !== h.labels.length) return null;
  if (typeof h.workCount !== "number" || !Number.isInteger(h.workCount) || h.workCount < 0 || h.workCount > h.keys.length) return null;
  if (typeof h.maxWorkDegree !== "number" || !Number.isInteger(h.maxWorkDegree) || h.maxWorkDegree < 0) return null;
  if (typeof h.arrays !== "object" || h.arrays === null) return null;

  const arrays = h.arrays as Record<string, unknown>;
  if (!isArrayDescriptor(arrays.offsets) || !isArrayDescriptor(arrays.targets)) return null;
  if (arrays.offsets.length !== h.keys.length + 1) return null;

  const dataStart = align8(4 + headerLength);
  const offsetsStart = dataStart + arrays.offsets.byteOffset;
  const offsetsEnd = offsetsStart + arrays.offsets.length * Int32Array.BYTES_PER_ELEMENT;
  const targetsStart = dataStart + arrays.targets.byteOffset;
  const targetsEnd = targetsStart + arrays.targets.length * Int32Array.BYTES_PER_ELEMENT;
  if (offsetsEnd > bytes.byteLength || targetsEnd > bytes.byteLength) return null;
  if (offsetsStart < targetsEnd && targetsStart < offsetsEnd) return null;
  if (Math.max(offsetsEnd, targetsEnd) !== bytes.byteLength) return null;

  const offsets = new Int32Array(bytes.slice(offsetsStart, offsetsEnd).buffer);
  const targets = new Int32Array(bytes.slice(targetsStart, targetsEnd).buffer);

  if (offsets[0] !== 0 || offsets[offsets.length - 1] !== targets.length) return null;
  for (let i = 0; i < offsets.length - 1; i++) {
    if (offsets[i] > offsets[i + 1]) return null;
  }
  for (let i = 0; i < targets.length; i++) {
    if (targets[i] < 0 || targets[i] >= h.keys.length) return null;
  }

  return {
    version: h.version,
    keys: h.keys,
    labels: h.labels,
    workCount: h.workCount,
    maxWorkDegree: h.maxWorkDegree,
    offsets,
    targets,
  };
}

export function buildGraphIndex(snapshot: Snapshot): GraphIndex {
  return materializeGraphIndex(buildGraphIndexData(snapshot));
}

export async function loadGraphIndex(
  storage: GraphStorage,
  version: string,
  getSnapshot: () => Promise<Snapshot>,
): Promise<GraphIndex> {
  const fileName = graphIndexFileName(version);
  let cached: Uint8Array | null = null;
  try {
    cached = await storage.read(fileName);
  } catch (error) {
    console.warn(`Failed to read graphIndex cache ${fileName}:`, error);
  }

  if (cached !== null) {
    const data = deserializeGraphIndex(cached, version);
    if (data !== null) return materializeGraphIndex(data);
    console.warn(`Ignoring invalid or stale graphIndex cache ${fileName}`);
  }

  const snapshot = await getSnapshot();
  const data = buildGraphIndexData(snapshot);
  try {
    await storage.write(fileName, serializeGraphIndex(data));
  } catch (error) {
    console.warn(`Failed to write graphIndex cache ${fileName}:`, error);
  }
  return materializeGraphIndex(data);
}
