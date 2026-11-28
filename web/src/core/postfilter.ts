import type { Candidate } from "../types";
import { mmr } from "./mmr";

export interface PostfilterOptions {
  exclude: string[];
  k: number;
  lambda?: number;
  vectors?: (id: string) => ArrayLike<number> | undefined;
  language_mode?: "soft" | "hard";
  languages?: string[];
  languagesOf?: (id: string) => string[] | undefined;
}

export type RankedCandidate = Candidate & { raw_score: number };

const DEFAULT_LAMBDA = 0.7;

export function postfilter(candidates: Candidate[], opts: PostfilterOptions): RankedCandidate[] {
  const k = Math.max(0, opts.k);
  if (k === 0) return [];
  const excluded = new Set(opts.exclude);
  const hardLangs = opts.language_mode === "hard" && opts.languages && opts.languages.length > 0
    ? new Set(opts.languages)
    : null;
  const kept = candidates
    .filter((c) => {
      if (excluded.has(c.id)) return false;
      if (!hardLangs) return true;
      const langs = opts.languagesOf?.(c.id);
      return langs !== undefined && langs.some((l) => hardLangs.has(l));
    })
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (kept.length === 0) return [];
  const max = kept[0].score;
  const normalize = (c: Candidate): RankedCandidate => ({
    ...c,
    raw_score: c.score,
    score: max > 0 ? c.score / max : 0,
  });
  if (!opts.vectors) {
    return kept.slice(0, k).map(normalize);
  }
  const pool = kept.slice(0, 3 * k).map(normalize);
  return mmr(pool, opts.vectors, { k, lambda: opts.lambda ?? DEFAULT_LAMBDA });
}
