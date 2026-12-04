import type { ExportV1 } from "../types";
import { IMPORT_BATCH } from "./relateSchema";
import type { Execute } from "./relateImport";
import { EXPORT_FORMAT, relinkUser } from "./relateReimport";

export const INVALID_EXPORT_MESSAGE = "This file is not a valid Sottobanco export.";

export interface ImportUserResult {
  sessions: number;
  missing: number;
}

const ENSURE_USER =
  "MERGE (u:User {id: 'me'}) ON CREATE SET u.languages = [], u.language_mode = 'soft', u.genres = [], u.hidden = []";
const MERGE_SESSIONS =
  "UNWIND $rows AS r MATCH (u:User {id: 'me'}) MERGE (s:Session {id: r.id}) ON CREATE SET s.at = r.at, s.mode = r.mode, s.query = r.query MERGE (u)-[:HAD]->(s)";
const MERGE_RUNS =
  "UNWIND $rows AS r MATCH (s:Session {id: r.sid}) MERGE (run:Run {id: r.id}) ON CREATE SET run.algo = r.algo, run.graph_version = r.graph_version, run.params = r.params, run.at = r.at, run.duration_ms = r.duration_ms MERGE (s)-[:RAN]->(run)";
const NEW_STEPS =
  "UNWIND $rows AS r MATCH (run:Run {id: r.rid}) OPTIONAL MATCH (run)-[old:STEP {i: r.i}]->(:Step) WITH run, r, old WHERE old IS NULL CREATE (run)-[:STEP {i: r.i}]->(:Step {cypher: r.cypher, chosen: r.chosen, pruned: r.pruned})";
const MERGE_RECS =
  "UNWIND $rows AS r MATCH (run:Run {id: r.rid}) MERGE (x:Rec {id: r.id}) ON CREATE SET x.rank = r.rank, x.score = r.score, x.work_key = r.work_key, x.title = r.title, x.explanation = r.explanation, x.explanation_source = r.explanation_source, x.claims = r.claims, x.paths = r.paths MERGE (run)-[:PRODUCED]->(x)";
const MERGE_FEEDBACK =
  "UNWIND $rows AS r MATCH (u:User {id: 'me'}), (x:Rec {id: r.rec_id}) MERGE (u)-[f:FEEDBACK {value: r.value}]->(x) ON CREATE SET f.at = r.at ON MATCH SET f.at = CASE WHEN r.at > f.at THEN r.at ELSE f.at END";
const FOUND_WORKS = "MATCH (w:Work) WHERE w.key IN $keys RETURN w.key AS key";

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string";
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const everyItem = (value: unknown, check: (item: Json) => boolean) =>
  Array.isArray(value) && value.every((item) => isObject(item) && check(item));

const validLibraryEntry = (e: Json) => isString(e.work_key) && isString(e.source) && isString(e.at);
const validSeed = (s: Json) => isString(s.work_key) && isNumber(s.rank) && isNumber(s.w);
const validStep = (t: Json) => isNumber(t.i);
const validRec = (x: Json) => isString(x.id) && isNumber(x.rank) && isString(x.work_key) && isString(x.title);
const validRun = (r: Json) => isString(r.id) && isString(r.algo) && everyItem(r.steps, validStep) && everyItem(r.recs, validRec);
const validSession = (s: Json) =>
  isString(s.id) && isString(s.at) && isString(s.mode) && everyItem(s.seeds, validSeed) && everyItem(s.runs, validRun);
const validFeedback = (f: Json) => isString(f.rec_id) && isString(f.value) && isString(f.at);

export function parseExport(text: string): ExportV1 {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(INVALID_EXPORT_MESSAGE);
  }
  const valid =
    isObject(data) &&
    data.format === EXPORT_FORMAT &&
    everyItem(data.library, validLibraryEntry) &&
    everyItem(data.sessions, validSession) &&
    everyItem(data.feedback, validFeedback);
  if (!valid) throw new Error(INVALID_EXPORT_MESSAGE);
  return data as unknown as ExportV1;
}

const asJsonText = (value: unknown) => (isString(value) ? value : JSON.stringify(value ?? null));
const str = (value: unknown) => (value === null || value === undefined ? "" : String(value));

function inBatches(execute: Execute, cypher: string, rows: Json[]) {
  for (let i = 0; i < rows.length; i += IMPORT_BATCH) {
    execute(cypher, { rows: rows.slice(i, i + IMPORT_BATCH) });
  }
}

function referencedWorks(data: ExportV1): string[] {
  const keys = new Set<string>();
  for (const entry of data.library) keys.add(entry.work_key);
  for (const session of data.sessions) {
    for (const seed of session.seeds) keys.add(seed.work_key);
    for (const run of session.runs) for (const rec of run.recs) keys.add(rec.work_key);
  }
  return [...keys];
}

function countMissing(execute: Execute, keys: string[]): number {
  const found = new Set<string>();
  for (let i = 0; i < keys.length; i += IMPORT_BATCH) {
    for (const row of execute(FOUND_WORKS, { keys: keys.slice(i, i + IMPORT_BATCH) })) found.add(str(row.key));
  }
  return keys.filter((key) => !found.has(key)).length;
}

export function importUser(execute: Execute, text: string): ImportUserResult {
  const data = parseExport(text);
  const runs = data.sessions.flatMap((s) => s.runs.map((run) => ({ sid: s.id, run })));
  execute(ENSURE_USER);
  inBatches(
    execute,
    MERGE_SESSIONS,
    data.sessions.map((s) => ({ id: s.id, at: s.at, mode: s.mode, query: str(s.query) })),
  );
  inBatches(
    execute,
    MERGE_RUNS,
    runs.map(({ sid, run }) => ({
      sid,
      id: run.id,
      algo: run.algo,
      graph_version: str(run.graph_version),
      params: asJsonText(run.params),
      at: str(run.at),
      duration_ms: Number(run.duration_ms),
    })),
  );
  inBatches(
    execute,
    NEW_STEPS,
    runs.flatMap(({ run }) =>
      run.steps.map((t) => ({ rid: run.id, i: t.i, cypher: asJsonText(t.cypher), chosen: asJsonText(t.chosen), pruned: asJsonText(t.pruned) })),
    ),
  );
  inBatches(
    execute,
    MERGE_RECS,
    runs.flatMap(({ run }) =>
      run.recs.map((x) => ({
        rid: run.id,
        id: x.id,
        rank: x.rank,
        score: Number(x.score),
        work_key: x.work_key,
        title: x.title,
        explanation: str(x.explanation),
        explanation_source: str(x.explanation_source),
        claims: asJsonText(x.claims),
        paths: asJsonText(x.paths),
      })),
    ),
  );
  relinkUser(execute, data);
  inBatches(
    execute,
    MERGE_FEEDBACK,
    data.feedback.map((f) => ({ rec_id: f.rec_id, value: f.value, at: f.at })),
  );
  return { sessions: data.sessions.length, missing: countMissing(execute, referencedWorks(data)) };
}
