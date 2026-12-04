import { describe, expect, it } from "vitest";
import { togNotebookHTML } from "./togNotebook";
import type { TogStepView } from "../app/togSteps";

const step = (over: Partial<TogStepView> = {}): TogStepView => ({
  i: 1, cypher: [], chosen: ["OL4W"], pruned: [], frontier: ["OL1W"], bridges: [], books: ["OL4W"], ...over,
});

describe("T62 caratterizzazione del taccuino", () => {
  it("il titolo del taccuino resta The bookseller's notebook", () => {
    expect(togNotebookHTML([step()], (k) => k)).toContain("The bookseller's notebook");
  });

  it("senza passi il taccuino dice che parte dai libri scelti", () => {
    expect(togNotebookHTML([], (k) => k)).toContain("Starting from your books…");
  });

  it("i passi restano in ordine", () => {
    const html = togNotebookHTML([step({ i: 1 }), step({ i: 2 })], (k) => k);
    expect(html.indexOf("Step 1")).toBeLessThan(html.indexOf("Step 2"));
  });
});
