import type { GenreId, SessionInput } from "../types";
import type { Request, Response } from "../core/protocol";
import type { Snapshot } from "../core/snapshot";
import { createWorkerQuery } from "../core/algoQuery";
import { explainWithLlm } from "../core/explainer";
import { buildGraphIndex, type GraphIndex } from "../core/graphIndex";
import { createLlmClient, LlmEndpointError, LlmHttpError, type LlmSettings } from "../core/llm";
import { closeTogRun, runPipeline, type PipelineBook } from "../core/pipeline";
import { runTog, TOG_DEFAULTS } from "../algo/tog";
import { runBaseline } from "../eval/baseline";
import { evaluate, evaluateAsync, runCitations, togEvalLists, type RankedRun } from "../eval/runEval";
import type {
  EvalMethodKey,
  EvalProgress,
  EvalRunPayload,
  EvalRunResult,
  TogEvalMethodKey,
} from "../eval/evalProtocol";
import { downloadSnapshot, parseSnapshot } from "./snapshotFile";

interface GraphBundle {
  graphIndex: GraphIndex;
  books: Map<string, PipelineBook>;
  vectors: Map<string, Int8Array>;
  works: string[];
  missingEmb: number;
}

interface LoadedEvalData {
  version: string;
  evalBundle: GraphBundle;
  unprunedBundle: GraphBundle;
}

const relate = createWorkerQuery((msg) => self.postMessage(msg));
let cached: LoadedEvalData | null = null;

function decodeEmb(emb: string): Int8Array | null {
  if (!emb) return null;
  const bin = atob(emb);
  if (bin.length === 0) return null;
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int8Array(bytes.buffer);
}

function buildBundle(snapshot: Snapshot): GraphBundle {
  const graphIndex = buildGraphIndex(snapshot);
  const books = new Map<string, PipelineBook>();
  const vectors = new Map<string, Int8Array>();
  const works: string[] = [];
  let missingEmb = 0;

  for (const w of snapshot.works) {
    works.push(w.key);
    books.set(w.key, {
      id: w.key,
      title: w.title,
      authors: w.authors,
      languages: w.languages,
      genre: w.genre as GenreId,
      blurb: w.blurb,
    });
    const vec = decodeEmb(w.emb);
    if (vec) vectors.set(w.key, vec);
    else missingEmb += 1;
  }

  return { graphIndex, books, vectors, works, missingEmb };
}

function fillMissingVectors(bundle: GraphBundle, fallback: Map<string, Int8Array>): void {
  if (bundle.missingEmb === 0) return;
  let remaining = 0;
  for (const key of bundle.works) {
    if (bundle.vectors.has(key)) continue;
    const vec = fallback.get(key);
    if (vec) bundle.vectors.set(key, vec);
    else remaining += 1;
  }
  bundle.missingEmb = remaining;
}

function postProgress(payload: EvalProgress): void {
  self.postMessage({ type: "progress", payload });
}

async function fetchSnapshot(url: string): Promise<Snapshot> {
  const blob = await downloadSnapshot(url);
  return parseSnapshot(blob);
}

async function ensureBundles(payload: EvalRunPayload): Promise<LoadedEvalData> {
  if (cached && cached.version === payload.version) {
    return cached;
  }
  postProgress({ stage: "loading", detail: "Loading evaluation graph..." });
  const evalBundle = buildBundle(await fetchSnapshot(payload.evalUrl));

  postProgress({ stage: "loading", detail: "Loading unpruned evaluation graph..." });
  const unprunedBundle = buildBundle(await fetchSnapshot(payload.unprunedUrl));

  if (evalBundle.missingEmb > 0 || unprunedBundle.missingEmb > 0) {
    postProgress({ stage: "loading", detail: "Loading embeddings from demo snapshot..." });
    const demoSnap = await fetchSnapshot(payload.snapshotUrl);
    const fallback = new Map<string, Int8Array>();
    for (const w of demoSnap.works) {
      const vec = decodeEmb(w.emb);
      if (vec) fallback.set(w.key, vec);
    }
    fillMissingVectors(evalBundle, fallback);
    fillMissingVectors(unprunedBundle, fallback);
  }

  cached = { version: payload.version, evalBundle, unprunedBundle };
  return cached;
}

function isFatalLlmError(error: unknown, provider: LlmSettings["provider"]): boolean {
  if (error instanceof LlmEndpointError) return true;
  if (error instanceof LlmHttpError) return error.status >= 400 && error.status < 500 && error.status !== 429;
  if (error instanceof TypeError) return true;
  if (provider === "webllm" && !(error instanceof SyntaxError)) return true;
  return false;
}

async function handleRun(payload: EvalRunPayload): Promise<EvalRunResult> {
  const { evalBundle, unprunedBundle } = await ensureBundles(payload);
  let runSeq = 0;
  const k = payload.params.k;
  const now = () => performance.now() + performance.timeOrigin;

  const runPixieResult = (bundle: GraphBundle, tag: string, input: SessionInput) => {
    runSeq += 1;
    return runPipeline(input, "pixie", payload.params, `eval_${tag}_${runSeq}`, {
      graphIndex: bundle.graphIndex,
      books: (keys) => keys.flatMap((id) => bundle.books.get(id) ?? []),
      vectors: (id) => bundle.vectors.get(id),
      now,
    });
  };

  const runPixieOn = (bundle: GraphBundle, tag: string) => (input: SessionInput) =>
    runPixieResult(bundle, tag, input).recommendations.map((r) => r.book.id);

  const runBaselineOnEval = (input: SessionInput) =>
    runBaseline(
      input,
      { works: evalBundle.works, vectorOf: (id) => evalBundle.vectors.get(id) },
      { k, lambda: payload.params.lambda },
    );

  postProgress({ stage: "running", phase: "all", done: 0, total: payload.lists.length });

  const all = evaluate<EvalMethodKey>(
    payload.lists,
    {
      pixie: runPixieOn(evalBundle, "pixie"),
      pixie_unpruned: runPixieOn(unprunedBundle, "pixie_unpruned"),
      baseline: runBaselineOnEval,
    },
    {
      q: payload.q,
      k,
      graphVersion: evalBundle.graphIndex.version,
      seed: payload.seed,
      resamples: payload.resamples,
      onProgress: (done, total) => {
        postProgress({ stage: "running", phase: "all", done, total });
      },
    },
  );

  if (!payload.tog) {
    return { all };
  }

  const llmSettings = payload.tog.llm;
  if (!llmSettings || llmSettings.provider === "none") {
    throw new Error("ToG requires an LLM endpoint. Configure one in Settings first.");
  }

  const togParams = { ...(payload.tog.params ?? TOG_DEFAULTS), k };
  const togLists = togEvalLists(payload.lists);
  const evalBooks = (keys: string[]) => keys.flatMap((id) => evalBundle.books.get(id) ?? []);
  const evalVectors = (id: string) => evalBundle.vectors.get(id);

  const runPixieWithLlm = async (input: SessionInput): Promise<RankedRun> => {
    const piped = runPixieResult(evalBundle, "pixie_tog", input);
    const client = createLlmClient(llmSettings, (url, init) => fetch(url, init));
    const explained = await explainWithLlm(piped, client, llmSettings.model);
    return {
      ranked: explained.recommendations.map((r) => r.book.id),
      citations: runCitations(explained),
    };
  };

  const runTogOnEval = async (input: SessionInput): Promise<RankedRun> => {
    runSeq += 1;
    const startedAt = now();
    const client = createLlmClient(llmSettings, (url, init) => fetch(url, init));
    let llmFailed = false;
    const pool = await runTog(input, {
      graphIndex: evalBundle.graphIndex,
      query: (cypher, params) => relate.query(cypher, params),
      llm: client,
      vectors: evalVectors,
      onLlmError: (error) => {
        if (isFatalLlmError(error, llmSettings.provider)) throw error;
        llmFailed = true;
      },
    });
    const result = await closeTogRun(input, pool, togParams, `eval_tog_${runSeq}`, {
      graphIndex: evalBundle.graphIndex,
      books: evalBooks,
      vectors: evalVectors,
      now,
      startedAt,
      llm: client,
      model: llmSettings.model,
      llmFailed,
    });
    return {
      ranked: result.recommendations.map((r) => r.book.id),
      citations: runCitations(result),
    };
  };

  postProgress({ stage: "running", phase: "tog", done: 0, total: togLists.length });

  const main = await evaluateAsync<TogEvalMethodKey>(
    togLists,
    {
      pixie: runPixieWithLlm,
      tog: runTogOnEval,
      baseline: runBaselineOnEval,
    },
    {
      q: payload.q,
      k,
      graphVersion: evalBundle.graphIndex.version,
      seed: payload.seed,
      resamples: payload.resamples,
      onProgress: (done, total) => {
        postProgress({ stage: "running", phase: "tog", done, total });
      },
    },
  );

  return { all, main };
}

self.onmessage = async (event: MessageEvent<Request | unknown>) => {
  if (relate.receive(event.data)) return;
  const { id, type, payload } = event.data as Request;
  let response: Response;
  try {
    if (type !== "run") throw new Error(`unknown request: ${type}`);
    response = { id, ok: true, result: await handleRun(payload as EvalRunPayload) };
  } catch (error) {
    response = { id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(response);
};
