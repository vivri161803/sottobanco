import { state } from "./state";
import type { AlgoEvent, AlgoRequests } from "../core/protocol";
import type { RunResult, SessionInput } from "../types";
import { WorkerClient } from "../core/workerClient";
import { relateClient } from "../core/relateClient";
import { forwardRelateQuery } from "../core/algoQuery";
import { PIXIE_DEFAULTS } from "../algo/pixie";
import { TOG_DEFAULTS } from "../algo/tog";
import { catalogueStatus, dataUrl } from "./catalogue";
import { MAX_GRAPH_BOOKS } from "../core/neighborhood";
import type { VizVisit } from "../core/vizEvents";
import { pixieForEmptyTog } from "./togSession";
import { createTogSteps, type TogStepsTracker, type TogStepView } from "./togSteps";
import { runBoth } from "./runBoth";

let algo: WorkerClient<AlgoRequests> | null = null;
let initialized: string | null = null;
const runs = new Map<string, RunResult>();
const runsByInput = new Map<string, RunResult[]>();
const fallbackPixieByRun = new Map<string, RunResult>();
const visitsByRun = new Map<string, VizVisit[]>();
const togStepsByRun = new Map<string, TogStepsTracker>();
const togListeners = new Set<(runId: string) => void>();
let activeTogRunId: string | null = null;
let runCounter = 0;

function inputKey(input: SessionInput): string {
  return JSON.stringify({
    mode: input.mode,
    query: input.query ?? "",
    seeds: input.seeds,
    languages: input.languages,
    language_mode: input.language_mode,
    genres: input.genres,
    exclude: input.exclude,
    graph_version: input.graph_version,
  });
}

function recordRun(input: SessionInput, run: RunResult): void {
  runs.set(run.run.id, run);
  const key = inputKey(input);
  const list = runsByInput.get(key);
  if (list) list.push(run);
  else runsByInput.set(key, [run]);
}

function algoClient(): WorkerClient<AlgoRequests> {
  if (!algo) {
    const worker = new Worker(new URL("../workers/algo.worker.ts", import.meta.url), { type: "module", name: "algo" });
    algo = new WorkerClient<AlgoRequests>(worker);
    algo.onEvent((event) => {
      if (event.type === "relateQuery" && activeTogRunId) {
        const tracker = togStepsByRun.get(activeTogRunId);
        const cypher = (event.payload as { cypher?: unknown } | null)?.cypher;
        if (tracker && typeof cypher === "string") {
          tracker.query(cypher);
          for (const listener of togListeners) listener(activeTogRunId);
        }
      }
      if (forwardRelateQuery(event, relateClient(), (msg) => worker.postMessage(msg))) return;
      const msg = event as AlgoEvent;
      if (msg.type === "visit") {
        const list = visitsByRun.get(msg.payload.runId);
        if (list) list.push({ keys: msg.payload.keys, edges: msg.payload.edges });
        else visitsByRun.set(msg.payload.runId, [{ keys: msg.payload.keys, edges: msg.payload.edges }]);
      } else if (msg.type === "frontier" || msg.type === "prune") {
        const { runId, ...rest } = msg.payload;
        if (msg.type === "frontier") activeTogRunId = runId;
        const tracker = togStepsByRun.get(runId);
        if (!tracker) return;
        tracker.event({ kind: msg.type, ...rest });
        for (const listener of togListeners) listener(runId);
      } else if (msg.type === "done") {
        if (activeTogRunId === msg.payload.runId) activeTogRunId = null;
      }
    });
  }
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
  algo: "pixie" | "tog";
  input: SessionInput;
  graph: Promise<Neighborhood>;
  result: Promise<RunResult>;
  explainer: "template" | "llm";
}

const pending = new Map<string, PendingRun>();

export function startPixie(input: SessionInput, explainer: "template" | "llm" = "template"): PendingRun {
  const version = catalogueStatus().version;
  if (!version) throw new Error("The catalogue is not ready yet.");
  const id = nextRunId();
  visitsByRun.set(id, []);
  const seeds = input.seeds.map((s) => s.id);
  const ready = ensureInit(version);
  const graph = ready.then(() => algoClient().request("neighborhood", { seeds, extra: [], limit: MAX_GRAPH_BOOKS }));
  const result = graph
    .catch(() => undefined)
    .then(() => algoClient().request("run", { input, algo: "pixie", params: PIXIE_DEFAULTS, runId: id, llm: explainer === "llm" ? state.llm : null }))
    .then((run) => {
      recordRun(input, run);
      return run;
    })
    .finally(() => pending.delete(id));
  const entry: PendingRun = { id, algo: "pixie", input, graph, result, explainer };
  pending.set(id, entry);
  return entry;
}

export function startTog(input: SessionInput): PendingRun {
  const version = catalogueStatus().version;
  if (!version) throw new Error("The catalogue is not ready yet.");
  const id = nextRunId();
  togStepsByRun.set(id, createTogSteps());
  const seeds = input.seeds.map((s) => s.id);
  const ready = ensureInit(version);
  const graph = ready.then(() => algoClient().request("neighborhood", { seeds, extra: [], limit: MAX_GRAPH_BOOKS }));
  const result = graph
    .catch(() => undefined)
    .then(() => algoClient().request("run", { input, algo: "tog", params: TOG_DEFAULTS, runId: id, llm: state.llm }))
    .then(async (run) => {
      recordRun(input, run);
      try {
        const fallback = await pixieForEmptyTog(
          run,
          input,
          runsByInput.get(inputKey(input)) ?? [],
          (sameInput) => startPixie(sameInput).result,
        );
        if (fallback) fallbackPixieByRun.set(run.run.id, fallback);
      } catch {
      }
      return run;
    })
    .finally(() => pending.delete(id));
  const entry: PendingRun = { id, algo: "tog", input, graph, result, explainer: "llm" };
  pending.set(id, entry);
  return entry;
}

export async function readyAlgoClient(): Promise<WorkerClient<AlgoRequests>> {
  const version = catalogueStatus().version;
  if (!version) throw new Error("The catalogue is not ready yet.");
  await ensureInit(version);
  return algoClient();
}

export async function graphNeighborhood(seeds: string[], extra: string[], bridges: string[] = []): Promise<Neighborhood> {
  const version = catalogueStatus().version;
  if (!version) throw new Error("The catalogue is not ready yet.");
  await ensureInit(version);
  return algoClient().request("neighborhood", { seeds, extra, limit: MAX_GRAPH_BOOKS, bridges });
}

export function startBoth(input: SessionInput, explainer: "template" | "llm" = "template"): { pixie: PendingRun; tog: Promise<PendingRun> } {
  let first: PendingRun | null = null;
  const both = runBoth(input, {
    startPixie: (same) => {
      first = startPixie(same, explainer);
      return first;
    },
    startTog,
  });
  togPartner.set(first!.id, both.tog);
  void both.tog.then((tog) => pixiePartner.set(tog.id, first!.id), () => undefined);
  return { pixie: first!, tog: both.tog };
}

const togPartner = new Map<string, Promise<PendingRun>>();
const pixiePartner = new Map<string, string>();

export const getRun = (id: string): RunResult | undefined => runs.get(id);
export const getTogPartner = (pixieRunId: string): Promise<PendingRun> | undefined => togPartner.get(pixieRunId);
export const getPixiePartner = (togRunId: string): string | undefined => pixiePartner.get(togRunId);
export const getTogSteps = (id: string): TogStepView[] => togStepsByRun.get(id)?.views() ?? [];
export function onTogSteps(listener: (runId: string) => void): () => void {
  togListeners.add(listener);
  return () => togListeners.delete(listener);
}
export const getFallbackPixie = (id: string): RunResult | undefined => fallbackPixieByRun.get(id);
export const getRunVisits = (id: string): VizVisit[] => visitsByRun.get(id) ?? [];
export const getPendingRun = (id: string): PendingRun | undefined => pending.get(id);
