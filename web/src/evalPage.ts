import { PIXIE_DEFAULTS } from "./algo/pixie";
import { TOG_DEFAULTS } from "./algo/tog";
import { state } from "./app/state";
import { forwardRelateQuery } from "./core/algoQuery";
import { LLM_SETTINGS_KEY, loadLlmSettings, type LlmProvider, type LlmSettings } from "./core/llm";
import type { ImportProgress } from "./core/protocol";
import { createRelateClient, type RelateClient } from "./core/relateClient";
import { WorkerClient } from "./core/workerClient";
import {
  EVAL_METHOD_LABELS,
  type EvalMethodKey,
  type EvalRequests,
  type EvalRunResult,
  type EvalWorkerEvent,
  type TogEvalMethodKey,
} from "./eval/evalProtocol";
import { EVAL_STORE_NAME, ensureEvalStore } from "./eval/evalStore";
import {
  evalReportMarkdown,
  formatMetric,
  markdownTable,
  qualitativeNote,
  togCallEstimate,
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
    tog?: typeof TOG_DEFAULTS;
    baseline: { k: number; lambda: number };
  };
  llm?: {
    provider: LlmProvider;
    model: string;
  };
  qualitative_only: boolean;
  lists: number;
  methods: EvalResult<EvalMethodKey>["methods"];
  main?: EvalResult<TogEvalMethodKey>;
  all?: EvalResult<EvalMethodKey>;
}

const BOOTSTRAP_SEED = 42;
const BOOTSTRAP_RESAMPLES = 2000;

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const factVersion = el<HTMLElement>("fact-version");
const factLists = el<HTMLElement>("fact-lists");
const factQ = el<HTMLElement>("fact-q");
const factK = el<HTMLElement>("fact-k");
const factLlm = el<HTMLElement>("fact-llm");
const factStore = el<HTMLElement>("fact-store");
const runBtn = el<HTMLButtonElement>("run-eval");
const runTogBtn = el<HTMLButtonElement>("run-tog");
const downloadBtn = el<HTMLButtonElement>("download-json");
const copyBtn = el<HTMLButtonElement>("copy-md");
const togEstimateEl = el<HTMLElement>("tog-estimate");
const togLlmNote = el<HTMLElement>("tog-llm-note");
const statusText = el<HTMLElement>("eval-status");
const progressBox = el<HTMLElement>("eval-progress");
const progressTrack = el<HTMLElement>("eval-progress-track");
const progressCount = el<HTMLElement>("eval-progress-count");
const errorBox = el<HTMLElement>("eval-error");
const errorText = el<HTMLElement>("eval-error-text");
const qualBox = el<HTMLElement>("qualitative-note");
const qualText = el<HTMLElement>("qualitative-note-text");
const resultsHead = el<HTMLTableSectionElement>("results-head");
const resultsBody = el<HTMLTableSectionElement>("results-body");
const markdownSection = el<HTMLElement>("markdown-section");
const markdownOutput = el<HTMLPreElement>("markdown-output");

let version: string | null = null;
let lists: TestList[] = [];
let note: string | null = null;
let llmSettings: LlmSettings = loadLlmSettings(localStorage);
let lastExport: ExportPayload | null = null;
let lastMarkdown = "";
let running = false;
let client: WorkerClient<EvalRequests> | null = null;
let evalRelate: RelateClient | null = null;
let storeSync: Promise<{ imported: boolean }> | null = null;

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

function updateButtons(): void {
  const ready = version !== null && !running;
  runBtn.disabled = !ready;
  runTogBtn.disabled = !ready || llmSettings.provider === "none";
}

function refreshLlm(): void {
  llmSettings = loadLlmSettings(localStorage);
  if (llmSettings.provider === "none") {
    factLlm.textContent = "Not configured";
    togLlmNote.hidden = false;
  } else {
    factLlm.textContent = llmSettings.model
      ? `${llmSettings.provider} · ${llmSettings.model}`
      : llmSettings.provider;
    togLlmNote.hidden = true;
  }
  updateButtons();
}

function renderTogEstimate(): void {
  const est = togCallEstimate(lists.length, q);
  const pixieCalls = est.lists;
  const totalCalls = est.calls + pixieCalls;
  togEstimateEl.textContent =
    `Estimate on ${est.lists.toLocaleString("en")} lists (memory off): ` +
    `ToG ~${est.calls.toLocaleString("en")} calls (${est.tokens[0].toLocaleString("en")}–${est.tokens[1].toLocaleString("en")} tokens) ` +
    `+ Pixie explanations ${pixieCalls.toLocaleString("en")} calls ` +
    `= ~${totalCalls.toLocaleString("en")} LLM calls total.`;
  togEstimateEl.hidden = false;
}

function getEvalRelate(): RelateClient {
  if (!evalRelate) {
    evalRelate = createRelateClient(
      new Worker(new URL("./workers/relate.worker.ts", import.meta.url), {
        type: "module",
        name: EVAL_STORE_NAME,
      }),
    );
    evalRelate.onEvent((event) => {
      if (event.type !== "importProgress") return;
      const p = event.payload as ImportProgress;
      const pct = p.total > 0 ? Math.min(100, Math.round((p.done / p.total) * 100)) : 0;
      const label = p.phase === "download" ? "Downloading" : p.phase === "import" ? "Importing" : "Indexing";
      factStore.textContent = `${label} (${pct}%)`;
      if (running) {
        statusText.textContent = `Preparing evaluation store: ${label.toLowerCase()} (${pct}%)...`;
      }
    });
  }
  return evalRelate;
}

function syncEvalStore(ver: string): Promise<{ imported: boolean }> {
  if (!storeSync) {
    factStore.textContent = "Checking...";
    const relate = getEvalRelate();
    storeSync = ensureEvalStore(
      (type, payload) => relate.request(type, payload as never),
      ver,
      dataUrl(`${ver}/eval.json.gz`),
    )
      .then((res) => {
        factStore.textContent = res.imported ? `Imported (${ver}-eval)` : `Ready (${ver}-eval)`;
        return res;
      })
      .catch((error) => {
        storeSync = null;
        factStore.textContent = "Error";
        throw error;
      });
  }
  return storeSync;
}

function getClient(): WorkerClient<EvalRequests> {
  if (!client) {
    const worker = new Worker(new URL("./workers/eval.worker.ts", import.meta.url), { type: "module", name: "eval" });
    client = new WorkerClient<EvalRequests>(worker);
    client.onEvent((event) => {
      if (forwardRelateQuery(event, getEvalRelate(), (msg) => worker.postMessage(msg))) return;
      const msg = event as EvalWorkerEvent;
      if (msg.type !== "progress") return;
      if (msg.payload.stage === "loading") {
        statusText.textContent = msg.payload.detail;
      } else {
        const label = msg.payload.phase === "tog" ? "Evaluating ToG list" : "Evaluating list";
        statusText.textContent = `${label} ${msg.payload.done} of ${msg.payload.total}...`;
        setProgress(msg.payload.done, msg.payload.total);
      }
    });
  }
  return client;
}

function renderResults(result: EvalRunResult): void {
  if (!result.main) {
    resultsHead.innerHTML = `<tr>
      <th scope="col">Method</th>
      <th scope="col">Lists</th>
      <th scope="col">Recall@10</th>
      <th scope="col">Hit rate@10</th>
    </tr>`;
    const order: EvalMethodKey[] = ["pixie", "pixie_unpruned", "baseline"];
    resultsBody.innerHTML = order
      .map((key) => {
        const m = result.all.methods[key];
        return `<tr>
          <td>${esc(EVAL_METHOD_LABELS[key])}</td>
          <td class="t-mono">${result.all.lists}</td>
          <td class="t-mono">${esc(formatMetric(m.recall))}</td>
          <td class="t-mono">${esc(formatMetric(m.hit))}</td>
        </tr>`;
      })
      .join("");
    lastMarkdown = markdownTable(result.all, EVAL_METHOD_LABELS);
    markdownOutput.textContent = lastMarkdown;
    markdownSection.hidden = false;
    return;
  }

  resultsHead.innerHTML = `<tr>
    <th scope="col">Method</th>
    <th scope="col">Lists</th>
    <th scope="col">Recall@10</th>
    <th scope="col">Hit rate@10</th>
    <th scope="col">Valid citations</th>
  </tr>`;

  const mainOrder: TogEvalMethodKey[] = ["pixie", "tog", "baseline"];
  const allOrder: EvalMethodKey[] = ["pixie", "pixie_unpruned", "baseline"];
  const mainRows = mainOrder.map((key) => {
    const m = result.main!.methods[key];
    const cit = m.citations ? formatMetric(m.citations) : "—";
    return `<tr>
      <td>${esc(EVAL_METHOD_LABELS[key])}</td>
      <td class="t-mono">${result.main!.lists}</td>
      <td class="t-mono">${esc(formatMetric(m.recall))}</td>
      <td class="t-mono">${esc(formatMetric(m.hit))}</td>
      <td class="t-mono">${esc(cit)}</td>
    </tr>`;
  });
  const allRows = allOrder.map((key) => {
    const m = result.all.methods[key];
    const cit = m.citations ? formatMetric(m.citations) : "—";
    return `<tr>
      <td>${esc(`${EVAL_METHOD_LABELS[key]} (all lists)`)}</td>
      <td class="t-mono">${result.all.lists}</td>
      <td class="t-mono">${esc(formatMetric(m.recall))}</td>
      <td class="t-mono">${esc(formatMetric(m.hit))}</td>
      <td class="t-mono">${esc(cit)}</td>
    </tr>`;
  });

  resultsBody.innerHTML = [...mainRows, ...allRows].join("");
  lastMarkdown = evalReportMarkdown({ main: result.main, all: result.all }, EVAL_METHOD_LABELS);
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
  refreshLlm();
  try {
    const current = await fetchJson<CurrentInfo>(dataUrl("current.json"));
    version = current.version;
    factVersion.textContent = version;

    void syncEvalStore(version).catch((error) => {
      showError(error instanceof Error ? error.message : String(error));
    });

    const [testLists, stats] = await Promise.all([
      fetchJson<TestListsFile>(dataUrl(`${version}/test_lists.json`)),
      fetchOptionalStats(version),
    ]);
    lists = testLists.lists;
    factLists.textContent = String(lists.length);
    renderTogEstimate();

    note = qualitativeNote(stats);
    if (note) {
      qualText.textContent = note;
      qualBox.hidden = false;
    }

    setProgress(0, lists.length);
    statusText.textContent = `Ready to evaluate ${lists.length} test lists.`;
    updateButtons();
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
    statusText.textContent = "Could not load evaluation files.";
  }
}

async function runEvaluation(withTog: boolean): Promise<void> {
  if (!version || running) return;
  if (withTog) {
    refreshLlm();
    if (llmSettings.provider === "none") return;
  }
  const activeLlm = llmSettings;
  clearError();
  running = true;
  updateButtons();
  downloadBtn.disabled = true;
  progressBox.hidden = false;
  setProgress(0, lists.length);
  statusText.textContent = withTog ? "Preparing evaluation store..." : "Starting evaluation...";
  const startedAt = performance.now();

  try {
    if (withTog) {
      await syncEvalStore(version);
      statusText.textContent = "Starting evaluation...";
    }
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
      ...(withTog ? { tog: { llm: activeLlm, params: TOG_DEFAULTS } } : {}),
    });
    const elapsedSec = ((performance.now() - startedAt) / 1000).toFixed(1);
    const doneTotal = result.main ? result.main.lists : result.all.lists;
    setProgress(doneTotal, doneTotal);
    statusText.textContent = `Done in ${elapsedSec} s.`;
    renderResults(result);
    if (withTog && result.main) {
      lastExport = {
        version,
        graph_version: `${version}-eval`,
        evaluated_at: new Date().toISOString(),
        q,
        k,
        bootstrap: { seed: BOOTSTRAP_SEED, resamples: BOOTSTRAP_RESAMPLES },
        params: {
          pixie: PIXIE_DEFAULTS,
          tog: TOG_DEFAULTS,
          baseline: { k, lambda: PIXIE_DEFAULTS.lambda },
        },
        llm: {
          provider: activeLlm.provider,
          model: activeLlm.model,
        },
        qualitative_only: note !== null,
        lists: result.all.lists,
        methods: result.all.methods,
        main: result.main,
        all: result.all,
      };
    } else {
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
        lists: result.all.lists,
        methods: result.all.methods,
      };
    }
    downloadBtn.disabled = false;
    copyBtn.disabled = false;
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
    statusText.textContent = "Evaluation failed.";
  } finally {
    running = false;
    updateButtons();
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

runBtn.addEventListener("click", () => void runEvaluation(false));
runTogBtn.addEventListener("click", () => void runEvaluation(true));
downloadBtn.addEventListener("click", downloadJson);
copyBtn.addEventListener("click", () => void copyMarkdown());
window.addEventListener("storage", (event) => {
  if (!event.key || event.key === LLM_SETTINGS_KEY) {
    refreshLlm();
  }
});

void init();
