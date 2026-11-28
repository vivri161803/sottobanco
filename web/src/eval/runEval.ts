import type { SessionInput } from "../types";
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

export interface MetricSummary {
  mean: number;
  ci: [number, number];
}

export interface MethodResult {
  recall: MetricSummary;
  hit: MetricSummary;
  perList: number[];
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

const DEFAULT_BOOTSTRAP_SEED = 42;
const DEFAULT_BOOTSTRAP_RESAMPLES = 2000;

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
    const perList = perMethod.get(key)!;
    const hits = perList.map((r) => (r > 0 ? 1 : 0));
    results[key] = {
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

export function qualitativeNote(stats: EvalStats | null | undefined): string | null {
  if (stats?.eval_quantitative === false) {
    return "Qualitative evaluation only: too few test lists for quantitative conclusions.";
  }
  return null;
}
