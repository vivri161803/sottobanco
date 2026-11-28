import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findTasteSeeds } from "./taste";
import { TASTE_CANDIDATES } from "../core/taste";
import { state } from "./state";

const PHRASE = "something quiet and melancholy about the sea";
const VECTOR = [0.1, 0.2, 0.3];

function clients(searchVector: (payload: { vector: number[]; k: number }) => Promise<{ key: string; score: number }[]>) {
  const log: { type: string; payload: unknown }[] = [];
  const relate = {
    request: async (type: "searchVector", payload: { vector: number[]; k: number }) => {
      log.push({ type, payload });
      return searchVector(payload);
    },
  };
  const algo = {
    request: async (type: string, payload: unknown) => {
      log.push({ type, payload });
      if (type === "encode") return { vector: VECTOR };
      return { seeds: ["OL3W", "OL1W", "OL9W"] };
    },
  };
  return { log, deps: { relate, algo } as unknown as Parameters<typeof findTasteSeeds>[2] };
}

const fetchSpy = vi.fn(() => {
  throw new Error("network request in T22");
});

beforeEach(() => {
  fetchSpy.mockClear();
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("findTasteSeeds", () => {
  it("T22-A1 encodes the phrase and asks Relate for the 50 nearest books", async () => {
    const { log, deps } = clients(async () => [{ key: "OL3W", score: 0.9 }, { key: "OL1W", score: 0.8 }]);
    await findTasteSeeds(PHRASE, 3, deps);
    expect(log[0]).toEqual({ type: "encode", payload: { text: PHRASE } });
    expect(log[1]).toEqual({ type: "searchVector", payload: { vector: VECTOR, k: TASTE_CANDIDATES } });
    expect(TASTE_CANDIDATES).toBe(50);
  });

  it("T22-A1 passes the Relate candidates to tasteSeeds and returns seeds and vector", async () => {
    const { log, deps } = clients(async () => [{ key: "OL3W", score: 0.9 }, { key: "OL1W", score: 0.8 }]);
    const out = await findTasteSeeds(PHRASE, 3, deps);
    expect(log[2]).toEqual({ type: "tasteSeeds", payload: { vector: VECTOR, candidates: ["OL3W", "OL1W"], count: 3 } });
    expect(out).toEqual({ seeds: ["OL3W", "OL1W", "OL9W"], vector: VECTOR });
  });

  it("T22-A1 the phrase reaches only the encoder and never the network", async () => {
    const { log, deps } = clients(async () => [{ key: "OL3W", score: 0.9 }]);
    await findTasteSeeds(PHRASE, 3, deps);
    for (const call of log.filter((c) => c.type !== "encode")) {
      expect(JSON.stringify(call.payload)).not.toContain("melancholy");
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("T22-A3 when Relate rejects tasteSeeds computes the candidates itself", async () => {
    const { log, deps } = clients(async () => {
      throw new Error("no vector index");
    });
    const out = await findTasteSeeds(PHRASE, 3, deps);
    expect(log.at(-1)).toEqual({ type: "tasteSeeds", payload: { vector: VECTOR, candidates: null, count: 3 } });
    expect(out.seeds).toEqual(["OL3W", "OL1W", "OL9W"]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("counter mode", () => {
  it("T22-A1 the counter starts in taste mode", () => {
    expect(state.counter.mode).toBe("taste");
  });
});
