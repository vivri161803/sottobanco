import type { PixieParams } from "../algo/pixie";
import type { WorkerEvent } from "../core/protocol";
import type { EvalResult, TestList } from "./runEval";

export type EvalMethodKey = "pixie" | "pixie_unpruned" | "baseline";

export const EVAL_METHOD_LABELS: Record<EvalMethodKey, string> = {
  pixie: "Pixie",
  pixie_unpruned: "Pixie (no hub cut)",
  baseline: "Baseline",
};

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
}

export type EvalProgress =
  | { stage: "loading"; detail: string }
  | { stage: "running"; done: number; total: number };

export interface EvalRequests {
  run: {
    payload: EvalRunPayload;
    result: EvalResult<EvalMethodKey>;
  };
}

export type EvalWorkerEvent = WorkerEvent<"progress", EvalProgress>;
