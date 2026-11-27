import { beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const state = vi.hoisted(() => ({
  env: { backends: { onnx: { wasm: {} as Record<string, unknown> } } } as Record<string, any>,
  extractor: undefined as any,
  pipeline: undefined as any,
}));

vi.mock("@huggingface/transformers", () => ({
  env: state.env,
  pipeline: (...args: unknown[]) => state.pipeline(...args),
}));

const QUERY = "I feel down today, something to feel less alone";

const texts = (calls: unknown[][]) => calls.flatMap((c) => ([] as string[]).concat(c[0] as string | string[]));

beforeEach(() => {
  vi.resetModules();
  state.env.backends = { onnx: { wasm: {} } };
  delete state.env.useBrowserCache;
  state.extractor = vi.fn(async () => ({ data: new Float32Array([0.6, 0.8, 0]) }));
  state.pipeline = vi.fn(async () => state.extractor);
});

describe("encoder", () => {
  it("T21-A1 the query is encoded with the query: prefix", async () => {
    const { encodeQuery } = await import("./encoder");
    const v = await encodeQuery(QUERY);
    expect(texts(state.extractor.mock.calls)).toEqual([`query: ${QUERY}`]);
    expect(Array.from(v)).toEqual([expect.closeTo(0.6, 5), expect.closeTo(0.8, 5), 0]);
  });

  it("T21-A1 the text of a book is encoded with the passage: prefix", async () => {
    const { encodePassage } = await import("./encoder");
    await encodePassage("Dune. A desert planet and a prophecy.");
    expect(texts(state.extractor.mock.calls)).toEqual(["passage: Dune. A desert planet and a prophecy."]);
  });

  it("T21-A1 the extractor asks for normalized mean pooling", async () => {
    const { encodeQuery } = await import("./encoder");
    await encodeQuery(QUERY);
    expect(state.extractor.mock.calls[0][1]).toMatchObject({ pooling: "mean", normalize: true });
  });

  it("T21-A2 runtime files point at the app itself and not at a CDN", async () => {
    const { encodeQuery } = await import("./encoder");
    await encodeQuery(QUERY);
    const wasmPaths = state.env.backends.onnx.wasm.wasmPaths;
    expect(wasmPaths).toBeDefined();
    const serialized = JSON.stringify(wasmPaths);
    expect(serialized).toContain(import.meta.env.BASE_URL + "ort/");
    expect(serialized).not.toMatch(/jsdelivr|cdn|https?:\/\//);
  });

  it("T21-A2 the runtime is configured before the model is requested", async () => {
    let seen: unknown;
    state.pipeline = vi.fn(async () => {
      seen = state.env.backends.onnx.wasm.wasmPaths;
      return state.extractor;
    });
    const { encodeQuery } = await import("./encoder");
    await encodeQuery(QUERY);
    expect(seen).toBeDefined();
  });

  it("T21-A2 only the quantized 8 bit multilingual-e5-small model is requested", async () => {
    const { encodeQuery } = await import("./encoder");
    await encodeQuery(QUERY);
    expect(state.pipeline).toHaveBeenCalledTimes(1);
    const [task, model, options] = state.pipeline.mock.calls[0];
    expect(task).toBe("feature-extraction");
    expect(model).toBe("Xenova/multilingual-e5-small");
    expect(options).toMatchObject({ dtype: "q8" });
  });

  it("T21-A2 the query text never appears in what is used to download the model", async () => {
    const { encodeQuery } = await import("./encoder");
    await encodeQuery(QUERY);
    expect(JSON.stringify(state.pipeline.mock.calls)).not.toContain("alone");
    expect(JSON.stringify(state.env)).not.toContain("alone");
    expect(texts(state.extractor.mock.calls).join(" ")).toContain("alone");
  });

  it("T21-A2 after the first use the model is not requested again", async () => {
    const { encodeQuery, encodePassage } = await import("./encoder");
    await encodeQuery("first");
    await encodeQuery("second");
    await encodePassage("third");
    expect(state.pipeline).toHaveBeenCalledTimes(1);
    expect(state.extractor).toHaveBeenCalledTimes(3);
  });

  it("T21-A2 concurrent first calls share a single model load", async () => {
    const { encodeQuery } = await import("./encoder");
    await Promise.all([encodeQuery("a"), encodeQuery("b"), encodeQuery("c")]);
    expect(state.pipeline).toHaveBeenCalledTimes(1);
  });

  it("T21-A2 the browser cache of the library is not disabled", async () => {
    const { encodeQuery } = await import("./encoder");
    await encodeQuery(QUERY);
    expect(state.env.useBrowserCache).not.toBe(false);
  });

  it("T21-A2 the model is not loaded just by importing the module", async () => {
    await import("./encoder");
    expect(state.pipeline).not.toHaveBeenCalled();
  });
});

describe("copy-ort script", () => {
  it("T21-A2 copyOrt copies the runtime wasm and mjs files into the destination folder", async () => {
    const root = mkdtempSync(join(tmpdir(), "copy-ort-"));
    const src = join(root, "dist");
    const dest = join(root, "public", "ort");
    mkdirSync(src, { recursive: true });
    writeFileSync(join(src, "ort-wasm-simd-threaded.wasm"), "WASM-BYTES");
    writeFileSync(join(src, "ort-wasm-simd-threaded.mjs"), "export default 1;");
    const scriptPath = new URL("../../scripts/copy-ort.mjs", import.meta.url).href;
    const mod = await import(scriptPath);
    await mod.copyOrt(src, dest);
    expect(readFileSync(join(dest, "ort-wasm-simd-threaded.wasm"), "utf8")).toBe("WASM-BYTES");
    expect(readFileSync(join(dest, "ort-wasm-simd-threaded.mjs"), "utf8")).toBe("export default 1;");
    expect(existsSync(dest)).toBe(true);
  });
});
