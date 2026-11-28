import type { Recommendation, RunResult, SessionInput, ToGStep } from "../types";
import { bridgeType } from "./snapshot";
import type { UserStoreRelate } from "./userStore";

type EvidenceRow = { key: string; path: string; order: number };

const EVIDENCE_LABELS = [
  ["Work", "ev_work"],
  ["Author", "ev_author"],
  ["Subject", "ev_subject"],
  ["List", "ev_list"],
] as const;

type EvidenceField = (typeof EVIDENCE_LABELS)[number][1];

const START_SESSION = `MERGE (u:User {id: 'me'})
CREATE (u)-[:HAD]->(s:Session {id: $id, at: $at, mode: $mode, query: $query})
WITH s
UNWIND $seeds AS seed
MATCH (w:Work {key: seed.id})
CREATE (s)-[:SEEDED_BY {rank: seed.rank, w: seed.w}]->(w)`;

const evidenceClause = (label: string, field: EvidenceField) =>
  `CALL { WITH x, rec UNWIND rec.${field} AS e MATCH (n:${label} {key: e.key}) CREATE (x)-[:EVIDENCE {path: e.path, order: e.order}]->(n) }`;

const WRITE_RUN = `MATCH (s:Session {id: $session_id})
CREATE (s)-[:RAN]->(r:Run {id: $run.id, algo: $run.algo, graph_version: $run.graph_version, params: $run.params, at: $run.at, duration_ms: $run.duration_ms})
FOREACH (st IN $steps | CREATE (r)-[:STEP {i: st.i}]->(:Step {cypher: st.cypher, chosen: st.chosen, pruned: st.pruned}))
WITH r
UNWIND $recs AS rec
OPTIONAL MATCH (w:Work {key: rec.work_key})
CREATE (r)-[:PRODUCED]->(x:Rec {id: rec.id, rank: rec.rank, score: rec.score, work_key: rec.work_key, title: rec.title, explanation: rec.explanation, explanation_source: rec.explanation_source, explanation_meta: rec.explanation_meta, claims: rec.claims, paths: rec.paths})
FOREACH (_ IN CASE WHEN w IS NULL THEN [] ELSE [1] END | CREATE (x)-[:OF]->(w))
WITH x, rec
${EVIDENCE_LABELS.map(([label, field]) => evidenceClause(label, field)).join("\n")}`;

const RUNS_OF_DAY = "MATCH (r:Run) WHERE r.id STARTS WITH $prefix RETURN count(r) AS n";

function evidenceField(key: string): EvidenceField {
  const type = bridgeType(key);
  return type === "author" ? "ev_author" : type === "subject" ? "ev_subject" : type === "list" ? "ev_list" : "ev_work";
}

function recParams(runId: string, rec: Recommendation) {
  const evidence: Record<EvidenceField, EvidenceRow[]> = { ev_work: [], ev_author: [], ev_subject: [], ev_list: [] };
  for (const path of rec.paths) {
    path.nodes.forEach((key, order) => evidence[evidenceField(key)].push({ key, path: path.id, order }));
  }
  return {
    id: `${runId}_${rec.rank}`,
    rank: rec.rank,
    score: rec.score,
    work_key: rec.book.id,
    title: rec.book.title,
    explanation: rec.explanation.text,
    explanation_source: rec.explanation.source,
    explanation_meta: JSON.stringify({ cited: rec.explanation.cited, fallback: rec.explanation.fallback ?? false }),
    claims: JSON.stringify(rec.claims),
    paths: JSON.stringify(rec.paths),
    ...evidence,
  };
}

const stepParams = (step: ToGStep) => ({
  i: step.i,
  cypher: JSON.stringify(step.cypher),
  chosen: JSON.stringify(step.chosen),
  pruned: JSON.stringify(step.pruned),
});

const compactStamp = (iso: string) => iso.replace(/[-:.]/g, "");

export interface Statement {
  cypher: string;
  params: Record<string, unknown>;
}

export function sessionStatement(input: SessionInput, at: string): Statement & { id: string } {
  const id = `ses_${compactStamp(at)}`;
  return {
    id,
    cypher: START_SESSION,
    params: {
      id,
      at,
      mode: input.mode,
      query: input.query ?? "",
      seeds: input.seeds.map((s) => ({ id: s.id, rank: s.rank, w: s.w })),
    },
  };
}

export function runStatement(sessionId: string, result: RunResult): Statement {
  const run = result.run;
  return {
    cypher: WRITE_RUN,
    params: {
      session_id: sessionId,
      run: {
        id: run.id,
        algo: run.algo,
        graph_version: run.graph_version,
        params: JSON.stringify(run.params),
        at: run.started_at,
        duration_ms: run.duration_ms,
      },
      steps: result.trace.kind === "tog" ? result.trace.steps.map(stepParams) : [],
      recs: result.recommendations.map((rec) => recParams(run.id, rec)),
    },
  };
}

export function createRunWriter(relate: UserStoreRelate, now: () => string = () => new Date().toISOString()) {
  let lastDay = "";
  let lastNumber = 0;

  return {
    async startSession(input: SessionInput): Promise<string> {
      const { id, cypher, params } = sessionStatement(input, now());
      await relate.request("write", { cypher, params });
      return id;
    },
    async nextRunId(): Promise<string> {
      const day = now().slice(0, 10).replace(/-/g, "");
      const prefix = `run_${day}_`;
      const [row] = await relate.request("query", { cypher: RUNS_OF_DAY, params: { prefix } });
      const stored = Number(row?.n ?? 0);
      const issued = lastDay === day ? lastNumber : 0;
      const next = Math.max(stored, issued) + 1;
      lastDay = day;
      lastNumber = next;
      return `${prefix}${String(next).padStart(2, "0")}`;
    },
    async writeRun(sessionId: string, result: RunResult): Promise<void> {
      const { cypher, params } = runStatement(sessionId, result);
      await relate.request("write", { cypher, params });
    },
  };
}

export type RunWriter = ReturnType<typeof createRunWriter>;
