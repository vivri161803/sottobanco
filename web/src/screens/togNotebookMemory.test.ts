import { describe, expect, it } from "vitest";
import { runNotebookHTML, togNotebookHTML } from "./togNotebook";
import type { TogStepView } from "../app/togSteps";

const labels: Record<string, string> = {
  OL1W: "Seed One", OL2W: "Seed Two", OL4W: "Found Book", OL5W: "Dropped Book",
  "subject:s1": "Chosen Subject", "subject:s2": "Dropped Subject",
};
const label = (k: string) => labels[k] ?? k;
const CYPHER = "MATCH (b:Book) WHERE b.key IN $frontier AND 1 < 2 RETURN b";
const MEMORY = "likes: Dune, Emma; dislikes: Ulysses; subjects: Space opera";

const view = (over: Partial<TogStepView> = {}): TogStepView => ({
  i: 1, cypher: [CYPHER], chosen: ["subject:s1", "OL4W"], pruned: ["subject:s2", "OL5W"],
  frontier: ["OL1W", "OL2W"], bridges: ["subject:s1"], books: ["OL4W"], ...over,
});

const outsideDialogs = (html: string) => html.replace(/<dialog\b[\s\S]*?<\/dialog>/g, "");
const dialogOf = (html: string, attr: string): string => {
  const m = html.match(new RegExp(`<dialog\\b[^>]*${attr}[^>]*>[\\s\\S]*?</dialog>`));
  return m ? m[0] : "";
};

describe("riquadro della memoria", () => {
  it("T62-A1 il riquadro compare prima dei passi con il riassunto così com'è", () => {
    const html = togNotebookHTML([view()], label, undefined, MEMORY);
    expect(html).toContain("The bookseller remembers…");
    expect(html).toContain(MEMORY);
    expect(html.indexOf("The bookseller remembers…")).toBeLessThan(html.indexOf("Step 1"));
  });

  it("T62-A1 il riassunto della memoria è escapato", () => {
    const html = togNotebookHTML([view()], label, undefined, "likes: <b>x</b>");
    expect(html).not.toContain("<b>x</b>");
    expect(html).toContain("&lt;b&gt;x");
  });

  it("T62-A2 con memoria vuota il riquadro dice che il libraio non ricorda ancora niente", () => {
    const html = togNotebookHTML([view()], label, undefined, "");
    expect(html).toContain("The bookseller remembers…");
    expect(html).toMatch(/doesn't remember anything yet/i);
    expect(html).toMatch(/I like it/);
    expect(html).toMatch(/Not for me/);
  });

  it("T62-A3 il riquadro ha un pulsante info e un dialog con la spiegazione", () => {
    const html = togNotebookHTML([view()], label, undefined, MEMORY);
    expect(html).toMatch(/<button\b[^>]*data-memory-info/);
    const dlg = dialogOf(html, "data-memory-dialog");
    expect(dlg).not.toBe("");
    expect(dlg).toMatch(/summary of your past sessions/i);
    expect(dlg).toMatch(/without an LLM/i);
    expect(dlg).toMatch(/pruning the bridges at each hop/i);
    expect(dlg).toMatch(/final ranking/i);
  });
});

describe("passi del taccuino", () => {
  it("T62-A4 fuori dalla finestra il passo mostra solo Step n, i libri scelti e il pulsante", () => {
    const out = outsideDialogs(togNotebookHTML([view()], label, undefined, MEMORY));
    expect(out).toMatch(/Step 1/);
    expect(out).toContain("Found Book");
    expect(out).toMatch(/<button\b[^>]*data-step-open="1"/);
    expect(out).not.toContain("Seed One");
    expect(out).not.toContain("Seed Two");
    expect(out).not.toContain("Dropped Book");
    expect(out).not.toContain("Dropped Subject");
    expect(out).not.toContain("Chosen Subject");
    expect(out).not.toContain("MATCH (b:Book)");
  });

  it("T62-A4 ogni passo ha il suo pulsante", () => {
    const out = outsideDialogs(togNotebookHTML([view({ i: 1 }), view({ i: 2 })], label, undefined, MEMORY));
    expect(out).toMatch(/data-step-open="1"/);
    expect(out).toMatch(/data-step-open="2"/);
  });

  it("T62-A5 la finestra del passo contiene frontiera, ponti, messi da parte e query", () => {
    const html = togNotebookHTML([view()], label, undefined, MEMORY);
    const dlg = dialogOf(html, 'data-step-dialog="1"');
    expect(dlg).not.toBe("");
    expect(dlg).toContain("Seed One");
    expect(dlg).toContain("Seed Two");
    expect(dlg).toContain("Chosen Subject");
    expect(dlg).toContain("Dropped Subject");
    expect(dlg).toContain("Dropped Book");
    expect(dlg).toContain("b.key IN $frontier AND 1 &lt; 2 RETURN b");
  });

  it("T62-A5 la finestra si chiude con un pulsante in un form method dialog", () => {
    const html = togNotebookHTML([view()], label, undefined, MEMORY);
    const dlg = dialogOf(html, 'data-step-dialog="1"');
    expect(dlg).toMatch(/<form\b[^>]*method="dialog"[^>]*>[\s\S]*<button\b[\s\S]*<\/form>/);
  });

  it("T62-A5 ogni passo ha la propria finestra", () => {
    const html = togNotebookHTML([view({ i: 1 }), view({ i: 2, frontier: ["OL4W"] })], label, undefined, MEMORY);
    expect(dialogOf(html, 'data-step-dialog="1"')).not.toBe("");
    expect(dialogOf(html, 'data-step-dialog="2"')).not.toBe("");
  });
});

describe("runNotebookHTML", () => {
  it("T62-A6 per un run Pixie il riquadro della memoria non c'è", () => {
    expect(runNotebookHTML("pixie", [], label, { memory: MEMORY })).toBe("");
    expect(runNotebookHTML("pixie", [view()], label, {})).toBe("");
  });

  it("T62-A1 per un run ToG il taccuino ha il riquadro con la memoria", () => {
    const html = runNotebookHTML("tog", [view()], label, { memory: MEMORY });
    expect(html).toContain("The bookseller's notebook");
    expect(html).toContain("The bookseller remembers…");
    expect(html).toContain(MEMORY);
  });

  it("T62-A2 per un run ToG con memoria vuota il riquadro c'è", () => {
    const html = runNotebookHTML("tog", [view()], label, { memory: "" });
    expect(html).toContain("The bookseller remembers…");
    expect(html).toMatch(/doesn't remember anything yet/i);
  });
});
