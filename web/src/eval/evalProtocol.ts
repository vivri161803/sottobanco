import type { PixieParams } from "../algo/pixie";
import type { TogParams } from "../algo/tog";
import type { LlmSettings } from "../core/llm";
import type { WorkerEvent } from "../core/protocol";
import type { EvalResult, TestList } from "./runEval";

export type EvalMethodKey = "pixie" | "pixie_unpruned" | "baseline";
export type TogEvalMethodKey = "pixie" | "tog" | "baseline";
export type AnyEvalMethodKey = EvalMethodKey | TogEvalMethodKey;

export const EVAL_METHOD_LABELS: Record<AnyEvalMethodKey, string> = {
  pixie: "Pixie",
  pixie_unpruned: "Pixie (no hub cut)",
  tog: "ToG",
  baseline: "Baseline",
};

export interface EvalTogConfig {
  llm: LlmSettings;
  params: TogParams;
}

export interface EvalRunPayload {
  version: string;
  evalUrl: string;
  unprunedUrl: string;
  snapshotUrl: string;
  lists: TestList[];
  q: number;
  params: PixieParams;
  seed?: number;
  resamples?: number;
  tog?: EvalTogConfig;
}

export interface EvalRunResult {
  all: EvalResult<EvalMethodKey>;
  main?: EvalResult<TogEvalMethodKey>;
}

export type EvalProgress =
  | { stage: "loading"; detail: string }
  | { stage: "running"; done: number; total: number; phase?: "all" | "tog" };

export interface EvalRequests {
  run: {
    payload: EvalRunPayload;
    result: EvalRunResult;
  };
}

export type EvalWorkerEvent = WorkerEvent<"progress", EvalProgress>;
