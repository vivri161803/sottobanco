import { describe, expect, it } from "vitest";
import { togNotebookHTML } from "./togNotebook";
import type { TogStepView } from "../app/togSteps";

const labels: Record<string, string> = {
  OL1W: "Seed One", OL2W: "Seed Two", OL4W: "Found Book", OL5W: "Dropped Book",
  "subject:s1": "Chosen Subject", "subject:s2": "Dropped Subject",
};
const label = (k: string) => labels[k] ?? k;
const CYPHER = "MATCH (b:Book) WHERE b.key IN $frontier AND 1 < 2 RETURN b";

const view = (over: Partial<TogStepView> = {}): TogStepView => ({
  i: 1, cypher: [CYPHER], chosen: ["subject:s1", "OL4W"], pruned: ["subject:s2", "OL5W"],
  frontier: ["OL1W", "OL2W"], bridges: ["subject:s1"], books: ["OL4W"], ...over,
});

describe("togNotebookHTML", () => {
  it("T38-A1 il pannello mostra la frontiera del passo con le etichette", () => {
    const html = togNotebookHTML([view()], label);
    expect(html).toContain("Seed One");
    expect(html).toContain("Seed Two");
  });

  it("T38-A1 il pannello mostra ponti e libri scelti", () => {
    const html = togNotebookHTML([view()], label);
    expect(html).toContain("Chosen Subject");
    expect(html).toContain("Found Book");
  });

  it("T38-A1 il pannello mostra i rami potati", () => {
    const html = togNotebookHTML([view()], label);
    expect(html).toContain("Dropped Subject");
    expect(html).toContain("Dropped Book");
  });

  it("T38-A1 il pannello mostra le query Cypher eseguite con il testo escapato", () => {
    const html = togNotebookHTML([view({ cypher: [CYPHER, "RETURN 2"] })], label);
    expect(html).toContain("b.key IN $frontier AND 1 &lt; 2 RETURN b");
    expect(html).toContain("RETURN 2");
    expect(html).not.toContain("1 < 2");
  });

  it("T38-A1 ogni passo ha il suo blocco numerato", () => {
    const html = togNotebookHTML([view({ i: 1 }), view({ i: 2, frontier: ["OL4W"] })], label);
    expect(html).toMatch(/Step 1/);
    expect(html).toMatch(/Step 2/);
  });

  it("T38-A1 le etichette sono escapate", () => {
    const html = togNotebookHTML([view({ frontier: ["x"] })], (k) => (k === "x" ? "<b>evil</b>" : k));
    expect(html).not.toContain("<b>evil</b>");
    expect(html).toContain("&lt;b&gt;evil");
  });
});
