import { PIXIE_DEFAULTS } from "../algo/pixie";
import { buildExplainerView } from "../core/explainer";
import { buildGraphIndex } from "../core/graphIndex";
import { LLM_MAX_TOKENS, LLM_TIMEOUT_MS, type LlmMessage, type WebLlmEngine } from "../core/llm";
import { runPipeline, type PipelineBook } from "../core/pipeline";
import { pixieExplainerMessages } from "../core/prompts";
import { mulberry32 } from "../core/rng";
import type { Snapshot } from "../core/snapshot";
import type { GenreId, SessionInput } from "../types";

export const WEBLLM_CANDIDATES = [
  "SmolLM2-135M-Instruct-q0f16-MLC",
  "SmolLM2-360M-Instruct-q4f16_1-MLC",
  "Qwen2.5-0.5B-Instruct-q4f16_1-MLC",
  "Llama-3.2-1B-Instruct-q4f16_1-MLC",
  "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
] as const;

export const CHECK_RUNS = 20;
export const CHECK_THRESHOLD = 19;

const SEEDS_PER_CASE = 3;
const DEFAULT_SEED = 42;

export interface ModelCheckResult {
  model: string;
  valid: number;
  total: number;
  ms: number;
}

function pickDistinct(keys: readonly string[], n: number, rand: () => number): string[] {
  const chosen: string[] = [];
  const used = new Set<number>();
  const target = Math.min(n, keys.length);
  while (chosen.length < target) {
    const idx = Math.floor(rand() * keys.length);
    if (used.has(idx)) continue;
    used.add(idx);
    chosen.push(keys[idx]);
  }
  return chosen;
}

export function checkPrompts(snapshot: Snapshot, count = CHECK_RUNS, seed = DEFAULT_SEED): LlmMessage[][] {
  if (count <= 0 || snapshot.works.length === 0) return [];
  const graphIndex = buildGraphIndex(snapshot);
  const workKeys: string[] = [];
  const bookMap = new Map<string, PipelineBook>();
  for (const w of snapshot.works) {
    workKeys.push(w.key);
    bookMap.set(w.key, {
      id: w.key,
      title: w.title,
      authors: w.authors,
      languages: w.languages,
      genre: w.genre as GenreId,
      blurb: w.blurb,
    });
  }
  const books = (keys: string[]) => keys.flatMap((k) => bookMap.get(k) ?? []);
  const rand = mulberry32(seed);
  const sets: LlmMessage[][] = [];
  const maxAttempts = Math.max(count * 10, 100);
  let attempts = 0;

  while (sets.length < count && attempts < maxAttempts) {
    attempts++;
    const picked = pickDistinct(workKeys, SEEDS_PER_CASE, rand);
    const sum = (picked.length * (picked.length + 1)) / 2;
    const input: SessionInput = {
      mode: "seeds",
      seeds: picked.map((id, i) => ({ id, rank: i + 1, w: (picked.length - i) / sum })),
      languages: [],
      language_mode: "soft",
      genres: [],
      exclude: picked,
      intent: "",
      graph_version: graphIndex.version,
    };
    const result = runPipeline(input, "pixie", PIXIE_DEFAULTS, `webllm_check_${attempts}`, {
      graphIndex,
      books,
      now: () => 0,
    });
    const { books: viewBooks } = buildExplainerView(result);
    if (viewBooks.length === 0) continue;
    sets.push(pixieExplainerMessages(viewBooks));
  }
  return sets;
}

export function isValidExplainerReply(content: string | null): boolean {
  if (typeof content !== "string") return false;
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return false;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return false;
  const rec = (parsed as { rec?: unknown }).rec;
  if (!Array.isArray(rec)) return false;
  return rec.every((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const entry = item as { id?: unknown; text?: unknown; cited?: unknown };
    return (
      typeof entry.id === "string" &&
      typeof entry.text === "string" &&
      Array.isArray(entry.cited) &&
      entry.cited.every((c) => typeof c === "string")
    );
  });
}

export async function checkModel(
  model: string,
  engine: WebLlmEngine,
  prompts: readonly LlmMessage[][],
  now: () => number = () => Date.now(),
  onProgress?: (done: number, total: number, valid: number) => void,
  timeoutMs = LLM_TIMEOUT_MS,
): Promise<ModelCheckResult> {
  let valid = 0;
  let totalMs = 0;
  for (let i = 0; i < prompts.length; i++) {
    const started = now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        engine.interruptGenerate?.();
        reject(new Error("Timed out."));
      }, timeoutMs);
    });
    try {
      const pending = engine.chat.completions.create({
        messages: prompts[i],
        temperature: 0,
        max_tokens: LLM_MAX_TOKENS,
        response_format: { type: "json_object" },
      });
      pending.catch(() => undefined);
      const reply = await Promise.race([pending, timeout]);
      const content = reply.choices?.[0]?.message?.content ?? null;
      if (isValidExplainerReply(content)) valid++;
    } catch {
    } finally {
      clearTimeout(timer);
    }
    totalMs += Math.max(0, now() - started);
    onProgress?.(i + 1, prompts.length, valid);
  }
  const total = prompts.length;
  return {
    model,
    valid,
    total,
    ms: total > 0 ? totalMs / total : 0,
  };
}

export function pickModel(
  results: readonly Pick<ModelCheckResult, "model" | "valid">[],
  threshold = CHECK_THRESHOLD,
): string | null {
  return results.find((r) => r.valid >= threshold)?.model ?? null;
}
