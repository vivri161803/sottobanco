import type { Candidate, Claim, GenreId, Path, Recommendation, RunResult, SessionInput, ToGStep } from "../types";
import type { GraphIndex } from "./graphIndex";
import { bridgeType } from "./snapshot";
import { postfilter, type RankedCandidate } from "./postfilter";
import { mmr } from "./mmr";
import {
  buildExplainerViewFor,
  checkAndRewrite,
  parseRecAnswers,
  templateExplanation,
  type ExplainerClient,
} from "./explainer";
import { claimsFromPath, findEvidence } from "./evidence";
import { togRankingMessages } from "./prompts";
import { runPixie, type PixieParams } from "../algo/pixie";
import { TOG_DEFAULTS } from "../algo/tog";
import type { VizVisitEvent } from "./vizEvents";

const MAX_TOG_PATHS_PER_BOOK = 2;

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

export interface TogCloseContext extends PipelineContext {
  llm: ExplainerClient;
  model: string;
  steps?: ToGStep[];
  memory?: string;
  startedAt?: number;
  llmFailed?: boolean;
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

function createBookLoader(fetchBooks: (keys: string[]) => PipelineBook[], graphIndex: GraphIndex) {
  const cache = new Map<string, PipelineBook | undefined>();
  const load = (keys: string[]) => {
    const missing = [...new Set(keys)].filter((k) => !cache.has(k));
    if (missing.length === 0) return;
    const loaded = new Map(fetchBooks(missing).map((b) => [b.id, b]));
    for (const k of missing) cache.set(k, loaded.get(k));
  };
  const get = (key: string): PipelineBook | undefined => {
    if (!cache.has(key)) load([key]);
    return cache.get(key);
  };
  const titleOf = (id: string): string => {
    const known = cache.get(id)?.title;
    if (known) return known;
    const idx = graphIndex.indexOf(id);
    return idx >= 0 ? graphIndex.label(idx) : id;
  };
  return { cache, load, get, titleOf };
}

function buildBookInfo(id: string, book: PipelineBook | undefined, graphIndex: GraphIndex): Recommendation["book"] {
  const idx = graphIndex.indexOf(id);
  return {
    id,
    title: book?.title ?? (idx >= 0 ? graphIndex.label(idx) : id),
    authors: book?.authors ?? [],
    languages: book?.languages ?? [],
    genre: book?.genre ?? "other",
    blurb: book?.blurb ?? "",
  };
}

function buildProfile(input: SessionInput, cache: ReadonlyMap<string, PipelineBook | undefined>): RunResult["profile"] {
  return {
    seeds: input.seeds.map((s) => ({ id: s.id, title: cache.get(s.id)?.title ?? s.id, rank: s.rank, w: s.w })),
    languages: input.languages,
    language_mode: input.language_mode,
    genres: input.genres,
  };
}

function dedupeCandidates(pool: Candidate[]): Candidate[] {
  const best = new Map<string, Candidate>();
  for (const c of pool) {
    const prev = best.get(c.id);
    if (!prev || c.score > prev.score) best.set(c.id, c);
  }
  return [...best.values()];
}

function comparePaths(a: Path, b: Path): number {
  if (b.weight !== a.weight) return b.weight - a.weight;
  if (a.nodes.length !== b.nodes.length) return a.nodes.length - b.nodes.length;
  for (let i = 0; i < a.nodes.length; i++) {
    if (a.nodes[i] !== b.nodes[i]) return a.nodes[i] < b.nodes[i] ? -1 : 1;
  }
  return 0;
}

function togEvidence(rawPaths: Path[], graph: GraphIndex): { paths: Path[]; claims: Claim[] } {
  const paths = [...rawPaths]
    .sort(comparePaths)
    .slice(0, MAX_TOG_PATHS_PER_BOOK)
    .map((p, i) => ({ id: `p${i + 1}`, seed: p.seed, nodes: p.nodes, weight: p.weight }));
  const claims: Claim[] = [];
  for (const path of paths) {
    claims.push(...claimsFromPath(path, graph, `c${claims.length + 1}`));
  }
  return { paths, claims };
}

export async function closeTogRun(
  input: SessionInput,
  pool: Candidate[],
  params: { k: number; lambda: number; tau: number; temp_rank?: number },
  runId: string,
  ctx: TogCloseContext,
): Promise<RunResult> {
  const now = ctx.now ?? (() => Date.now());
  const startedAt = ctx.startedAt ?? now();
  const books = createBookLoader(ctx.books, ctx.graphIndex);
  const seedIds = input.seeds.map((s) => s.id);

  const excluded = new Set(input.exclude);
  const unique = dedupeCandidates(pool).filter((c) => !excluded.has(c.id));

  const hardLangs = input.language_mode === "hard" && input.languages.length > 0 ? new Set(input.languages) : null;
  if (hardLangs && unique.length > 0) books.load(unique.map((c) => c.id));

  const kept = unique
    .filter((c) => {
      if (!hardLangs) return true;
      const langs = books.get(c.id)?.languages;
      return langs !== undefined && langs.some((l) => hardLangs.has(l));
    })
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const k = Math.max(0, params.k);
  const runParams: Record<string, number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === "number") runParams[key] = value;
  }
  const finish = (recommendations: Recommendation[]): RunResult => ({
    run: {
      id: runId,
      algo: "tog",
      graph_version: ctx.graphIndex.version,
      params: runParams,
      started_at: new Date(startedAt).toISOString(),
      duration_ms: Math.max(0, now() - startedAt),
      llm: { used: ctx.llm.calls > 0, model: ctx.llm.calls > 0 ? ctx.model : null, calls: ctx.llm.calls },
    },
    profile: buildProfile(input, books.cache),
    recommendations,
    trace: { kind: "tog", steps: ctx.steps ?? [] },
  });

  if (kept.length === 0 || k === 0) {
    books.load(seedIds);
    return finish([]);
  }

  const maxScore = kept[0].score;
  const normalized: RankedCandidate[] = kept.map((c) => ({
    ...c,
    raw_score: c.score,
    score: maxScore > 0 ? c.score / maxScore : 0,
  }));

  const makeRec = (c: RankedCandidate, rank: number): Recommendation => {
    const via = viaEntries(c.via, ctx.graphIndex);
    const seeds = contributingSeeds(c.seedWeight, params.tau);
    const evidence = togEvidence(c.paths, ctx.graphIndex);
    return {
      rank,
      book: buildBookInfo(c.id, books.get(c.id), ctx.graphIndex),
      score: c.score,
      raw_score: c.raw_score,
      seeds,
      via,
      paths: evidence.paths,
      claims: evidence.claims,
      explanation: templateExplanation(
        { seeds, via, claims: evidence.claims, paths: evidence.paths, tau: params.tau },
        books.titleOf,
      ),
    };
  };

  const asFallback = (rec: Recommendation, rank: number): Recommendation => ({
    ...rec,
    rank,
    explanation: { ...rec.explanation, fallback: true },
  });

  if (ctx.llmFailed) {
    books.load([...seedIds, ...normalized.slice(0, k).map((c) => c.id)]);
    return finish(normalized.slice(0, k).map((c, i) => asFallback(makeRec(c, i + 1), i + 1)));
  }

  const shortlist = mmr(normalized, ctx.vectors ?? (() => undefined), { k: 2 * k, lambda: params.lambda });
  books.load([...seedIds, ...shortlist.map((c) => c.id), ...normalized.slice(0, k).map((c) => c.id)]);

  const shortlistRecs = shortlist.map((c, i) => makeRec(c, i + 1));
  const shortlistById = new Map(shortlistRecs.map((r) => [r.book.id, r]));
  const seedTitles = new Map(input.seeds.map((s) => [s.id, books.titleOf(s.id)]));
  const { books: promptBooks, localOf, candidates } = buildExplainerViewFor(shortlistRecs, seedTitles);
  const messages = togRankingMessages({ intent: input.intent, books: promptBooks, k, memory: ctx.memory });

  let reply: unknown;
  let failed = false;
  try {
    reply = await ctx.llm.chatJson(messages, { candidates, temperature: params.temp_rank ?? TOG_DEFAULTS.temp_rank });
  } catch {
    failed = true;
  }

  if (failed) {
    const fallbackRecs = normalized.slice(0, k).map((c, i) => {
      const base = shortlistById.get(c.id) ?? makeRec(c, i + 1);
      return asFallback(base, i + 1);
    });
    return finish(fallbackRecs);
  }

  const chosen: Recommendation[] = [];
  const chosenIds = new Set<string>();
  for (const answer of parseRecAnswers(reply)) {
    if (chosen.length >= k) break;
    if (chosenIds.has(answer.id)) continue;
    const base = shortlistById.get(answer.id);
    if (!base) continue;
    chosenIds.add(answer.id);
    const rank = chosen.length + 1;
    const explanation = base.claims.length > 0 ? checkAndRewrite(answer, base.book.id, localOf) : null;
    chosen.push(explanation ? { ...base, rank, explanation } : asFallback(base, rank));
  }

  if (chosen.length < k) {
    for (const c of normalized) {
      if (chosen.length >= k) break;
      if (chosenIds.has(c.id)) continue;
      chosenIds.add(c.id);
      const rank = chosen.length + 1;
      const base = shortlistById.get(c.id) ?? makeRec(c, rank);
      chosen.push(asFallback(base, rank));
    }
  }

  return finish(chosen);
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
  const books = createBookLoader(ctx.books, ctx.graphIndex);
  const attributes = (key: string) => {
    const b = books.get(key);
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
    languagesOf: (id) => books.get(id)?.languages,
  });
  books.load([...input.seeds.map((s) => s.id), ...ranked.map((c) => c.id)]);

  const recommendations: Recommendation[] = ranked.map((c, i) => {
    const via = viaEntries(c.via, ctx.graphIndex);
    const seeds = contributingSeeds(c.seedWeight, params.tau);
    const evidence = findEvidence(ctx.graphIndex, {
      book: c.id,
      seeds: seeds.map((s) => s.id),
      usage,
    });
    return {
      rank: i + 1,
      book: buildBookInfo(c.id, books.cache.get(c.id), ctx.graphIndex),
      score: c.score,
      raw_score: c.raw_score,
      seeds,
      via,
      paths: evidence.paths,
      claims: evidence.claims,
      explanation: templateExplanation(
        { seeds, via, claims: evidence.claims, paths: evidence.paths, tau: params.tau },
        books.titleOf,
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
    profile: buildProfile(input, books.cache),
    recommendations,
    trace,
  };
}
