import { describe, expect, it, vi } from "vitest";
import { EVAL_STORE_NAME, ensureEvalStore } from "./evalStore";

type Req = (type: "status" | "import", payload: unknown) => Promise<unknown>;

describe("eval/evalStore", () => {
  it("T50-A1 il nome dello store di valutazione è diverso da quello della demo", () => {
    expect(EVAL_STORE_NAME).toBe("books-eval");
    expect(EVAL_STORE_NAME).not.toBe("books");
  });

  it("T50-A1 la prima volta importa il grafo di valutazione se lo store è vuoto", async () => {
    const request = vi.fn<Req>(async (type) => (type === "status" ? {} : { ok: true }));
    const res = await ensureEvalStore(request, "v1", "/eval.json.gz");
    expect(res).toEqual({ imported: true });
    expect(request).toHaveBeenCalledWith("import", { version: "v1-eval", url: "/eval.json.gz" });
  });

  it("T50-A1 importa se lo store ha la versione della demo", async () => {
    const request = vi.fn<Req>(async (type) => (type === "status" ? { version: "v1" } : {}));
    const res = await ensureEvalStore(request, "v1", "/eval.json.gz");
    expect(res.imported).toBe(true);
    expect(request.mock.calls.filter((c) => c[0] === "import")).toHaveLength(1);
  });

  it("T50-A1 dalla volta dopo non reimporta se la versione è già quella di valutazione", async () => {
    const request = vi.fn<Req>(async (type) => (type === "status" ? { version: "v1-eval" } : {}));
    const res = await ensureEvalStore(request, "v1", "/eval.json.gz");
    expect(res).toEqual({ imported: false });
    expect(request.mock.calls.some((c) => c[0] === "import")).toBe(false);
  });

  it("T50-A1 due aperture di fila importano una sola volta", async () => {
    let version: string | undefined;
    const request: Req = async (type, payload) => {
      if (type === "status") return { version };
      version = (payload as { version: string }).version;
      return {};
    };
    const first = await ensureEvalStore(request, "v2", "u");
    const second = await ensureEvalStore(request, "v2", "u");
    expect(first.imported).toBe(true);
    expect(second.imported).toBe(false);
  });
});
