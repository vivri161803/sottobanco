import { env, pipeline } from "@huggingface/transformers";

export const ENCODER_MODEL = "Xenova/multilingual-e5-small";
export const QUERY_PREFIX = "query: ";
export const PASSAGE_PREFIX = "passage: ";
const ORT_RUNTIME = "ort-wasm-simd-threaded.asyncify";

type Extractor = (text: string, options: { pooling: "mean"; normalize: boolean }) => Promise<{ data: Float32Array }>;

let extractor: Promise<Extractor> | null = null;

function runtimeBase(): string {
  return `${import.meta.env.BASE_URL}ort/`;
}

function loadExtractor(): Promise<Extractor> {
  extractor ??= (async () => {
    const base = runtimeBase();
    env.backends.onnx.wasm!.wasmPaths = { mjs: `${base}${ORT_RUNTIME}.mjs`, wasm: `${base}${ORT_RUNTIME}.wasm` };
    const loaded = await pipeline("feature-extraction", ENCODER_MODEL, { dtype: "q8" });
    return loaded as unknown as Extractor;
  })().catch((error: unknown) => {
    extractor = null;
    throw error;
  });
  return extractor;
}

async function embed(text: string): Promise<Float32Array> {
  const run = await loadExtractor();
  const output = await run(text, { pooling: "mean", normalize: true });
  return output.data;
}

export function encodeQuery(text: string): Promise<Float32Array> {
  return embed(QUERY_PREFIX + text);
}

export function encodePassage(text: string): Promise<Float32Array> {
  return embed(PASSAGE_PREFIX + text);
}
