import { describe, expect, it } from "vitest";
import { evidenceSnapshot } from "../test/evidenceFixture";
import { buildGraphIndex } from "./graphIndex";
import { pathText } from "./pathText";

const graph = buildGraphIndex(evidenceSnapshot());

describe("pathText", () => {
  it("T19-A4 writes a book-author-book path in words", () => {
    const text = pathText({ id: "p1", seed: "SEEDW", nodes: ["SEEDW", "author:AX", "BOOKW"], weight: 1 }, graph);
    expect(text).toBe("Book A —written by→ Author X ←written by— Book B");
  });
});
