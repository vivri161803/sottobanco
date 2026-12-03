import type { RunResult, SessionInput } from "../types";
import { buildSessionInput } from "../core/session";
import { bootstrapCI, hitRate, recallAtK } from "./metrics";
import { splitList } from "./split";

export interface TestList {
  key: string;
  label: string;
  works: readonly string[];
}

export interface EvalCase {
  input: SessionInput;
  targets: string[];
}

export type Method = (input: SessionInput) => string[];

export interface RankedRun {
  ranked: string[];
  citations?: number | null;
}

export type AsyncMethod = (input: SessionInput) => Promise<string[] | RankedRun> | string[] | RankedRun;

export interface MetricSummary {
  mean: number;
  ci: [number, number];
}

export interface MethodResult {
  recall: MetricSummary;
  hit: MetricSummary;
  perList: number[];
  citations?: MetricSummary;
}

export interface EvalResult<K extends string = string> {
  lists: number;
  methods: Record<K, MethodResult>;
}

export interface EvalOptions {
  q: number;
  k: number;
  graphVersion: string;
  seed?: number;
  resamples?: number;
  onProgress?: (done: number, total: number) => void;
}

export interface EvalStats {
  eval_quantitative?: boolean;
}

export interface TogCallEstimate {
  lists: number;
  calls: number;
  tokens: [number, number];
}

export interface EvalReport {
  main: EvalResult;
  all?: EvalResult;
}

export const TOG_EVAL_MAX_LISTS = 50;

const DEFAULT_BOOTSTRAP_SEED = 42;
const DEFAULT_BOOTSTRAP_RESAMPLES = 2000;
const DEFAULT_TOG_BEAM_WIDTH = 3;
const TOG_BASE_CALLS_PER_RUN = 5;
const TOG_TOKENS_PER_CALL_MIN = 3000;
const TOG_TOKENS_PER_CALL_MAX = 6000;

export function togEvalLists<T>(lists: readonly T[], max = TOG_EVAL_MAX_LISTS): T[] {
  return lists.slice(0, Math.max(0, max));
}

export function runCitations(run: Pick<RunResult, "recommendations">): number | null {
  let valid = 0;
  let attempted = 0;
  for (const rec of run.recommendations) {
    if (rec.explanation.source === "llm") {
      valid += 1;
      attempted += 1;
    } else if (rec.explanation.fallback === true) {
      attempted += 1;
    }
  }
  return attempted > 0 ? valid / attempted : null;
}

export function togCallEstimate(
  totalLists: number,
  q: number,
  beamWidth = DEFAULT_TOG_BEAM_WIDTH,
): TogCallEstimate {
  const lists = Math.max(0, Math.min(TOG_EVAL_MAX_LISTS, Math.floor(totalLists)));
  const callsPerRun = TOG_BASE_CALLS_PER_RUN + (q > beamWidth ? 1 : 0);
  const calls = lists * callsPerRun;
  return {
    lists,
    calls,
    tokens: [calls * TOG_TOKENS_PER_CALL_MIN, calls * TOG_TOKENS_PER_CALL_MAX],
  };
}

export function evalCase(list: TestList, q: number, graphVersion: string): EvalCase {
  const { seeds, targets } = splitList(list.works, q);
  const input = buildSessionInput({
    mode: "seeds",
    seeds,
    languages: [],
    language_mode: "soft",
    genres: [],
    exclude: [],
    graph_version: graphVersion,
  });
  return { input, targets };
}

function meanOf(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (const v of values) sum += v;
  return sum / values.length;
}

function summarizeMethod(
  perList: number[],
  seed: number,
  resamples: number,
  citationValues?: readonly number[],
): MethodResult {
  const hits = perList.map((r) => (r > 0 ? 1 : 0));
  const result: MethodResult = {
    recall: {
      mean: meanOf(perList),
      ci: bootstrapCI(perList, seed, resamples),
    },
    hit: {
      mean: hitRate(perList),
      ci: bootstrapCI(hits, seed, resamples),
    },
    perList,
  };
  if (citationValues && citationValues.length > 0) {
    result.citations = {
      mean: meanOf(citationValues),
      ci: bootstrapCI(citationValues, seed, resamples),
    };
  }
  return result;
}

export function evaluate<K extends string>(
  lists: readonly TestList[],
  methods: Record<K, Method>,
  opts: EvalOptions,
): EvalResult<K> {
  const keys = Object.keys(methods) as K[];
  const seed = opts.seed ?? DEFAULT_BOOTSTRAP_SEED;
  const resamples = opts.resamples ?? DEFAULT_BOOTSTRAP_RESAMPLES;
  const perMethod = new Map<K, number[]>();
  for (const key of keys) perMethod.set(key, []);

  for (let i = 0; i < lists.length; i++) {
    const { input, targets } = evalCase(lists[i], opts.q, opts.graphVersion);
    for (const key of keys) {
      const ranked = methods[key](input);
      perMethod.get(key)!.push(recallAtK(ranked, targets, opts.k));
    }
    opts.onProgress?.(i + 1, lists.length);
  }

  const results = {} as Record<K, MethodResult>;
  for (const key of keys) {
    results[key] = summarizeMethod(perMethod.get(key)!, seed, resamples);
  }

  return {
    lists: lists.length,
    methods: results,
  };
}

export async function evaluateAsync<K extends string>(
  lists: readonly TestList[],
  methods: Record<K, Method | AsyncMethod>,
  opts: EvalOptions,
): Promise<EvalResult<K>> {
  const keys = Object.keys(methods) as K[];
  const seed = opts.seed ?? DEFAULT_BOOTSTRAP_SEED;
  const resamples = opts.resamples ?? DEFAULT_BOOTSTRAP_RESAMPLES;
  const perMethod = new Map<K, number[]>();
  const citationsPerMethod = new Map<K, number[]>();
  for (const key of keys) {
    perMethod.set(key, []);
    citationsPerMethod.set(key, []);
  }

  for (let i = 0; i < lists.length; i++) {
    const { input, targets } = evalCase(lists[i], opts.q, opts.graphVersion);
    for (const key of keys) {
      const raw = await methods[key](input);
      const ranked = Array.isArray(raw) ? raw : raw.ranked;
      perMethod.get(key)!.push(recallAtK(ranked, targets, opts.k));
      if (!Array.isArray(raw) && typeof raw.citations === "number" && Number.isFinite(raw.citations)) {
        citationsPerMethod.get(key)!.push(raw.citations);
      }
    }
    opts.onProgress?.(i + 1, lists.length);
  }

  const results = {} as Record<K, MethodResult>;
  for (const key of keys) {
    results[key] = summarizeMethod(
      perMethod.get(key)!,
      seed,
      resamples,
      citationsPerMethod.get(key)!,
    );
  }

  return {
    lists: lists.length,
    methods: results,
  };
}

export function formatMetric(metric: MetricSummary): string {
  return `${metric.mean.toFixed(3)} [${metric.ci[0].toFixed(3)}, ${metric.ci[1].toFixed(3)}]`;
}

export function markdownTable(result: EvalResult, labels: Record<string, string>): string {
  const lines = [
    "| Method | Lists | Recall@10 | Hit rate@10 |",
    "| --- | ---: | --- | --- |",
  ];
  for (const [key, methodResult] of Object.entries(result.methods)) {
    const label = labels[key] ?? key;
    lines.push(
      `| ${label} | ${result.lists} | ${formatMetric(methodResult.recall)} | ${formatMetric(methodResult.hit)} |`,
    );
  }
  return lines.join("\n");
}

export function evalReportMarkdown(report: EvalReport, labels: Record<string, string>): string {
  const lines = [
    "| Method | Lists | Recall@10 | Hit rate@10 | Valid citations |",
    "| --- | ---: | --- | --- | --- |",
  ];
  const appendRows = (result: EvalResult, suffix: string) => {
    for (const [key, methodResult] of Object.entries(result.methods)) {
      const label = `${labels[key] ?? key}${suffix}`;
      const citations = methodResult.citations ? formatMetric(methodResult.citations) : "—";
      lines.push(
        `| ${label} | ${result.lists} | ${formatMetric(methodResult.recall)} | ${formatMetric(methodResult.hit)} | ${citations} |`,
      );
    }
  };
  appendRows(report.main, "");
  if (report.all) {
    appendRows(report.all, " (all lists)");
  }
  return lines.join("\n");
}

export function qualitativeNote(stats: EvalStats | null | undefined): string | null {
  if (stats?.eval_quantitative === false) {
    return "Qualitative evaluation only: too few test lists for quantitative conclusions.";
  }
  return null;
}
