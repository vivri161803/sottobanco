import type { TogStepView } from "../app/togSteps";
import { bridgeType } from "../core/snapshot";
import { esc } from "../lib/explain";

const KIND_GLYPH = {
  author: "sb-kind--author",
  subject: "sb-kind--subject",
  list: "sb-kind--list",
} as const;

function stepSummary(st: TogStepView): string {
  if (st.bridges.length === 0 && st.books.length === 0 && st.pruned.length === 0) {
    return "In progress…";
  }
  const b = `${st.bridges.length} ${st.bridges.length === 1 ? "bridge" : "bridges"}`;
  const k = `${st.books.length} ${st.books.length === 1 ? "book" : "books"}`;
  return `${b} · ${k}`;
}

export function togNotebookHTML(
  steps: TogStepView[],
  label: (key: string) => string,
  activeStep?: number,
): string {
  const current = activeStep ?? steps[steps.length - 1]?.i;
  const blocks = steps
    .map((st) => {
      const active = current === st.i;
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
        ? `<details class="sb-cypher"><summary>${st.cypher.length === 1 ? "Cypher query run" : `${st.cypher.length} Cypher queries run`}</summary>${st.cypher.map((q) => `<pre>${esc(q)}</pre>`).join("")}</details>`
        : "";
      return `<div class="sb-step ${active ? "sb-step--active" : ""}">
        <button type="button" class="sb-step__head" aria-expanded="${active}" data-step="${st.i}">
          <span class="sb-step__title"><span class="sc">Step ${st.i}</span></span>
          <span class="sb-step__sum">${stepSummary(st)}</span>
        </button>
        <div class="sb-step__body">${frontier}${bridges}${books}${pruned}${cypher}</div>
      </div>`;
    })
    .join("");
  return `<div class="sb-notebook">
    <h2 class="t-h3 g-inline"><span class="sb-icon sb-icon--24 sb-icon--tog"></span>The bookseller's notebook</h2>
    ${blocks || `<p class="t-small t-faint">Starting from your books…</p>`}
  </div>`;
}
