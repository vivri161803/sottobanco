import type { CheckCase } from "./checkCase";
import type { Execute } from "./relateCases";
import { runStatement, sessionStatement } from "../core/runWriter";
import type { Recommendation, RunResult, SessionInput } from "../types";

const NAME = "runWriter: EVIDENCE edges match the nodes of each path";

const SETUP = [
  "CREATE (:Work {key: 'OL1W', title: 'Silent Tower'}), (:Work {key: 'OL2W', title: 'Red Sea'}), (:Work {key: 'OL3W', title: 'Blue Sky'})",
  "CREATE (:Author {key: 'author:A1', label: 'Ada Writer'}), (:Subject {key: 'subject:sea', label: 'Sea'}), (:List {key: 'list:L1', label: 'Favorites'})",
];

const INPUT: SessionInput = {
  mode: "seeds",
  seeds: [{ id: "OL1W", rank: 1, w: 1 }],
  languages: ["eng"],
  language_mode: "soft",
  genres: [],
  exclude: ["OL1W"],
  intent: "",
  graph_version: "relate-check-v1",
};

function rec(rank: number, id: string, title: string, paths: Recommendation["paths"]): Recommendation {
  return {
    rank,
    book: { id, title, authors: [], languages: ["eng"], genre: "other", blurb: "" },
    score: 1 / rank,
    raw_score: 1 / rank,
    seeds: [{ id: "OL1W", share: 1 }],
    via: [],
    paths,
    claims: [],
    explanation: { source: "template", text: `Because of ${title}.`, cited: [] },
  };
}

const RUN: RunResult = {
  run: {
    id: "run_20261128_01",
    algo: "pixie",
    graph_version: "relate-check-v1",
    params: { k: 2 },
    started_at: "2026-11-28T10:00:00.000Z",
    duration_ms: 5,
    llm: { used: false, model: null, calls: 0 },
  },
  profile: { seeds: [{ id: "OL1W", title: "Silent Tower", rank: 1, w: 1 }], languages: ["eng"], language_mode: "soft", genres: [] },
  recommendations: [
    rec(1, "OL2W", "Red Sea", [
      { id: "p1", seed: "OL1W", nodes: ["OL1W", "author:A1", "OL2W"], weight: 1 },
      { id: "p2", seed: "OL1W", nodes: ["OL1W", "subject:sea", "OL2W"], weight: 0.5 },
    ]),
    rec(2, "OL3W", "Blue Sky", [{ id: "p3", seed: "OL1W", nodes: ["OL1W", "list:L1", "OL3W"], weight: 1 }]),
  ],
  trace: { kind: "pixie", steps_total: 10, steps_per_seed: { OL1W: 10 }, early_stopped: false },
};

const expectedEvidence = () =>
  RUN.recommendations
    .flatMap((r) => r.paths.flatMap((p) => p.nodes.map((key, order) => `${RUN.run.id}_${r.rank}|${p.id}|${order}|${key}`)))
    .sort();

function runWriterCase(execute: Execute): CheckCase {
  for (const statement of SETUP) execute(statement);
  const session = sessionStatement(INPUT, "2026-11-28T10:00:00.000Z");
  execute(session.cypher, session.params);
  const sessionId = session.id;
  const run = runStatement(sessionId, RUN);
  execute(run.cypher, run.params);
  const rows = execute(
    "MATCH (:Session {id: $sid})-[:RAN]->(:Run {id: $rid})-[:PRODUCED]->(x:Rec)-[e:EVIDENCE]->(n) RETURN x.id AS rec, e.path AS path, e.order AS order, n.key AS key",
    { sid: sessionId, rid: RUN.run.id },
  );
  const stored = rows.map((r) => `${String(r.rec)}|${String(r.path)}|${String(r.order)}|${String(r.key)}`).sort();
  const expected = expectedEvidence();
  const pass = JSON.stringify(stored) === JSON.stringify(expected);
  return { name: NAME, pass, detail: `${stored.length} EVIDENCE edges, ${expected.length} path nodes${pass ? "" : `; stored ${JSON.stringify(stored)}`}` };
}

export function runWriterCases(execute: Execute): CheckCase[] {
  try {
    return [runWriterCase(execute)];
  } catch (e) {
    return [{ name: NAME, pass: false, detail: `error: ${e instanceof Error ? e.message : String(e)}` }];
  }
}
