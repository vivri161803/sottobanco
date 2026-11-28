import type { LlmMessage, WebLlmEngine } from "../core/llm";
import type { Snapshot } from "../core/snapshot";
import {
  CHECK_RUNS,
  CHECK_THRESHOLD,
  WEBLLM_CANDIDATES,
  checkModel,
  checkPrompts,
  pickModel,
  type ModelCheckResult,
} from "./webllmCheck";

interface CurrentInfo {
  version: string;
}

type CandidateRecord =
  | { model: string; kind: "done"; result: ModelCheckResult; winner: boolean }
  | { model: string; kind: "error"; error: string }
  | { model: string; kind: "skipped" };

interface RowCells {
  valid: HTMLTableCellElement;
  ms: HTMLTableCellElement;
  status: HTMLTableCellElement;
}

type GpuCheck =
  | { ok: true }
  | { ok: false; reason: "missing" | "no-adapter"; message: string };

const el = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const factVersion = el<HTMLElement>("fact-version");
const factCases = el<HTMLElement>("fact-cases");
const factThreshold = el<HTMLElement>("fact-threshold");
const factGpu = el<HTMLElement>("fact-gpu");
const runBtn = el<HTMLButtonElement>("run-check");
const copyBtn = el<HTMLButtonElement>("copy-result");
const statusText = el<HTMLElement>("check-status");
const progressBox = el<HTMLElement>("check-progress");
const progressTrack = el<HTMLElement>("check-progress-track");
const progressCount = el<HTMLElement>("check-progress-count");
const gpuAlert = el<HTMLElement>("gpu-alert");
const gpuAlertText = el<HTMLElement>("gpu-alert-text");
const errorAlert = el<HTMLElement>("error-alert");
const errorAlertText = el<HTMLElement>("error-alert-text");
const verdictBox = el<HTMLElement>("verdict-box");
const verdictText = el<HTMLElement>("verdict-text");
const modelsBody = el<HTMLTableSectionElement>("models-body");
const casesSummary = el<HTMLElement>("cases-summary");
const summarySection = el<HTMLElement>("summary-section");
const summaryOutput = el<HTMLPreElement>("summary-output");

const rows = new Map<string, RowCells>();

let hasWebGpu = false;
let catalogueVersion = "";
let promptSets: LlmMessage[][] = [];
let lastSummary = "";

const dataUrl = (path: string) => new URL(`${import.meta.env.BASE_URL}data/${path}`, window.location.href).href;

function showError(message: string): void {
  errorAlertText.textContent = message;
  errorAlert.hidden = false;
}

function clearError(): void {
  errorAlert.hidden = true;
  errorAlertText.textContent = "";
}

function setProgress(done: number, total: number, label: string): void {
  const ratio = total > 0 ? Math.max(0, Math.min(1, done / total)) : 0;
  progressBox.style.setProperty("--p", String(ratio));
  progressTrack.setAttribute("aria-valuenow", String(Math.round(ratio * 100)));
  progressCount.textContent = label;
}

function buildModelRows(): void {
  modelsBody.replaceChildren();
  rows.clear();
  for (const model of WEBLLM_CANDIDATES) {
    const tr = modelsBody.insertRow();
    const nameCell = tr.insertCell();
    nameCell.className = "t-mono";
    nameCell.textContent = model;
    const valid = tr.insertCell();
    valid.className = "t-mono";
    valid.textContent = "—";
    const ms = tr.insertCell();
    ms.className = "t-mono";
    ms.textContent = "—";
    const status = tr.insertCell();
    status.textContent = "Pending";
    rows.set(model, { valid, ms, status });
  }
}

function updateRow(model: string, valid: string, ms: string, status: string): void {
  const cell = rows.get(model);
  if (!cell) return;
  cell.valid.textContent = valid;
  cell.ms.textContent = ms;
  cell.status.textContent = status;
}

function booksInPrompt(messages: readonly LlmMessage[]): number {
  const user = messages[1]?.content ?? "";
  const match = user.match(/<data>([\s\S]*?)<\/data>/);
  if (!match) return 0;
  try {
    const parsed = JSON.parse(match[1]) as { books?: unknown };
    return Array.isArray(parsed.books) ? parsed.books.length : 0;
  } catch {
    return 0;
  }
}

async function fetchSnapshot(url: string): Promise<Snapshot> {
  const res = await fetch(url, { cache: "no-cache" });
  if (!res.ok) throw new Error(`Failed to fetch ${url}: HTTP ${res.status}`);
  const blob = await res.blob();
  const head = new Uint8Array(await blob.slice(0, 2).arrayBuffer());
  const isGzip = head[0] === 0x1f && head[1] === 0x8b;
  const stream = isGzip ? blob.stream().pipeThrough(new DecompressionStream("gzip")) : blob.stream();
  return JSON.parse(await new Response(stream).text()) as Snapshot;
}

function formatSummary(records: readonly CandidateRecord[], winner: string | null): string {
  const lines: string[] = [
    `WebLLM explainer JSON check`,
    `Date: ${new Date().toISOString()}`,
    `Catalogue: ${catalogueVersion || "unknown"}`,
    `Threshold: ${CHECK_THRESHOLD} / ${promptSets.length}`,
    `Winner: ${winner ?? "none"}`,
    `User-Agent: ${navigator.userAgent}`,
    "",
    "Models:",
  ];
  for (const rec of records) {
    if (rec.kind === "done") {
      const tag = rec.winner ? "WINNER" : "below threshold";
      lines.push(`- ${rec.model}: ${rec.result.valid}/${rec.result.total} valid, ${Math.round(rec.result.ms)} ms mean (${tag})`);
    } else if (rec.kind === "error") {
      lines.push(`- ${rec.model}: load error (${rec.error})`);
    } else {
      lines.push(`- ${rec.model}: skipped`);
    }
  }
  return lines.join("\n");
}

async function checkWebGpu(): Promise<GpuCheck> {
  const gpu = navigator.gpu;
  if (!gpu || typeof gpu.requestAdapter !== "function") {
    return {
      ok: false,
      reason: "missing",
      message: "WebGPU is not available in this browser (navigator.gpu is missing). Open this page in Chrome with WebGPU enabled to run the check.",
    };
  }
  try {
    const adapter = await gpu.requestAdapter();
    if (adapter) return { ok: true };
  } catch {
  }
  return {
    ok: false,
    reason: "no-adapter",
    message: "WebGPU is available but no GPU adapter was found. Open this page in Chrome on a device with a working GPU to run the check.",
  };
}

async function init(): Promise<void> {
  factThreshold.textContent = `${CHECK_THRESHOLD} / ${CHECK_RUNS}`;
  factGpu.textContent = "Checking…";
  buildModelRows();

  const gpuStatus = await checkWebGpu();
  hasWebGpu = gpuStatus.ok;
  factGpu.textContent = gpuStatus.ok ? "Available" : gpuStatus.reason === "no-adapter" ? "No adapter" : "Unavailable";

  if (!gpuStatus.ok) {
    gpuAlertText.textContent = gpuStatus.message;
    gpuAlert.hidden = false;
    runBtn.disabled = true;
  }

  try {
    const currentRes = await fetch(dataUrl("current.json"), { cache: "no-cache" });
    if (!currentRes.ok) throw new Error(`Failed to fetch data/current.json: HTTP ${currentRes.status}`);
    const current = (await currentRes.json()) as CurrentInfo;
    catalogueVersion = current.version;
    factVersion.textContent = catalogueVersion;

    statusText.textContent = `Downloading and decompressing snapshot ${catalogueVersion}...`;
    const snapshot = await fetchSnapshot(dataUrl(`${catalogueVersion}/snapshot.json.gz`));

    statusText.textContent = `Building ${CHECK_RUNS} explainer prompt sets...`;
    promptSets = checkPrompts(snapshot, CHECK_RUNS);
    factCases.textContent = String(promptSets.length);

    const counts = promptSets.map((messages, i) => `#${i + 1}: ${booksInPrompt(messages)} books`);
    casesSummary.textContent = counts.length > 0 ? counts.join(" · ") : "No cases with claims could be prepared.";

    if (promptSets.length < CHECK_RUNS) {
      const msg = `Only ${promptSets.length} of ${CHECK_RUNS} prompt sets could be prepared; cannot run the check.`;
      showError(msg);
      statusText.textContent = msg;
      runBtn.disabled = true;
    } else if (!gpuStatus.ok) {
      statusText.textContent = gpuStatus.reason === "no-adapter"
        ? `Prepared ${promptSets.length} prompt sets, but no WebGPU adapter was found.`
        : `Prepared ${promptSets.length} prompt sets, but WebGPU is unavailable.`;
      runBtn.disabled = true;
    } else {
      statusText.textContent = `Ready to check ${WEBLLM_CANDIDATES.length} models across ${promptSets.length} prompt sets.`;
      runBtn.disabled = false;
    }
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
    statusText.textContent = "Could not load catalogue snapshot.";
    casesSummary.textContent = "Snapshot failed to load.";
  }
}

async function runCheck(): Promise<void> {
  if (!hasWebGpu || promptSets.length < CHECK_RUNS) return;
  clearError();
  verdictBox.hidden = true;
  summarySection.hidden = true;
  runBtn.disabled = true;
  copyBtn.disabled = true;
  progressBox.hidden = false;
  buildModelRows();
  setProgress(0, 100, "0%");
  statusText.textContent = "Loading @mlc-ai/web-llm...";

  const completed: ModelCheckResult[] = [];
  const records: CandidateRecord[] = [];

  try {
    const { CreateMLCEngine } = await import("@mlc-ai/web-llm");

    for (let i = 0; i < WEBLLM_CANDIDATES.length; i++) {
      const model = WEBLLM_CANDIDATES[i];
      updateRow(model, "—", "—", "Loading…");
      setProgress(0, 100, "0%");
      statusText.textContent = `Loading ${model}...`;

      let engine: WebLlmEngine;
      try {
        engine = (await CreateMLCEngine(model, {
          initProgressCallback: (report) => {
            const pct = Math.round(Math.max(0, Math.min(1, report.progress)) * 100);
            setProgress(pct, 100, `${pct}%`);
            statusText.textContent = `${model}: ${report.text}`;
            updateRow(model, "—", "—", `Loading (${pct}%)`);
          },
        })) as unknown as WebLlmEngine;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        records.push({ model, kind: "error", error: message });
        updateRow(model, "—", "—", `Load error: ${message}`);
        continue;
      }

      let result: ModelCheckResult;
      try {
        setProgress(0, promptSets.length, `0 / ${promptSets.length}`);
        statusText.textContent = `Testing ${model} (0 / ${promptSets.length})...`;
        updateRow(model, `0 / ${promptSets.length}`, "—", "Running…");
        result = await checkModel(
          model,
          engine,
          promptSets,
          () => performance.now(),
          (done, total, valid) => {
            setProgress(done, total, `${done} / ${total}`);
            statusText.textContent = `Testing ${model} (${done} / ${total}, ${valid} valid)...`;
            updateRow(model, `${valid} / ${total}`, "—", `Running (${done}/${total})`);
          },
        );
      } finally {
        await engine.unload?.().catch(() => undefined);
      }

      completed.push(result);
      const winner = pickModel(completed);
      const isWinner = winner === model;
      records.push({ model, kind: "done", result, winner: isWinner });
      updateRow(
        model,
        `${result.valid} / ${result.total}`,
        `${Math.round(result.ms)} ms`,
        isWinner ? "Winner" : "Below threshold",
      );

      if (winner !== null) {
        for (let j = i + 1; j < WEBLLM_CANDIDATES.length; j++) {
          const skipped = WEBLLM_CANDIDATES[j];
          records.push({ model: skipped, kind: "skipped" });
          updateRow(skipped, "—", "—", "Skipped");
        }
        break;
      }
    }

    const winner = pickModel(completed);
    if (winner !== null) {
      verdictText.textContent = `Winner: ${winner} (first model with at least ${CHECK_THRESHOLD} / ${promptSets.length} valid JSON replies).`;
    } else {
      verdictText.textContent = `No candidate model reached ${CHECK_THRESHOLD} / ${promptSets.length} valid JSON replies.`;
    }
    verdictBox.hidden = false;
    statusText.textContent = "Check finished.";

    lastSummary = formatSummary(records, winner);
    summaryOutput.textContent = lastSummary;
    summarySection.hidden = false;
    copyBtn.disabled = false;
  } catch (error) {
    showError(error instanceof Error ? error.message : String(error));
    statusText.textContent = "Check failed.";
  } finally {
    if (hasWebGpu && promptSets.length >= CHECK_RUNS) runBtn.disabled = false;
  }
}

async function copyResult(): Promise<void> {
  if (!lastSummary) return;
  try {
    await navigator.clipboard.writeText(lastSummary);
    copyBtn.textContent = "Copied";
    window.setTimeout(() => {
      copyBtn.textContent = "Copy result";
    }, 1500);
  } catch {
    showError("Could not copy result to clipboard.");
  }
}

runBtn.addEventListener("click", () => void runCheck());
copyBtn.addEventListener("click", () => void copyResult());

void init();
