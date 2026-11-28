import type { Claim, Explanation, Path, Recommendation, RunResult } from "../types";
import type { LlmMessage } from "./llm";
import { pixieExplainerMessages, type ExplainerBook } from "./prompts";

export interface TemplateExplanationInput {
  seeds: { id: string; share: number }[];
  via: Recommendation["via"];
  claims: Claim[];
  paths: Path[];
  tau: number;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function topBridgeLabel(via: Recommendation["via"]): string {
  if (via.length === 0) return "the catalogue";
  const best = via.reduce((acc, cur) => (cur.count > acc.count ? cur : acc), via[0]);
  return best.label;
}

function strongestClaim(claims: Claim[], paths: Path[]): Claim {
  const weights = new Map(paths.map((p) => [p.id, p.weight]));
  let best = claims[0];
  let bestWeight = weights.get(best.path) ?? -Infinity;
  for (let i = 1; i < claims.length; i++) {
    const w = weights.get(claims[i].path) ?? -Infinity;
    if (w > bestWeight) {
      best = claims[i];
      bestWeight = w;
    }
  }
  return best;
}

export function templateExplanation(
  input: TemplateExplanationInput,
  titleOf: (seedId: string) => string,
): Explanation {
  if (input.claims.length === 0 || input.seeds.length === 0) {
    return {
      source: "template",
      text: `Close to the books you chose, through ${topBridgeLabel(input.via)}.`,
      cited: [],
    };
  }
  const above = input.seeds.filter((s) => s.share >= input.tau);
  const chosen = above.length > 0
    ? above
    : [input.seeds.reduce((acc, cur) => (cur.share > acc.share ? cur : acc), input.seeds[0])];
  const claim = strongestClaim(input.claims, input.paths);
  const who = joinNames(chosen.map((s) => titleOf(s.id)));
  return {
    source: "template",
    text: `Because you chose ${who}: ${claim.hint}.`,
    cited: [claim.id],
  };
}

export interface ExplainerClient {
  chatJson(messages: LlmMessage[], opts?: { candidates?: readonly string[]; temperature?: number }): Promise<unknown>;
  readonly calls: number;
}

export interface LlmAnswer {
  id: string;
  text: string;
  cited: unknown;
}

const BRACKET = /\[([^\]]*)\]/g;
const BOUNDARY_REFS = /([.!?])((?:\s*\[[^\]]*\])+)/g;
const SENTENCE_SPLIT = /(?<=[.!?])\s+/;

export function parseRecAnswers(reply: unknown): LlmAnswer[] {
  const out: LlmAnswer[] = [];
  const list = (reply as { rec?: unknown } | null)?.rec;
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    const { id, text, cited } = (item ?? {}) as { id?: unknown; text?: unknown; cited?: unknown };
    if (typeof id !== "string" || typeof text !== "string") continue;
    out.push({ id, text, cited });
  }
  return out;
}

function answersOf(reply: unknown): Map<string, LlmAnswer> {
  const out = new Map<string, LlmAnswer>();
  for (const answer of parseRecAnswers(reply)) out.set(answer.id, answer);
  return out;
}

function localIdOf(
  localOf: Map<string, { book: string; local: string }>,
  bookId: string,
  id: string,
): string | null {
  const hit = localOf.get(id);
  return hit && hit.book === bookId ? hit.local : null;
}

export function checkAndRewrite(
  answer: LlmAnswer,
  bookId: string,
  localOf: Map<string, { book: string; local: string }>,
): Explanation | null {
  if (answer.cited !== undefined && !Array.isArray(answer.cited)) return null;
  const cited: string[] = [];
  for (const raw of answer.cited ?? []) {
    if (typeof raw !== "string") return null;
    const local = localIdOf(localOf, bookId, raw);
    if (!local) return null;
    cited.push(local);
  }
  const trimmed = answer.text.trim();
  if (!trimmed) return null;
  const sentences = trimmed.replace(BOUNDARY_REFS, "$2$1").split(SENTENCE_SPLIT).filter(Boolean);
  if (sentences.length === 0) return null;
  for (const sentence of sentences) {
    let count = 0;
    for (const match of sentence.matchAll(BRACKET)) {
      const ids = match[1].split(/[\s,;]+/).filter(Boolean);
      if (ids.length === 0) return null;
      for (const id of ids) {
        if (!localIdOf(localOf, bookId, id)) return null;
        count++;
      }
    }
    if (count === 0) return null;
  }
  const text = answer.text.replace(BRACKET, (_, ids: string) =>
    ids.split(/[\s,;]+/).filter(Boolean).map((id) => `[${localIdOf(localOf, bookId, id)!}]`).join(""));
  return { source: "llm", text, cited };
}

export interface ExplainerView {
  books: ExplainerBook[];
  localOf: Map<string, { book: string; local: string }>;
  candidates: string[];
}

export function buildExplainerViewFor(
  recommendations: readonly Recommendation[],
  seedTitles: ReadonlyMap<string, string>,
): ExplainerView {
  const localOf = new Map<string, { book: string; local: string }>();
  const books: ExplainerBook[] = recommendations.map((rec) => ({
    id: rec.book.id,
    title: rec.book.title,
    authors: rec.book.authors,
    blurb: rec.book.blurb,
    seeds: rec.seeds.map((seed) => ({ title: seedTitles.get(seed.id) ?? seed.id, share: seed.share })),
    claims: rec.claims.map((claim, i) => {
      const id = `r${rec.rank}c${i + 1}`;
      localOf.set(id, { book: rec.book.id, local: claim.id });
      return { id, hint: claim.hint };
    }),
  }));
  const candidates = [...books.map((book) => book.id), ...localOf.keys()];
  return { books, localOf, candidates };
}

export function buildExplainerView(result: RunResult): ExplainerView {
  const sent = result.recommendations.filter((rec) => rec.claims.length > 0);
  const seedTitles = new Map(result.profile.seeds.map((seed) => [seed.id, seed.title]));
  return buildExplainerViewFor(sent, seedTitles);
}

const withFallback = (rec: Recommendation): Recommendation => ({
  ...rec,
  explanation: { ...rec.explanation, fallback: true },
});

export async function explainWithLlm(result: RunResult, client: ExplainerClient, model: string): Promise<RunResult> {
  const { books, localOf, candidates } = buildExplainerView(result);
  if (books.length === 0) return result;
  let answers: Map<string, LlmAnswer>;
  try {
    answers = answersOf(await client.chatJson(pixieExplainerMessages(books), { candidates }));
  } catch {
    return {
      ...result,
      run: { ...result.run, llm: { used: true, model, calls: client.calls } },
      recommendations: result.recommendations.map((rec) => (rec.claims.length > 0 ? withFallback(rec) : rec)),
    };
  }
  return {
    ...result,
    run: { ...result.run, llm: { used: true, model, calls: client.calls } },
    recommendations: result.recommendations.map((rec) => {
      const answer = answers.get(rec.book.id);
      if (!answer || rec.claims.length === 0) return rec;
      const explanation = checkAndRewrite(answer, rec.book.id, localOf);
      return explanation ? { ...rec, explanation } : withFallback(rec);
    }),
  };
}
