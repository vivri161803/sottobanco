import type { AlgoRequests } from "../core/protocol";
import type { RunResult, SessionInput } from "../types";
import { WorkerClient } from "../core/workerClient";
import { PIXIE_DEFAULTS } from "../algo/pixie";
import { catalogueStatus, dataUrl } from "./catalogue";

let algo: WorkerClient<AlgoRequests> | null = null;
let initialized: string | null = null;
const runs = new Map<string, RunResult>();
let runCounter = 0;

function algoClient(): WorkerClient<AlgoRequests> {
  algo ??= new WorkerClient<AlgoRequests>(
    new Worker(new URL("../workers/algo.worker.ts", import.meta.url), { type: "module", name: "algo" }),
  );
  return algo;
}

async function ensureInit(version: string) {
  if (initialized === version) return;
  await algoClient().request("init", { version, url: dataUrl(`${version}/snapshot.json.gz`) });
  initialized = version;
}

function nextRunId(): string {
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  runCounter += 1;
  return `run_${stamp}_${String(runCounter).padStart(2, "0")}`;
}

export async function runPixie(input: SessionInput): Promise<RunResult> {
  const version = catalogueStatus().version;
  if (!version) throw new Error("The catalogue is not ready yet.");
  await ensureInit(version);
  const result = await algoClient().request("run", { input, algo: "pixie", params: PIXIE_DEFAULTS, runId: nextRunId() });
  runs.set(result.run.id, result);
  return result;
}

export const getRun = (id: string): RunResult | undefined => runs.get(id);
