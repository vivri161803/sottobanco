import type { Candidate, Path, SessionInput } from "../types";
import type { ExplainerClient } from "../core/explainer";
import type { GraphIndex } from "../core/graphIndex";
import { pathText } from "../core/pathText";
import { bridgeType, type BridgeType } from "../core/snapshot";
import {
  togBooksMessages,
  togBridgesMessages,
  togSeedsMessages,
  type TogBookOption,
  type TogBridgeOption,
} from "../core/prompts";

export interface TogParams {
  N: number;
  D: number;
  M: number;
  temp_prune: number;
  temp_rank: number;
  k: number;
  tau: number;
  lambda: number;
}

export const TOG_DEFAULTS: TogParams = {
  N: 3,
  D: 2,
  M: 10,
  temp_prune: 0.4,
  temp_rank: 0,
  k: 10,
  tau: 0.15,
  lambda: 0.7,
};

const BEAM_WIDTH = TOG_DEFAULTS.N;
const MAX_DEPTH = TOG_DEFAULTS.D;
const MAX_BOOKS_PER_BRIDGE = TOG_DEFAULTS.M;
const PRUNE_TEMPERATURE = TOG_DEFAULTS.temp_prune;

const BRIDGES_QUERY = [
  "UNWIND $frontier AS k",
  "MATCH (w:Work {key: k})-[r:WRITTEN_BY|HAS_SUBJECT|IN_LIST]->(b)",
  "RETURN k AS from, type(r) AS rel, b.key AS id, b.label AS label, b.degree AS degree",
].join("\n");

const BRIDGE_CYPHER: Record<BridgeType, { label: string; rel: string }> = {
  author: { label: "Author", rel: "WRITTEN_BY" },
  subject: { label: "Subject", rel: "HAS_SUBJECT" },
  list: { label: "List", rel: "IN_LIST" },
};

export type TogEvent =
  | { kind: "frontier"; hop: number; keys: string[] }
  | { kind: "prune"; hop: number; bridges: string[]; books: string[]; pruned: string[] };

export interface ToGContext {
  graphIndex: GraphIndex;
  query: (cypher: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>[]>;
  llm: ExplainerClient;
  vectors?: (id: string) => ArrayLike<number> | undefined;
  memory?: string;
  emit?: (event: TogEvent) => void;
  onLlmError?: (error: unknown) => void;
}

interface BeamPath {
  seed: string;
  nodes: string[];
  scores: number[];
  score: number;
}

interface ChosenBridge {
  from: string;
  id: string;
  score: number;
}

interface BookRow {
  id: string;
  title: string;
  genre: string;
  languages: string[];
  blurb: string;
}

interface ExpandedEntry {
  beam: BeamPath;
  bridge: ChosenBridge;
  book: BookRow;
}

function booksQueryFor(bridge: string): string | null {
  const kind = bridgeType(bridge);
  if (!kind) return null;
  const { label, rel } = BRIDGE_CYPHER[kind];
  return [
    `MATCH (b:${label} {key: $bridge})<-[:${rel}]-(c:Work)`,
    "WHERE NOT c.key IN $seen",
    "RETURN c.key AS id, c.title AS title, c.genre AS genre, c.languages AS languages, c.blurb AS blurb",
  ].join("\n");
}

function labelOf(graph: GraphIndex, key: string): string {
  const idx = graph.indexOf(key);
  return idx >= 0 ? graph.label(idx) : key;
}

function centroid(
  ids: readonly string[],
  vectorOf?: (id: string) => ArrayLike<number> | undefined,
): Float64Array | null {
  if (!vectorOf) return null;
  let sum: Float64Array | null = null;
  let count = 0;
  for (const id of ids) {
    const vec = vectorOf(id);
    if (!vec || vec.length === 0) continue;
    if (!sum) sum = new Float64Array(vec.length);
    if (vec.length !== sum.length) continue;
    for (let i = 0; i < vec.length; i++) sum[i] += vec[i];
    count++;
  }
  if (!sum || count === 0) return null;
  for (let i = 0; i < sum.length; i++) sum[i] /= count;
  return sum;
}

function cosine(a: ArrayLike<number> | null, b: ArrayLike<number> | undefined): number {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const av = a[i];
    const bv = b[i];
    dot += av * bv;
    na += av * av;
    nb += bv * bv;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / Math.sqrt(na * nb);
}

function positiveNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

export function rescaleScores(scores: ReadonlyMap<string, number>, sent: number): Map<string, number> {
  const out = new Map<string, number>();
  const count = Number.isFinite(sent) && sent > 0 ? sent : 0;
  let sum = 0;
  for (const v of scores.values()) {
    if (Number.isFinite(v) && v > 0) sum += v;
  }
  for (const [k, v] of scores) {
    const clean = Number.isFinite(v) && v > 0 ? v : 0;
    out.set(k, sum > 0 && count > 0 ? (clean / sum) * count : 0);
  }
  return out;
}

export function pathScore(rescaled: readonly number[]): number {
  if (rescaled.length === 0) return 0;
  let logSum = 0;
  for (const s of rescaled) {
    if (!Number.isFinite(s) || s <= 0) return 0;
    logSum += Math.log(s);
  }
  return Math.exp(logSum / rescaled.length);
}

function parseSeedChoice(reply: unknown, validSeeds: readonly string[], count: number): string[] {
  const allowed = new Set(validSeeds);
  const raw = (reply as { seeds?: unknown } | null)?.seeds;
  const chosen: string[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === "string" && allowed.has(item) && !chosen.includes(item)) {
        chosen.push(item);
        if (chosen.length >= count) break;
      }
    }
  }
  return chosen.length > 0 ? chosen : validSeeds.slice(0, count);
}

function parseBridgeChoice(
  reply: unknown,
  validPairs: Map<string, Set<string>>,
  usedBridges: ReadonlySet<string>,
  sent: number,
  beamWidth: number,
): ChosenBridge[] {
  const raw = (reply as { bridges?: unknown } | null)?.bridges;
  if (!Array.isArray(raw)) return [];
  const bestByBridge = new Map<string, ChosenBridge>();
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const rec = item as { from?: unknown; id?: unknown; score?: unknown };
    if (typeof rec.id !== "string" || typeof rec.from !== "string") continue;
    if (usedBridges.has(rec.id)) continue;
    const allowedFrom = validPairs.get(rec.id);
    if (!allowedFrom || !allowedFrom.has(rec.from)) continue;
    const score = positiveNumber(rec.score);
    if (score <= 0) continue;
    const prev = bestByBridge.get(rec.id);
    if (!prev || score > prev.score) {
      bestByBridge.set(rec.id, { from: rec.from, id: rec.id, score });
    }
  }
  const rawScores = new Map<string, number>();
  for (const [id, br] of bestByBridge) rawScores.set(id, br.score);
  const rescaled = rescaleScores(rawScores, sent);
  const chosen: ChosenBridge[] = [];
  for (const [id, br] of bestByBridge) {
    const score = rescaled.get(id) ?? 0;
    if (score <= 0) continue;
    chosen.push({ from: br.from, id: br.id, score });
  }
  return chosen
    .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .slice(0, beamWidth);
}

function parseBookChoice(
  reply: unknown,
  validBooks: ReadonlySet<string>,
  sent: number,
): { scores: Map<string, number>; sufficient: boolean } {
  const obj = (reply ?? {}) as { books?: unknown; sufficient?: unknown };
  const sufficient = obj.sufficient === true;
  const rawScores = new Map<string, number>();
  if (Array.isArray(obj.books)) {
    for (const item of obj.books) {
      if (typeof item !== "object" || item === null) continue;
      const rec = item as { id?: unknown; score?: unknown };
      if (typeof rec.id !== "string" || !validBooks.has(rec.id)) continue;
      const score = positiveNumber(rec.score);
      if (score <= 0) continue;
      const prev = rawScores.get(rec.id) ?? 0;
      if (score > prev) rawScores.set(rec.id, score);
    }
  }
  return { scores: rescaleScores(rawScores, sent), sufficient };
}

function compareBeamPaths(a: BeamPath, b: BeamPath): number {
  if (b.score !== a.score) return b.score - a.score;
  const ak = a.nodes.join("|");
  const bk = b.nodes.join("|");
  return ak < bk ? -1 : ak > bk ? 1 : 0;
}

function toCandidates(pool: Map<string, BeamPath[]>): Candidate[] {
  const out: Candidate[] = [];
  for (const [id, rawPaths] of pool) {
    const sorted = [...rawPaths].filter((p) => p.score > 0).sort(compareBeamPaths);
    const seenNodes = new Set<string>();
    const paths: Path[] = [];
    for (const p of sorted) {
      const key = p.nodes.join("|");
      if (seenNodes.has(key)) continue;
      seenNodes.add(key);
      paths.push({ id: `p${paths.length + 1}`, seed: p.seed, nodes: p.nodes, weight: p.score });
    }
    if (paths.length === 0) continue;
    const seedWeight: Record<string, number> = {};
    const via: Record<string, number> = {};
    for (const p of paths) {
      seedWeight[p.seed] = (seedWeight[p.seed] ?? 0) + p.weight;
      for (const node of p.nodes) {
        if (bridgeType(node) !== null) {
          via[node] = (via[node] ?? 0) + 1;
        }
      }
    }
    out.push({ id, score: paths[0].weight, seedWeight, via, paths });
  }
  out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return out;
}

export async function runTog(input: SessionInput, ctx: ToGContext): Promise<Candidate[]> {
  const seedIds = input.seeds.map((s) => s.id);
  if (seedIds.length === 0) return [];

  const seen = new Set<string>([...input.exclude, ...seedIds]);
  const usedBridges = new Set<string>();
  const refVector =
    input.mode === "taste" && input.query_vector && input.query_vector.length > 0
      ? input.query_vector
      : centroid(seedIds, ctx.vectors);

  let startingSeeds: string[];
  if (seedIds.length > BEAM_WIDTH) {
    const messages = togSeedsMessages({
      intent: input.intent,
      seeds: seedIds.map((id) => ({ id, title: labelOf(ctx.graphIndex, id) })),
      count: BEAM_WIDTH,
    });
    let reply: unknown;
    try {
      reply = await ctx.llm.chatJson(messages, { candidates: seedIds, temperature: PRUNE_TEMPERATURE });
    } catch (error) {
      ctx.onLlmError?.(error);
      return [];
    }
    startingSeeds = parseSeedChoice(reply, seedIds, BEAM_WIDTH);
  } else {
    startingSeeds = seedIds;
  }

  let beams: BeamPath[] = startingSeeds.map((seed) => ({ seed, nodes: [seed], scores: [], score: 1 }));
  const pool = new Map<string, BeamPath[]>();

  for (let hop = 1; hop <= MAX_DEPTH; hop++) {
    const beamByEnd = new Map<string, BeamPath>();
    for (const beam of beams) {
      const end = beam.nodes[beam.nodes.length - 1];
      if (!beamByEnd.has(end)) beamByEnd.set(end, beam);
    }
    const frontier = [...beamByEnd.keys()];
    if (frontier.length === 0) break;

    ctx.emit?.({ kind: "frontier", hop, keys: frontier });

    const rawBridges = await ctx.query(BRIDGES_QUERY, { frontier });
    const bridgeOptions: TogBridgeOption[] = [];
    const validPairs = new Map<string, Set<string>>();
    const seenPairs = new Set<string>();

    for (const row of rawBridges) {
      const from = typeof row.from === "string" ? row.from : "";
      const id = typeof row.id === "string" ? row.id : "";
      if (!from || !id || !beamByEnd.has(from) || usedBridges.has(id) || bridgeType(id) === null) continue;
      const pairKey = `${from}|${id}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);
      let fromSet = validPairs.get(id);
      if (!fromSet) {
        fromSet = new Set();
        validPairs.set(id, fromSet);
      }
      fromSet.add(from);
      bridgeOptions.push({
        from,
        rel: typeof row.rel === "string" ? row.rel : "",
        id,
        label: typeof row.label === "string" ? row.label : labelOf(ctx.graphIndex, id),
        degree: typeof row.degree === "number" ? row.degree : 0,
      });
    }

    if (validPairs.size === 0) {
      ctx.emit?.({ kind: "prune", hop, bridges: [], books: [], pruned: [] });
      break;
    }

    const currentPathTexts = frontier.map((from, i) => {
      const beam = beamByEnd.get(from)!;
      return {
        from,
        text: pathText({ id: `b${i + 1}`, seed: beam.seed, nodes: beam.nodes, weight: beam.score }, ctx.graphIndex),
      };
    });

    const bridgeIds = [...validPairs.keys()];
    const bridgeMessages = togBridgesMessages({
      intent: input.intent,
      paths: currentPathTexts,
      bridges: bridgeOptions,
      beamWidth: BEAM_WIDTH,
      memory: ctx.memory,
    });
    let bridgeReply: unknown;
    try {
      bridgeReply = await ctx.llm.chatJson(bridgeMessages, {
        candidates: [...bridgeIds, ...frontier],
        temperature: PRUNE_TEMPERATURE,
      });
    } catch (error) {
      ctx.onLlmError?.(error);
      ctx.emit?.({ kind: "prune", hop, bridges: [], books: [], pruned: [] });
      break;
    }
    const chosenBridges = parseBridgeChoice(bridgeReply, validPairs, usedBridges, bridgeIds.length, BEAM_WIDTH);
    if (chosenBridges.length === 0) {
      ctx.emit?.({ kind: "prune", hop, bridges: [], books: [], pruned: bridgeIds });
      break;
    }

    const chosenBridgeIds = chosenBridges.map((b) => b.id);
    const chosenBridgeSet = new Set(chosenBridgeIds);
    const prunedBridgeIds = bridgeIds.filter((id) => !chosenBridgeSet.has(id));

    for (const br of chosenBridges) usedBridges.add(br.id);

    const expanded: ExpandedEntry[] = [];
    const bookOptions: TogBookOption[] = [];
    const candidateBookIds: string[] = [];
    const candidateBookSet = new Set<string>();
    const branchPathTexts: { from: string; bridge: string; text: string }[] = [];

    for (let i = 0; i < chosenBridges.length; i++) {
      const br = chosenBridges[i];
      const beam = beamByEnd.get(br.from)!;
      const cypher = booksQueryFor(br.id);
      if (!cypher) continue;
      const rawBooks = await ctx.query(cypher, { bridge: br.id, seen: [...seen] });
      const uniqueRows = new Map<string, BookRow>();
      for (const row of rawBooks) {
        const id = typeof row.id === "string" ? row.id : "";
        if (!id || seen.has(id) || uniqueRows.has(id)) continue;
        uniqueRows.set(id, {
          id,
          title: typeof row.title === "string" ? row.title : labelOf(ctx.graphIndex, id),
          genre: typeof row.genre === "string" ? row.genre : "other",
          languages: Array.isArray(row.languages) ? row.languages.map(String) : [],
          blurb: typeof row.blurb === "string" ? row.blurb : "",
        });
      }
      const ranked = [...uniqueRows.values()]
        .map((book) => ({ book, sim: cosine(refVector, ctx.vectors?.(book.id)) }))
        .sort((a, b) => b.sim - a.sim || (a.book.id < b.book.id ? -1 : a.book.id > b.book.id ? 1 : 0))
        .slice(0, MAX_BOOKS_PER_BRIDGE);

      if (ranked.length === 0) continue;

      branchPathTexts.push({
        from: br.from,
        bridge: br.id,
        text: pathText(
          {
            id: `br${i + 1}`,
            seed: beam.seed,
            nodes: [...beam.nodes, br.id],
            weight: pathScore([...beam.scores, br.score]),
          },
          ctx.graphIndex,
        ),
      });

      for (const { book } of ranked) {
        expanded.push({ beam, bridge: br, book });
        bookOptions.push({ ...book, from: br.from, bridge: br.id });
        if (!candidateBookSet.has(book.id)) {
          candidateBookSet.add(book.id);
          candidateBookIds.push(book.id);
        }
      }
    }

    if (candidateBookIds.length === 0) {
      ctx.emit?.({ kind: "prune", hop, bridges: chosenBridgeIds, books: [], pruned: prunedBridgeIds });
      break;
    }

    for (const id of candidateBookIds) seen.add(id);

    const bookMessages = togBooksMessages({
      intent: input.intent,
      paths: branchPathTexts,
      books: bookOptions,
      beamWidth: BEAM_WIDTH,
    });
    let bookReply: unknown;
    try {
      bookReply = await ctx.llm.chatJson(bookMessages, {
        candidates: candidateBookIds,
        temperature: PRUNE_TEMPERATURE,
      });
    } catch (error) {
      ctx.onLlmError?.(error);
      ctx.emit?.({ kind: "prune", hop, bridges: chosenBridgeIds, books: [], pruned: prunedBridgeIds });
      break;
    }
    const { scores: bookScores, sufficient } = parseBookChoice(bookReply, candidateBookSet, candidateBookIds.length);

    const nextPaths: BeamPath[] = [];
    for (const entry of expanded) {
      const bScore = bookScores.get(entry.book.id) ?? 0;
      const scores = [...entry.beam.scores, entry.bridge.score, bScore];
      const score = pathScore(scores);
      if (score <= 0) continue;
      const path: BeamPath = {
        seed: entry.beam.seed,
        nodes: [...entry.beam.nodes, entry.bridge.id, entry.book.id],
        scores,
        score,
      };
      nextPaths.push(path);
      const list = pool.get(entry.book.id);
      if (list) list.push(path);
      else pool.set(entry.book.id, [path]);
    }

    const chosenBookIds = [...bookScores.keys()];
    const chosenBookSet = new Set(chosenBookIds);
    const pruned = [
      ...prunedBridgeIds,
      ...candidateBookIds.filter((id) => !chosenBookSet.has(id)),
    ];
    ctx.emit?.({ kind: "prune", hop, bridges: chosenBridgeIds, books: chosenBookIds, pruned });

    nextPaths.sort(compareBeamPaths);
    beams = nextPaths.slice(0, BEAM_WIDTH);

    if (sufficient || beams.length === 0) break;
  }

  return toCandidates(pool);
}
