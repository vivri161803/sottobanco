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

export function buildGraphIndex(snapshot: Snapshot): GraphIndex {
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
