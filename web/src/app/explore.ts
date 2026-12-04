import type { RelateRequests } from "../core/protocol";
import { esc } from "../lib/explain";
import { catalogueStatus } from "./catalogue";

export const EXPLORE_ROW_LIMIT = 200;

export interface ExploreExample {
  title: string;
  cypher: string;
}

export const EXPLORE_EXAMPLES: ExploreExample[] = [
  {
    title: "Demo sessions and run times",
    cypher: `MATCH (:User)-[:HAD]->(s:Session)-[:RAN]->(r:Run)
RETURN s.at, s.mode, s.query, r.algo, r.duration_ms
ORDER BY s.at, r.algo`,
  },
  {
    title: "Top Pixie recommendation paths",
    cypher: `MATCH (r:Run {algo: 'pixie'})-[:PRODUCED]->(rec:Rec {rank: 1})-[e:EVIDENCE]->(n)
RETURN r.id, rec.title, e.path, e.order, labels(n)[0] AS kind, coalesce(n.title, n.label) AS node
ORDER BY r.id, e.path, e.order`,
  },
  {
    title: "Books recommended by both Pixie and ToG",
    cypher: `MATCH (s:Session)-[:RAN]->(r:Run)-[:PRODUCED]->(:Rec)-[:OF]->(w:Work)
WITH s, w, collect(DISTINCT r.algo) AS algos
WHERE size(algos) = 2
RETURN s.at AS session, w.title
ORDER BY session`,
  },
  {
    title: "ToG Cypher queries per hop",
    cypher: `MATCH (r:Run {algo: 'tog'})-[st:STEP]->(step:Step)
RETURN r.id, st.i AS hop, step.cypher, step.chosen, step.pruned
ORDER BY r.id, hop`,
  },
  {
    title: "Likes and dislikes by algorithm",
    cypher: `MATCH (:User)-[f:FEEDBACK]->(rec:Rec)<-[:PRODUCED]-(r:Run)
RETURN rec.title, r.algo, f.value
ORDER BY f.at`,
  },
  {
    title: "Books linked to Fourth Wing",
    cypher: `MATCH (a:Work)-[e1]->(b)<-[e2]-(c:Work)
WHERE a.title STARTS WITH 'Fourth Wing' AND c <> a
RETURN type(e1) AS via, coalesce(b.label, b.key) AS shared, c.title AS other
LIMIT 20`,
  },
];

export interface ExploreRelate {
  request(type: "query", payload: RelateRequests["query"]["payload"]): Promise<RelateRequests["query"]["result"]>;
}

export type ExploreOutcome =
  | { ok: true; columns: string[]; rows: Record<string, unknown>[]; truncated: boolean }
  | { ok: false; kind: "rejected" | "error"; message: string };

const READ_ONLY_MESSAGE =
  "This screen is read-only. Queries that modify the store (CREATE, MERGE, SET, DELETE, REMOVE, DROP) are not allowed.";

const WRITE_CLAUSE = /\b(?:CREATE|MERGE|SET|DELETE|DETACH|REMOVE|DROP)\b/i;

function stripLiteralsAndComments(cypher: string): string {
  return cypher.replace(
    /\/\/[^\n]*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:``|[^`])*`/g,
    " ",
  );
}

export async function runExploreQuery(relate: ExploreRelate, cypher: string): Promise<ExploreOutcome> {
  if (WRITE_CLAUSE.test(stripLiteralsAndComments(cypher))) {
    return { ok: false, kind: "rejected", message: READ_ONLY_MESSAGE };
  }
  if (!cypher.trim()) {
    return { ok: false, kind: "error", message: "Enter a Cypher query to run." };
  }
  try {
    const allRows = await relate.request("query", { cypher });
    const truncated = allRows.length > EXPLORE_ROW_LIMIT;
    const rows = truncated ? allRows.slice(0, EXPLORE_ROW_LIMIT) : allRows;
    const columns = rows.length > 0 ? Object.keys(rows[0]!) : [];
    return { ok: true, columns, rows, truncated };
  } catch (error: unknown) {
    return {
      ok: false,
      kind: "error",
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

export function exploreResultHTML(outcome: ExploreOutcome): string {
  if (!outcome.ok) {
    const title = outcome.kind === "rejected" ? "Query rejected" : "Query error";
    return `<div class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__body"><span class="sb-alert__title">${title}</span><span class="sb-alert__text">${esc(outcome.message)}</span></span></div>`;
  }
  const countLabel = outcome.rows.length === 1 ? "1 row" : `${outcome.rows.length} rows`;
  const note = outcome.truncated
    ? `<p class="t-small t-muted">Result truncated to the first ${EXPLORE_ROW_LIMIT} rows.</p>`
    : "";
  if (outcome.columns.length === 0) {
    return `<div class="sb-explore__meta"><span class="t-small t-muted">${countLabel}</span>${note}</div><p class="t-small t-muted">No rows returned.</p>`;
  }
  const head = outcome.columns.map((column) => `<th>${esc(column)}</th>`).join("");
  const body = outcome.rows
    .map(
      (row) =>
        `<tr>${outcome.columns.map((column) => `<td class="t-mono">${esc(formatCell(row[column]))}</td>`).join("")}</tr>`,
    )
    .join("");
  return `<div class="sb-explore__meta"><span class="t-small t-muted">${countLabel}</span>${note}</div><div class="sb-explore__table-wrap"><table class="sb-table sb-explore__table"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export function exploreExamplesHTML(): string {
  const buttons = EXPLORE_EXAMPLES.map(
    (example, index) =>
      `<button type="button" class="sb-btn sb-btn--sm sb-btn--quiet" data-action="explore-example" data-example-index="${index}">${esc(example.title)}</button>`,
  ).join("");
  return `<div class="sb-explore__examples">${buttons}</div>`;
}

export function exploreHTML(cypher: string, outcome: ExploreOutcome | null, loading = false): string {
  const result = loading
    ? `<p class="t-muted" role="status">Running query…</p>`
    : outcome
      ? `<section class="g-col" aria-label="Query result">${exploreResultHTML(outcome)}</section>`
      : "";
  return `
    <header class="sb-screen-head">
      <span class="sc sb-eyebrow">Explore</span>
      <h1 class="t-h1">Explore the graph</h1>
      <p class="t-muted">Run read-only Cypher queries against the Relate store in your browser. Results are limited to ${EXPLORE_ROW_LIMIT} rows.</p>
    </header>
    <section class="g-col" aria-label="Example queries">
      <span class="sc t-faint">Example queries</span>
      ${exploreExamplesHTML()}
    </section>
    <section class="g-col">
      <label class="sb-field__label" for="explore-cypher">Cypher query</label>
      <textarea id="explore-cypher" class="sb-explore__editor t-mono" rows="5" spellcheck="false" placeholder="MATCH (w:Work) RETURN w.title LIMIT 10">${esc(cypher)}</textarea>
      <div class="g-wrap">
        <button type="button" class="sb-btn sb-btn--primary" data-action="explore-run"${loading ? " disabled" : ""}>${loading ? "Running…" : "Run query"}</button>
        <span class="t-micro t-faint">Read-only · Ctrl/Cmd+Enter to run</span>
      </div>
    </section>
    ${result}
    <footer class="colophon"><span class="sc">Colophon</span><span>Read-only Cypher explorer — catalogue <span class="t-mono">${esc(catalogueStatus().version ?? "—")}</span></span></footer>`;
}
