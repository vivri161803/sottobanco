import type { GenreId, Recommendation, RunResult, SessionInput } from "../types";
import type { GraphIndex } from "./graphIndex";
import { bridgeType } from "./snapshot";
import { postfilter } from "./postfilter";
import { templateExplanation } from "./explainer";
import { findEvidence } from "./evidence";
import { runPixie, type PixieParams } from "../algo/pixie";
import type { VizVisitEvent } from "./vizEvents";

export interface PipelineBook {
  id: string;
  title: string;
  authors: string[];
  languages: string[];
  genre: GenreId;
  blurb: string;
}

export interface PipelineContext {
  graphIndex: GraphIndex;
  books: (keys: string[]) => PipelineBook[];
  vectors?: (id: string) => ArrayLike<number> | undefined;
  now?: () => number;
  emit?: (event: VizVisitEvent) => void;
}

function viaEntries(via: Record<string, number>, graph: GraphIndex): Recommendation["via"] {
  return Object.entries(via)
    .flatMap(([id, count]) => {
      const type = bridgeType(id);
      return type ? [{ id, type, label: graph.label(graph.indexOf(id)), count }] : [];
    })
    .sort((a, b) => b.count - a.count || (a.id < b.id ? -1 : 1));
}

function contributingSeeds(seedWeight: Record<string, number>, tau: number): Recommendation["seeds"] {
  const total = Object.values(seedWeight).reduce((a, b) => a + b, 0);
  if (total <= 0) return [];
  const shares = Object.entries(seedWeight)
    .map(([id, w]) => ({ id, share: w / total }))
    .sort((a, b) => b.share - a.share);
  const kept = shares.filter((s) => s.share >= tau);
  return kept.length ? kept : shares.slice(0, 1);
}

export function runPipeline(
  input: SessionInput,
  algo: "pixie",
  params: PixieParams,
  runId: string,
  ctx: PipelineContext,
): RunResult {
  const now = ctx.now ?? (() => Date.now());
  const startedAt = now();
  const bookCache = new Map<string, PipelineBook | undefined>();
  const loadBooks = (keys: string[]) => {
    const missing = keys.filter((k) => !bookCache.has(k));
    if (missing.length === 0) return;
    const loaded = new Map(ctx.books(missing).map((b) => [b.id, b]));
    for (const k of missing) bookCache.set(k, loaded.get(k));
  };
  const bookOf = (key: string): PipelineBook | undefined => {
    if (!bookCache.has(key)) loadBooks([key]);
    return bookCache.get(key);
  };
  const attributes = (key: string) => {
    const b = bookOf(key);
    return b ? { languages: b.languages, genre: b.genre } : undefined;
  };
  const { candidates, trace, usage } = runPixie(
    input,
    { graphIndex: ctx.graphIndex, attributes, emit: ctx.emit },
    params,
  );
  const ranked = postfilter(candidates, {
    exclude: input.exclude,
    k: params.k,
    lambda: params.lambda,
    vectors: ctx.vectors,
    language_mode: input.language_mode,
    languages: input.languages,
    languagesOf: (id) => bookOf(id)?.languages,
  });
  loadBooks([...input.seeds.map((s) => s.id), ...ranked.map((c) => c.id)]);
  const books = bookCache;
  const titleOf = (id: string) => {
    const known = books.get(id)?.title;
    if (known) return known;
    const idx = ctx.graphIndex.indexOf(id);
    return idx >= 0 ? ctx.graphIndex.label(idx) : id;
  };

  const recommendations: Recommendation[] = ranked.map((c, i) => {
    const book = books.get(c.id);
    const via = viaEntries(c.via, ctx.graphIndex);
    const seeds = contributingSeeds(c.seedWeight, params.tau);
    const evidence = findEvidence(ctx.graphIndex, {
      book: c.id,
      seeds: seeds.map((s) => s.id),
      usage,
    });
    return {
      rank: i + 1,
      book: {
        id: c.id,
        title: book?.title ?? ctx.graphIndex.label(ctx.graphIndex.indexOf(c.id)),
        authors: book?.authors ?? [],
        languages: book?.languages ?? [],
        genre: book?.genre ?? "other",
        blurb: book?.blurb ?? "",
      },
      score: c.score,
      raw_score: c.raw_score,
      seeds,
      via,
      paths: evidence.paths,
      claims: evidence.claims,
      explanation: templateExplanation(
        { seeds, via, claims: evidence.claims, paths: evidence.paths, tau: params.tau },
        titleOf,
      ),
    };
  });

  return {
    run: {
      id: runId,
      algo,
      graph_version: ctx.graphIndex.version,
      params: { ...params },
      started_at: new Date(startedAt).toISOString(),
      duration_ms: Math.max(0, now() - startedAt),
      llm: { used: false, model: null, calls: 0 },
    },
    profile: {
      seeds: input.seeds.map((s) => ({ id: s.id, title: books.get(s.id)?.title ?? s.id, rank: s.rank, w: s.w })),
      languages: input.languages,
      language_mode: input.language_mode,
      genres: input.genres,
    },
    recommendations,
    trace,
  };
}
