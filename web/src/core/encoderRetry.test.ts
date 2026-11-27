import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  env: { backends: { onnx: { wasm: {} as Record<string, unknown> } } } as Record<string, any>,
  pipeline: undefined as any,
}));

vi.mock("@huggingface/transformers", () => ({
  env: state.env,
  pipeline: (...args: unknown[]) => state.pipeline(...args),
}));

beforeEach(() => {
  vi.resetModules();
  state.env.backends = { onnx: { wasm: {} } };
});

describe("encoder retry", () => {
  it("T21-A2 a failed model download is retried on the next use", async () => {
    const extractor = vi.fn(async () => ({ data: new Float32Array([1, 0]) }));
    state.pipeline = vi.fn()
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce(extractor);
    const { encodeQuery } = await import("./encoder");
    await expect(encodeQuery("first")).rejects.toThrow("network down");
    await expect(encodeQuery("second")).resolves.toEqual(new Float32Array([1, 0]));
    expect(state.pipeline).toHaveBeenCalledTimes(2);
  });
});
