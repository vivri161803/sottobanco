import type { GenreId } from "../types";
import type { Request, Response } from "../core/protocol";
import type { Snapshot } from "../core/snapshot";
import { buildGraphIndex, type GraphIndex } from "../core/graphIndex";
import { runPipeline, type PipelineBook } from "../core/pipeline";
import { runBaseline } from "../eval/baseline";
import { evaluate } from "../eval/runEval";
import type { EvalMethodKey, EvalProgress, EvalRunPayload } from "../eval/evalProtocol";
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

async function handleRun(payload: EvalRunPayload) {
  const { evalBundle, unprunedBundle } = await ensureBundles(payload);
  let runSeq = 0;

  const runPixieOn = (bundle: GraphBundle, tag: string) => (input: Parameters<typeof runPipeline>[0]) => {
    runSeq += 1;
    const result = runPipeline(input, "pixie", payload.params, `eval_${tag}_${runSeq}`, {
      graphIndex: bundle.graphIndex,
      books: (keys) => keys.flatMap((k) => bundle.books.get(k) ?? []),
      vectors: (id) => bundle.vectors.get(id),
      now: () => performance.now() + performance.timeOrigin,
    });
    return result.recommendations.map((r) => r.book.id);
  };

  postProgress({ stage: "running", done: 0, total: payload.lists.length });

  return evaluate<EvalMethodKey>(
    payload.lists,
    {
      pixie: runPixieOn(evalBundle, "pixie"),
      pixie_unpruned: runPixieOn(unprunedBundle, "pixie_unpruned"),
      baseline: (input) =>
        runBaseline(
          input,
          { works: evalBundle.works, vectorOf: (id) => evalBundle.vectors.get(id) },
          { k: payload.params.k, lambda: payload.params.lambda },
        ),
    },
    {
      q: payload.q,
      k: payload.params.k,
      graphVersion: evalBundle.graphIndex.version,
      seed: payload.seed,
      resamples: payload.resamples,
      onProgress: (done, total) => {
        postProgress({ stage: "running", done, total });
      },
    },
  );
}

self.onmessage = async (event: MessageEvent<Request>) => {
  const { id, type, payload } = event.data;
  let response: Response;
  try {
    if (type !== "run") throw new Error(`unknown request: ${type}`);
    response = { id, ok: true, result: await handleRun(payload as EvalRunPayload) };
  } catch (error) {
    response = { id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(response);
};
