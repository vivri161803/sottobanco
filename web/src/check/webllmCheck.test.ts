import { describe, expect, it, vi } from "vitest";
import type { LlmMessage, LlmRequest, WebLlmEngine } from "../core/llm";
import { LLM_MAX_TOKENS } from "../core/llm";
import { fixtureSnapshot } from "../test/fixtureGraph";
import {
  CHECK_RUNS,
  CHECK_THRESHOLD,
  WEBLLM_CANDIDATES,
  checkModel,
  checkPrompts,
  isValidExplainerReply,
  pickModel,
} from "./webllmCheck";

const VALID = JSON.stringify({ rec: [{ id: "OL1W", text: "Fits you [r1c1].", cited: ["r1c1"] }] });
const snap = fixtureSnapshot();

const prompts = (n: number): LlmMessage[][] =>
  Array.from({ length: n }, (_, i) => [
    { role: "system", content: "s" },
    { role: "user", content: `u${i}` },
  ]);

function fakeEngine(reply: (i: number, request: LlmRequest) => Promise<string | null>, clock?: { t: number }, step = 0) {
  const requests: LlmRequest[] = [];
  const create = vi.fn(async (request: LlmRequest) => {
    const i = requests.length;
    requests.push(request);
    if (clock) clock.t += step;
    return { choices: [{ message: { content: await reply(i, request) } }] };
  });
  const engine: WebLlmEngine = { chat: { completions: { create } } };
  return { engine, create, requests };
}

describe("webllmCheck", () => {
  it("T31-A3 candidates are the five models from the smallest", () => {
    expect([...WEBLLM_CANDIDATES]).toEqual([
      "SmolLM2-135M-Instruct-q0f16-MLC",
      "SmolLM2-360M-Instruct-q4f16_1-MLC",
      "Qwen2.5-0.5B-Instruct-q4f16_1-MLC",
      "Llama-3.2-1B-Instruct-q4f16_1-MLC",
      "Qwen2.5-1.5B-Instruct-q4f16_1-MLC",
    ]);
  });

  it("T31-A3 twenty runs and threshold nineteen", () => {
    expect(CHECK_RUNS).toBe(20);
    expect(CHECK_THRESHOLD).toBe(19);
  });

  it("T31-A3 checkPrompts returns the requested number of system and user message pairs", () => {
    const out = checkPrompts(snap, 5);
    expect(out).toHaveLength(5);
    for (const messages of out) {
      expect(messages.map((m) => m.role)).toEqual(["system", "user"]);
      expect(messages[1].content).toMatch(/<data>[\s\S]*<\/data>/);
      expect(messages[1].content).toMatch(/"id": "r\d+c\d+"/);
    }
  });

  it("T31-A3 checkPrompts defaults to twenty sets", () => {
    expect(checkPrompts(snap)).toHaveLength(20);
  });

  it("T31-A3 checkPrompts is deterministic with the same seed", () => {
    expect(checkPrompts(snap, 5, 7)).toEqual(checkPrompts(snap, 5, 7));
    expect(checkPrompts(snap, 5)).toEqual(checkPrompts(snap, 5, 42));
  });

  it("T31-A3 checkPrompts changes with another seed", () => {
    expect(checkPrompts(snap, 5, 1)).not.toEqual(checkPrompts(snap, 5, 2));
  });

  it("T31-A3 isValidExplainerReply accepts a well formed reply", () => {
    expect(isValidExplainerReply(VALID)).toBe(true);
    expect(isValidExplainerReply('{"rec": []}')).toBe(true);
  });

  it("T31-A3 isValidExplainerReply rejects malformed replies", () => {
    expect(isValidExplainerReply(null)).toBe(false);
    expect(isValidExplainerReply("not json")).toBe(false);
    expect(isValidExplainerReply("{}")).toBe(false);
    expect(isValidExplainerReply('{"rec": "x"}')).toBe(false);
    expect(isValidExplainerReply("[]")).toBe(false);
    expect(isValidExplainerReply('{"rec": [{"id": "a", "text": "t"}]}')).toBe(false);
    expect(isValidExplainerReply('{"rec": [{"id": "a", "text": "t", "cited": [1]}]}')).toBe(false);
    expect(isValidExplainerReply('{"rec": [{"id": "a", "text": 3, "cited": []}]}')).toBe(false);
    expect(isValidExplainerReply('{"rec": [{"text": "t", "cited": []}]}')).toBe(false);
  });

  it("T31-A3 checkModel counts valid replies out of twenty", async () => {
    const { engine } = fakeEngine(async (i) => (i < 18 ? VALID : "oops"));
    const r = await checkModel("m", engine, prompts(20));
    expect(r.model).toBe("m");
    expect(r.valid).toBe(18);
    expect(r.total).toBe(20);
  });

  it("T31-A3 checkModel counts a rejected request as invalid", async () => {
    const { engine } = fakeEngine(async (i) => {
      if (i === 3) throw new Error("boom");
      return VALID;
    });
    const r = await checkModel("m", engine, prompts(5));
    expect(r.valid).toBe(4);
    expect(r.total).toBe(5);
  });

  it("T31-A3 checkModel sends each set once with the client request shape", async () => {
    const sets = prompts(4);
    const { engine, create, requests } = fakeEngine(async () => "bad");
    await checkModel("m", engine, sets);
    expect(create).toHaveBeenCalledTimes(4);
    requests.forEach((request, i) => {
      expect(request.messages).toEqual(sets[i]);
      expect(request.temperature).toBe(0);
      expect(request.max_tokens).toBe(LLM_MAX_TOKENS);
      expect(request.response_format).toEqual({ type: "json_object" });
    });
  });

  it("T31-A3 checkModel reports the mean time per reply", async () => {
    const clock = { t: 1000 };
    const { engine } = fakeEngine(async () => VALID, clock, 100);
    const r = await checkModel("m", engine, prompts(5), () => clock.t);
    expect(r.ms).toBeCloseTo(100, 5);
  });

  it("T31-A3 pickModel returns the first model at or above the threshold", () => {
    const results = [
      { model: "a", valid: 12 },
      { model: "b", valid: 19 },
      { model: "c", valid: 20 },
    ];
    expect(pickModel(results)).toBe("b");
    expect(pickModel(results, 20)).toBe("c");
  });

  it("T31-A3 pickModel returns null when no model reaches the threshold", () => {
    expect(pickModel([{ model: "a", valid: 18 }, { model: "b", valid: 3 }])).toBeNull();
    expect(pickModel([])).toBeNull();
  });
});
