import type { AlgoRequests } from "../core/protocol";
import type { RunResult, SessionInput } from "../types";
import { WorkerClient } from "../core/workerClient";
import { PIXIE_DEFAULTS } from "../algo/pixie";
import { catalogueStatus, dataUrl } from "./catalogue";
import { MAX_GRAPH_BOOKS } from "../core/neighborhood";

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

type Neighborhood = AlgoRequests["neighborhood"]["result"];

export interface PendingRun {
  id: string;
  input: SessionInput;
  graph: Promise<Neighborhood>;
  result: Promise<RunResult>;
}

const pending = new Map<string, PendingRun>();

export function startPixie(input: SessionInput): PendingRun {
  const version = catalogueStatus().version;
  if (!version) throw new Error("The catalogue is not ready yet.");
  const id = nextRunId();
  const seeds = input.seeds.map((s) => s.id);
  const ready = ensureInit(version);
  const graph = ready.then(() => algoClient().request("neighborhood", { seeds, extra: [], limit: MAX_GRAPH_BOOKS }));
  const result = graph
    .catch(() => undefined)
    .then(() => algoClient().request("run", { input, algo: "pixie", params: PIXIE_DEFAULTS, runId: id }))
    .then((run) => {
      runs.set(run.run.id, run);
      return run;
    })
    .finally(() => pending.delete(id));
  const entry = { id, input, graph, result };
  pending.set(id, entry);
  return entry;
}

export async function graphNeighborhood(seeds: string[], extra: string[], bridges: string[] = []): Promise<Neighborhood> {
  const version = catalogueStatus().version;
  if (!version) throw new Error("The catalogue is not ready yet.");
  await ensureInit(version);
  return algoClient().request("neighborhood", { seeds, extra, limit: MAX_GRAPH_BOOKS, bridges });
}

export const getRun = (id: string): RunResult | undefined => runs.get(id);
export const getPendingRun = (id: string): PendingRun | undefined => pending.get(id);
