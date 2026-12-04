import type { TogStepView } from "../app/togSteps";
import { bridgeType } from "../core/snapshot";
import { esc } from "../lib/explain";

const KIND_GLYPH = {
  author: "sb-kind--author",
  subject: "sb-kind--subject",
  list: "sb-kind--list",
} as const;

function stepSummary(st: TogStepView, label: (key: string) => string): string {
  if (st.pending) {
    return `<span class="t-small t-faint">In progress…</span>`;
  }
  if (st.books.length === 0) {
    return `<span class="t-small t-faint">No books chosen</span>`;
  }
  return `<span class="t-small">${st.books.map((k) => `<em>${esc(label(k))}</em>`).join(", ")}</span>`;
}

function stepDetailsHTML(st: TogStepView, label: (key: string) => string): string {
  const frontier = st.frontier.length
    ? `<div class="sb-step__frontier"><span class="sc t-faint">Frontier</span> <span class="t-small">${st.frontier.map((k) => `<em>${esc(label(k))}</em>`).join(", ")}</span></div>`
    : "";
  const bridges = st.bridges.length
    ? `<span class="sc t-faint">Chosen bridges</span><div class="sb-bridges">${st.bridges
        .map((k) => {
          const kind = bridgeType(k);
          const glyph = kind ? KIND_GLYPH[kind] : "";
          return `<span class="sb-kind ${glyph}"></span><span><strong>${esc(label(k))}</strong></span><span class="sb-bridges__score"></span>`;
        })
        .join("")}</div>`
    : "";
  const books = st.books.length
    ? `<div class="sb-step__books"><span class="sc t-faint">Chosen books</span> <span class="t-small">${st.books.map((k) => `<em>${esc(label(k))}</em>`).join(", ")}</span></div>`
    : "";
  const pruned = st.pruned.length
    ? `<div class="sb-pruned"><span class="sc">Set aside</span>${st.pruned.map((k) => `<s>${esc(label(k))}</s>`).join("")}</div>`
    : "";
  const cypher = st.cypher.length
    ? `<details class="sb-cypher" open><summary>${st.cypher.length === 1 ? "Cypher query run" : `${st.cypher.length} Cypher queries run`}</summary>${st.cypher.map((q) => `<pre>${esc(q)}</pre>`).join("")}</details>`
    : "";
  const body = frontier + bridges + books + pruned + cypher || `<p class="t-small t-faint">Nothing to show yet.</p>`;
  return `<dialog class="sb-dialog sb-step-dialog" data-step-dialog="${st.i}" aria-labelledby="sb-step-dialog-${st.i}">
    <form method="dialog" class="sb-dialog__body">
      <h3 class="t-h3" id="sb-step-dialog-${st.i}">Step ${st.i}</h3>
      <div class="sb-step__body">${body}</div>
      <div class="sb-dialog__actions"><button class="sb-btn" value="close">Close</button></div>
    </form>
  </dialog>`;
}

function memoryHTML(memory: string): string {
  const text = memory
    ? `<p class="t-small sb-memory__text">${esc(memory)}</p>`
    : `<p class="t-small t-muted sb-memory__text">The bookseller doesn't remember anything yet. Your "I like it" and "Not for me" choices will build the memory.</p>`;
  return `<div class="sb-memory">
    <div class="g-between sb-memory__head"><span class="sc">The bookseller remembers…</span><button type="button" class="sb-btn sb-btn--sm sb-btn--quiet" data-memory-info aria-label="What is this memory?">Info</button></div>
    ${text}
    <dialog class="sb-dialog" data-memory-dialog aria-labelledby="sb-memory-dialog-t">
      <form method="dialog" class="sb-dialog__body">
        <h3 class="t-h3" id="sb-memory-dialog-t">The bookseller's memory</h3>
        <p class="t-small">The memory is a summary of your past sessions: the books you liked, the books you set aside and the subjects that come back. It is built from your saved choices with a query, without an LLM.</p>
        <p class="t-small">ToG uses it in two places: when pruning the bridges at each hop, and in the final ranking of the books.</p>
        <div class="sb-dialog__actions"><button class="sb-btn" value="close">Close</button></div>
      </form>
    </dialog>
  </div>`;
}

export function togNotebookHTML(
  steps: TogStepView[],
  label: (key: string) => string,
  activeStep?: number,
  memory?: string,
): string {
  const current = activeStep ?? steps[steps.length - 1]?.i;
  const blocks = steps
    .map((st) => {
      const active = current === st.i;
      const more = st.pending
        ? ""
        : `<button type="button" class="sb-btn sb-btn--sm sb-btn--quiet" data-step-open="${st.i}">Details</button>`;
      return `<div class="sb-step ${active ? "sb-step--active" : ""}">
        <div class="sb-step__head">
          <span class="sb-step__title"><span class="sc">Step ${st.i}</span></span>
          ${more}
        </div>
        <div class="sb-step__body">${stepSummary(st, label)}</div>
        ${st.pending ? "" : stepDetailsHTML(st, label)}
      </div>`;
    })
    .join("");
  return `<div class="sb-notebook">
    <h2 class="t-h3 g-inline"><span class="sb-icon sb-icon--24 sb-icon--tog"></span>The bookseller's notebook</h2>
    ${memory === undefined ? "" : memoryHTML(memory)}
    ${blocks || `<p class="t-small t-faint">Starting from your books…</p>`}
  </div>`;
}

export function runNotebookHTML(
  algo: "pixie" | "tog",
  steps: TogStepView[],
  label: (key: string) => string,
  options: { activeStep?: number; memory?: string },
): string {
  if (algo !== "tog") return "";
  return togNotebookHTML(steps, label, options.activeStep, options.memory ?? "");
}
