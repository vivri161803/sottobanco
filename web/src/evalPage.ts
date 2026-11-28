import { PIXIE_DEFAULTS } from "./algo/pixie";
import { state } from "./app/state";
import { WorkerClient } from "./core/workerClient";
import {
  EVAL_METHOD_LABELS,
  type EvalMethodKey,
  type EvalRequests,
  type EvalWorkerEvent,
} from "./eval/evalProtocol";
import {
  formatMetric,
  markdownTable,
  qualitativeNote,
  type EvalResult,
  type EvalStats,
  type TestList,
} from "./eval/runEval";
import { esc } from "./lib/explain";

interface CurrentInfo {
  version: string;
}

interface TestListsFile {
  seed: number;
  lists: TestList[];
}

interface ExportPayload {
  version: string;
  graph_version: string;
  evaluated_at: string;
  q: number;
  k: number;
  bootstrap: { seed: number; resamples: number };
  params: {
    pixie: typeof PIXIE_DEFAULTS;
    baseline: { k: number; lambda: number };
  };
  qualitative_only: boolean;
  lists: number;
  methods: EvalResult<EvalMethodKey>["methods"];
}

const BOOTSTRAP_SEED = 42;
const BOOTSTRAP_RESAMPLES = 2000;

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const factVersion = el<HTMLElement>("fact-version");
const factLists = el<HTMLElement>("fact-lists");
const factQ = el<HTMLElement>("fact-q");
const factK = el<HTMLElement>("fact-k");
const runBtn = el<HTMLButtonElement>("run-eval");
const downloadBtn = el<HTMLButtonElement>("download-json");
const copyBtn = el<HTMLButtonElement>("copy-md");
const statusText = el<HTMLElement>("eval-status");
const progressBox = el<HTMLElement>("eval-progress");
const progressTrack = el<HTMLElement>("eval-progress-track");
const progressCount = el<HTMLElement>("eval-progress-count");
const errorBox = el<HTMLElement>("eval-error");
const errorText = el<HTMLElement>("eval-error-text");
const qualBox = el<HTMLElement>("qualitative-note");
const qualText = el<HTMLElement>("qualitative-note-text");
const resultsBody = el<HTMLTableSectionElement>("results-body");
const markdownSection = el<HTMLElement>("markdown-section");
const markdownOutput = el<HTMLPreElement>("markdown-output");

let version: string | null = null;
let lists: TestList[] = [];
let note: string | null = null;
let lastExport: ExportPayload | null = null;
let lastMarkdown = "";
let client: WorkerClient<EvalRequests> | null = null;

const q = state.seedsPerSession;
const k = PIXIE_DEFAULTS.k;

const dataUrl = (path: string) => new URL(`${import.meta.env.BASE_URL}data/${path}`, window.location.href).href;

function showError(message: string): void {
  errorText.textContent = message;
  errorBox.hidden = false;
}

function clearError(): void {
  errorBox.hidden = true;
  errorText.textContent = "";
}

function setProgress(done: number, total: number): void {
  const ratio = total > 0 ? Math.min(1, done / total) : 0;
  progressBox.style.setProperty("--p", String(ratio));
  progressTrack.setAttribute("aria-valuenow", String(Math.round(ratio * 100)));
  progressCount.textContent = `${done} / ${total}`;
}

function getClient(): WorkerClient<EvalRequests> {
  if (!client) {
    client = new WorkerClient<EvalRequests>(
      new Worker(new URL("./workers/eval.worker.ts", import.meta.url), { type: "module", name: "eval" }),
    );
    client.onEvent((event) => {
      const msg = event as EvalWorkerEvent;
      if (msg.type !== "progress") return;
      if (msg.payload.stage === "loading") {
        statusText.textContent = msg.payload.detail;
      } else {
        statusText.textContent = `Evaluating list ${msg.payload.done} of ${msg.payload.total}...`;
        setProgress(msg.payload.done, msg.payload.total);
      }
    });
  }
  return client;
}

function renderResults(result: EvalResult<EvalMethodKey>): void {
  const order: EvalMethodKey[] = ["pixie", "pixie_unpruned", "baseline"];
  resultsBody.innerHTML = order
    .map((key) => {
      const m = result.methods[key];
      return `<tr>
        <td>${esc(EVAL_METHOD_LABELS[key])}</td>
        <td class="t-mono">${result.lists}</td>
        <td class="t-mono">${esc(formatMetric(m.recall))}</td>
        <td class="t-mono">${esc(formatMetric(m.hit))}</td>
      </tr>`;
    })
    .join("");
  lastMarkdown = markdownTable(result, EVAL_METHOD_LABELS);
  markdownOutput.textContent = lastMarkdown;
  markdownSection.hidden = false;
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function fetchOptionalStats(ver: string): Promise<EvalStats | null> {
  try {
    const res = await fetch(dataUrl(`${ver}/stats.json`), { cache: "no-cache" });
    if (!res.ok) return null;
    return (await res.json()) as EvalStats;
  } catch {
    return null;
  }
}

async function init(): Promise<void> {
  factQ.textContent = String(q);
  factK.textContent = String(k);
  try {
    const current = await fetchJson<CurrentInfo>(dataUrl("current.json"));
    version = current.version;
    factVersion.textContent = version;

    const [testLists, stats] = await Promise.all([
      fetchJson<TestListsFile>(dataUrl(`${version}/test_lists.json`)),
      fetchOptionalStats(version),
    ]);
    lists = testLists.lists;
    factLists.textContent = String(lists.length);

    note = qualitativeNote(stats);
    if (note) {
      qualText.textContent = note;
      qualBox.hidden = false;
    }

    setProgress(0, lists.length);
    statusText.textContent = `Ready to evaluate ${lists.length} test lists.`;
    runBtn.disabled = false;
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
    statusText.textContent = "Could not load evaluation files.";
  }
}

async function runEvaluation(): Promise<void> {
  if (!version) return;
  clearError();
  runBtn.disabled = true;
  downloadBtn.disabled = true;
  progressBox.hidden = false;
  setProgress(0, lists.length);
  statusText.textContent = "Starting evaluation...";
  const startedAt = performance.now();

  try {
    const result = await getClient().request("run", {
      version,
      evalUrl: dataUrl(`${version}/eval.json.gz`),
      unprunedUrl: dataUrl(`${version}/eval-unpruned.json.gz`),
      snapshotUrl: dataUrl(`${version}/snapshot.json.gz`),
      lists,
      q,
      params: PIXIE_DEFAULTS,
      seed: BOOTSTRAP_SEED,
      resamples: BOOTSTRAP_RESAMPLES,
    });
    const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
    setProgress(lists.length, lists.length);
    statusText.textContent = `Done in ${elapsedSec} s.`;
    renderResults(result);
    lastExport = {
      version,
      graph_version: `${version}-eval`,
      evaluated_at: new Date().toISOString(),
      q,
      k,
      bootstrap: { seed: BOOTSTRAP_SEED, resamples: BOOTSTRAP_RESAMPLES },
      params: {
        pixie: PIXIE_DEFAULTS,
        baseline: { k, lambda: PIXIE_DEFAULTS.lambda },
      },
      qualitative_only: note !== null,
      lists: result.lists,
      methods: result.methods,
    };
    downloadBtn.disabled = false;
    copyBtn.disabled = false;
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
    statusText.textContent = "Evaluation failed.";
  } finally {
    runBtn.disabled = false;
  }
}

function downloadJson(): void {
  if (!lastExport) return;
  const blob = new Blob([JSON.stringify(lastExport, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "eval-results.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

async function copyMarkdown(): Promise<void> {
  if (!lastMarkdown) return;
  try {
    await navigator.clipboard.writeText(lastMarkdown);
    copyBtn.textContent = "Copied";
    window.setTimeout(() => {
      copyBtn.textContent = "Copy markdown";
    }, 1500);
  } catch {
    showError("Could not copy to clipboard.");
  }
}

runBtn.addEventListener("click", () => void runEvaluation());
downloadBtn.addEventListener("click", downloadJson);
copyBtn.addEventListener("click", () => void copyMarkdown());

void init();
