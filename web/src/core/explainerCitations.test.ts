import { describe, expect, it } from "vitest";
import { explainWithLlm, type ExplainerClient } from "./explainer";
import { explanationHTML } from "../lib/explain";
import type { RunResult } from "../types";

const result = (): RunResult => ({
  run: { id: "run_x", algo: "pixie", graph_version: "v", params: {}, started_at: "", duration_ms: 0, llm: { used: false, model: null, calls: 0 } },
  profile: { seeds: [{ id: "OL1W", title: "Seed", rank: 1, w: 1 }], languages: [], language_mode: "soft", genres: [] },
  recommendations: [{
    rank: 2,
    book: { id: "OL5W", title: "Book", authors: ["A"], languages: [], genre: "other", blurb: "" },
    score: 1, raw_score: 1,
    seeds: [{ id: "OL1W", share: 1 }], via: [], paths: [],
    claims: [
      { id: "c1", kind: "same_author", seed: "OL1W", via: "author:A", path: "p1", hint: "same author" },
      { id: "c2", kind: "same_subject", seed: "OL1W", via: "subject:sea", path: "p2", hint: "same subject" },
    ],
    explanation: { source: "template", text: "t", cited: [] },
  }],
  trace: { kind: "pixie", steps_total: 0, steps_per_seed: {}, early_stopped: false },
} as unknown as RunResult);

const client = (reply: unknown): ExplainerClient => ({ chatJson: async () => reply, calls: 1 });

describe("citations with several ids", () => {
  it("T33-A3 a reference with two ids becomes two clickable references", async () => {
    const out = await explainWithLlm(result(), client({ rec: [{ id: "OL5W", text: "Close in two ways [r2c1, r2c2].", cited: ["r2c1", "r2c2"] }] }), "m");
    const text = out.recommendations[0].explanation.text;
    expect(text).toBe("Close in two ways [c1][c2].");
    const html = explanationHTML(text, null);
    expect(html).toContain('data-claim="c1"');
    expect(html).toContain('data-claim="c2"');
  });
});
