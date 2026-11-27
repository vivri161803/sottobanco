export const MAX_VIZ_VISITS = 2000;
export const MAX_VIZ_BATCH = 200;
export const REPLAY_DURATION_MS = 4000;

export type VizVisit = {
  keys: string[];
  edges: [string, string][];
};

export type VizVisitEvent = {
  kind: "visit";
  keys: string[];
  edges: [string, string][];
};

export interface ReplayHeat {
  nodeHeat: Record<string, number>;
  edgeHeat: Record<string, number>;
}

export function replayDuration(reducedMotion: boolean): number {
  return reducedMotion ? 0 : REPLAY_DURATION_MS;
}

export function edgeKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function normalize(counts: Map<string, number>, max: number): Record<string, number> {
  const out: Record<string, number> = {};
  if (max <= 0) return out;
  for (const [k, v] of counts) {
    if (v > 0) out[k] = v / max;
  }
  return out;
}

export function replayFrame(batches: VizVisit[], elapsedMs: number, durationMs: number): ReplayHeat {
  let totalKeys = 0;
  let totalEdges = 0;
  const allNodes = new Map<string, number>();
  const allEdges = new Map<string, number>();
  for (const b of batches) {
    totalKeys += b.keys.length;
    totalEdges += b.edges.length;
    for (const k of b.keys) allNodes.set(k, (allNodes.get(k) ?? 0) + 1);
    for (const [a, c] of b.edges) {
      const ek = edgeKey(a, c);
      allEdges.set(ek, (allEdges.get(ek) ?? 0) + 1);
    }
  }

  const ratio = durationMs <= 0 || elapsedMs >= durationMs ? 1 : elapsedMs <= 0 ? 0 : elapsedMs / durationMs;
  if (ratio <= 0 || (totalKeys === 0 && totalEdges === 0)) {
    return { nodeHeat: {}, edgeHeat: {} };
  }

  let maxNode = 0;
  for (const v of allNodes.values()) if (v > maxNode) maxNode = v;
  let maxEdge = 0;
  for (const v of allEdges.values()) if (v > maxEdge) maxEdge = v;

  if (ratio >= 1) {
    return { nodeHeat: normalize(allNodes, maxNode), edgeHeat: normalize(allEdges, maxEdge) };
  }

  const keyLimit = Math.floor(ratio * totalKeys);
  const edgeLimit = Math.floor(ratio * totalEdges);
  const nodeCounts = new Map<string, number>();
  const edgeCounts = new Map<string, number>();
  let seenKeys = 0;
  let seenEdges = 0;

  for (const b of batches) {
    for (const k of b.keys) {
      if (seenKeys >= keyLimit) break;
      nodeCounts.set(k, (nodeCounts.get(k) ?? 0) + 1);
      seenKeys++;
    }
    for (const [a, c] of b.edges) {
      if (seenEdges >= edgeLimit) break;
      const ek = edgeKey(a, c);
      edgeCounts.set(ek, (edgeCounts.get(ek) ?? 0) + 1);
      seenEdges++;
    }
    if (seenKeys >= keyLimit && seenEdges >= edgeLimit) break;
  }

  return { nodeHeat: normalize(nodeCounts, maxNode), edgeHeat: normalize(edgeCounts, maxEdge) };
}

export function finalReplayState(batches: VizVisit[], topBooks: string[]): ReplayHeat {
  const base = replayFrame(batches, 1, 0);
  const nodeHeat = { ...base.nodeHeat };
  for (let i = 0; i < topBooks.length; i++) {
    const key = topBooks[i];
    const floor = topBooks.length <= 1 ? 0.85 : 0.9 - (0.3 * i) / (topBooks.length - 1);
    nodeHeat[key] = Math.max(nodeHeat[key] ?? 0, floor);
  }
  return { nodeHeat, edgeHeat: { ...base.edgeHeat } };
}
