import type { Candidate } from "../types";

export interface PostfilterOptions {
  exclude: string[];
  k: number;
}

export type RankedCandidate = Candidate & { raw_score: number };

export function postfilter(candidates: Candidate[], opts: PostfilterOptions): RankedCandidate[] {
  const excluded = new Set(opts.exclude);
  const kept = candidates
    .filter((c) => !excluded.has(c.id))
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, Math.max(0, opts.k));
  const max = kept.length ? kept[0].score : 0;
  return kept.map((c) => ({ ...c, raw_score: c.score, score: max > 0 ? c.score / max : 0 }));
}
