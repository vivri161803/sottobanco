import { env, pipeline } from "@huggingface/transformers";

export const ENCODER_MODEL = "Xenova/multilingual-e5-small";
export const QUERY_PREFIX = "query: ";
export const PASSAGE_PREFIX = "passage: ";
const ORT_RUNTIME = "ort-wasm-simd-threaded.asyncify";

type Extractor = (text: string, options: { pooling: "mean"; normalize: boolean }) => Promise<{ data: Float32Array }>;

export interface DownloadProgress {
  loaded: number;
  total: number;
}

export type OnDownloadProgress = (progress: DownloadProgress) => void;

let extractor: Promise<Extractor> | null = null;
let progressListener: OnDownloadProgress | null = null;

export function totalProgress(info: unknown): DownloadProgress | null {
  if (typeof info !== "object" || info === null) return null;
  const event = info as { status?: unknown; loaded?: unknown; total?: unknown };
  if (event.status !== "progress_total") return null;
  const loaded = Number(event.loaded);
  const total = Number(event.total);
  if (!Number.isFinite(loaded) || !Number.isFinite(total) || total <= 0) return null;
  return { loaded: Math.min(loaded, total), total };
}

function runtimeBase(): string {
  return `${import.meta.env.BASE_URL}ort/`;
}

function loadExtractor(): Promise<Extractor> {
  extractor ??= (async () => {
    const base = runtimeBase();
    env.backends.onnx.wasm!.wasmPaths = { mjs: `${base}${ORT_RUNTIME}.mjs`, wasm: `${base}${ORT_RUNTIME}.wasm` };
    const loaded = await pipeline("feature-extraction", ENCODER_MODEL, {
      dtype: "q8",
      progress_callback: (info: unknown) => {
        const progress = totalProgress(info);
        if (progress) progressListener?.(progress);
      },
    });
    return loaded as unknown as Extractor;
  })().catch((error: unknown) => {
    extractor = null;
    throw error;
  });
  return extractor;
}

async function embed(text: string, onProgress?: OnDownloadProgress): Promise<Float32Array> {
  progressListener = onProgress ?? null;
  let run: Extractor;
  try {
    run = await loadExtractor();
  } finally {
    progressListener = null;
  }
  const output = await run(text, { pooling: "mean", normalize: true });
  return output.data;
}

export function encodeQuery(text: string, onProgress?: OnDownloadProgress): Promise<Float32Array> {
  return embed(QUERY_PREFIX + text, onProgress);
}

export function encodePassage(text: string): Promise<Float32Array> {
  return embed(PASSAGE_PREFIX + text);
}
