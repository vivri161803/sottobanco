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
  chatJson(messages: LlmMessage[], opts?: { candidates?: readonly string[] }): Promise<unknown>;
  readonly calls: number;
}

interface LlmAnswer {
  id: string;
  text: string;
  cited: string[];
}

function answersOf(reply: unknown): Map<string, LlmAnswer> {
  const out = new Map<string, LlmAnswer>();
  const list = (reply as { rec?: unknown } | null)?.rec;
  if (!Array.isArray(list)) return out;
  for (const item of list) {
    const { id, text, cited } = (item ?? {}) as { id?: unknown; text?: unknown; cited?: unknown };
    if (typeof id !== "string" || typeof text !== "string") continue;
    out.set(id, { id, text, cited: Array.isArray(cited) ? cited.filter((c): c is string => typeof c === "string") : [] });
  }
  return out;
}

export interface ExplainerView {
  books: ExplainerBook[];
  localOf: Map<string, { book: string; local: string }>;
  candidates: string[];
}

export function buildExplainerView(result: RunResult): ExplainerView {
  const sent = result.recommendations.filter((rec) => rec.claims.length > 0);
  const seedTitles = new Map(result.profile.seeds.map((seed) => [seed.id, seed.title]));
  const localOf = new Map<string, { book: string; local: string }>();
  const books: ExplainerBook[] = sent.map((rec) => ({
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
      recommendations: result.recommendations.map((rec) =>
        rec.claims.length > 0 ? { ...rec, explanation: { ...rec.explanation, fallback: true } } : rec),
    };
  }
  const toLocal = (bookId: string, id: string) => {
    const hit = localOf.get(id);
    return hit && hit.book === bookId ? hit.local : id;
  };
  return {
    ...result,
    run: { ...result.run, llm: { used: true, model, calls: client.calls } },
    recommendations: result.recommendations.map((rec) => {
      const answer = answers.get(rec.book.id);
      if (!answer || rec.claims.length === 0) return rec;
      const text = answer.text.replace(/\[([^\]]+)\]/g, (_, ids: string) =>
        ids.split(/[\s,;]+/).filter(Boolean).map((id) => `[${toLocal(rec.book.id, id)}]`).join(""));
      const explanation: Explanation = { source: "llm", text, cited: answer.cited.map((id) => toLocal(rec.book.id, id)) };
      return { ...rec, explanation };
    }),
  };
}
