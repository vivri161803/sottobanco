import { beforeEach, describe, expect, it, vi } from "vitest";
import { modelDownloadHTML, modelDownloadPercent, modelDownloadVisible } from "../screens/modelDownload";

const state = vi.hoisted(() => ({
  env: { backends: { onnx: { wasm: {} as Record<string, unknown> } } } as Record<string, any>,
  pipeline: undefined as any,
}));

vi.mock("@huggingface/transformers", () => ({
  env: state.env,
  pipeline: (...args: unknown[]) => state.pipeline(...args),
}));

const extractor = async () => ({ data: new Float32Array([1, 0]) });

beforeEach(() => {
  vi.resetModules();
  state.env.backends = { onnx: { wasm: {} } };
  state.pipeline = vi.fn(async (_task: string, _model: string, options: { progress_callback?: (info: unknown) => void }) => {
    options.progress_callback?.({ status: "download", name: "m", file: "onnx/model_quantized.onnx" });
    options.progress_callback?.({ status: "progress", name: "m", file: "onnx/model_quantized.onnx", progress: 50, loaded: 59, total: 118 });
    options.progress_callback?.({ status: "progress_total", name: "m", progress: 25, loaded: 34_000_000, total: 135_000_000, files: {} });
    options.progress_callback?.({ status: "progress_total", name: "m", progress: 100, loaded: 135_000_000, total: 135_000_000, files: {} });
    return extractor;
  });
});

describe("download del modello per la ricerca per gusto", () => {
  it("la prima ricerca riporta l'avanzamento complessivo del download", async () => {
    const { encodeQuery } = await import("./encoder");
    const seen: { loaded: number; total: number }[] = [];
    await encodeQuery("something cosy", (p) => seen.push(p));
    expect(seen).toEqual([
      { loaded: 34_000_000, total: 135_000_000 },
      { loaded: 135_000_000, total: 135_000_000 },
    ]);
  });

  it("con il modello già caricato non arriva nessun avanzamento", async () => {
    const { encodeQuery } = await import("./encoder");
    await encodeQuery("first");
    const seen: unknown[] = [];
    await encodeQuery("second", (p) => seen.push(p));
    expect(seen).toEqual([]);
    expect(state.pipeline).toHaveBeenCalledTimes(1);
  });

  it("totalProgress ignora gli eventi dei singoli file e i totali non validi", async () => {
    const { totalProgress } = await import("./encoder");
    expect(totalProgress({ status: "progress", loaded: 1, total: 2 })).toBeNull();
    expect(totalProgress({ status: "progress_total", loaded: 5, total: 0 })).toBeNull();
    expect(totalProgress(null)).toBeNull();
    expect(totalProgress({ status: "progress_total", loaded: 12, total: 10 })).toEqual({ loaded: 10, total: 10 });
  });

  it("la barra usa lo stile delle altre barre e mostra percentuale e MB", () => {
    const html = modelDownloadHTML({ loaded: 34_000_000, total: 135_000_000 });
    expect(html).toContain("sb-phase__track");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="25"');
    expect(html).toContain("width:25%");
    expect(html).toContain("34 of 135 MB");
    expect(html).toContain("Downloading the language model");
    expect(html).toMatch(/once/);
  });

  it("la barra sparisce quando il download è finito", () => {
    expect(modelDownloadVisible(null)).toBe(false);
    expect(modelDownloadVisible({ loaded: 10, total: 135 })).toBe(true);
    expect(modelDownloadVisible({ loaded: 135, total: 135 })).toBe(false);
    expect(modelDownloadPercent({ loaded: 67.5, total: 135 })).toBe(50);
  });
});
