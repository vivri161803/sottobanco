import type { AlgoRequests, RelateRequests } from "../core/protocol";
import { TASTE_CANDIDATES } from "../core/taste";

export interface TasteRelate {
  request<T extends "searchVector">(
    type: T,
    payload: RelateRequests[T]["payload"],
  ): Promise<RelateRequests[T]["result"]>;
}

export interface TasteAlgo {
  request<T extends "encode" | "tasteSeeds">(
    type: T,
    payload: AlgoRequests[T]["payload"],
  ): Promise<AlgoRequests[T]["result"]>;
}

export interface TasteDeps {
  relate: TasteRelate;
  algo: TasteAlgo;
}

export async function findTasteSeeds(
  phrase: string,
  count: number,
  deps: TasteDeps,
): Promise<{ seeds: string[]; vector: number[] }> {
  const { vector } = await deps.algo.request("encode", { text: phrase });
  let candidates: string[] | null;
  try {
    const hits = await deps.relate.request("searchVector", { vector, k: TASTE_CANDIDATES });
    candidates = hits.map((h) => h.key);
  } catch {
    candidates = null;
  }
  const { seeds } = await deps.algo.request("tasteSeeds", { vector, candidates, count });
  return { seeds, vector };
}
