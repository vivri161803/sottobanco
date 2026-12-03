import type { ExportV1, Path } from "../types";
import { IMPORT_BATCH } from "./relateSchema";
import { bridgeType } from "./snapshot";
import type { Execute } from "./relateImport";

export const EXPORT_FORMAT = "sottobanco-export-v1";
export const BACKUP_FILE = "user-backup.json";
export const BACKUP_TMP_FILE = "user-backup.tmp.json";

export interface BackupStorage {
  read(name: string): Promise<Uint8Array | null>;
  write(name: string, bytes: Uint8Array): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  remove(name: string): Promise<void>;
}

export function memoryBackupStorage(): BackupStorage {
  const files = new Map<string, Uint8Array>();
  return {
    async read(name) {
      return files.get(name)?.slice() ?? null;
    },
    async write(name, bytes) {
      files.set(name, bytes.slice());
    },
    async rename(from, to) {
      const bytes = files.get(from);
      if (!bytes) throw new Error(`${from} not found`);
      files.set(to, bytes);
      files.delete(from);
    },
    async remove(name) {
      files.delete(name);
    },
  };
}

const READ_USER =
  "MATCH (u:User {id: 'me'}) RETURN u.languages AS languages, u.language_mode AS language_mode, u.genres AS genres, u.hidden AS hidden";
const READ_LIBRARY =
  "MATCH (:User {id: 'me'})-[c:CANDIDATE]->(w:Work) RETURN w.key AS work_key, c.source AS source, c.at AS at ORDER BY at, work_key";
const READ_SESSIONS =
  "MATCH (:User {id: 'me'})-[:HAD]->(s:Session) RETURN s.id AS id, s.at AS at, s.mode AS mode, s.query AS query ORDER BY at, id";
const READ_SEEDS =
  "MATCH (s:Session)-[b:SEEDED_BY]->(w:Work) RETURN s.id AS sid, w.key AS work_key, b.rank AS rank, b.w AS w ORDER BY sid, rank";
const READ_RUNS =
  "MATCH (s:Session)-[:RAN]->(r:Run) RETURN s.id AS sid, r.id AS id, r.algo AS algo, r.graph_version AS graph_version, r.params AS params, r.at AS at, r.duration_ms AS duration_ms ORDER BY id";
const READ_STEPS =
  "MATCH (r:Run)-[st:STEP]->(t:Step) RETURN r.id AS rid, st.i AS i, t.cypher AS cypher, t.chosen AS chosen, t.pruned AS pruned ORDER BY rid, i";
const READ_RECS =
  "MATCH (r:Run)-[:PRODUCED]->(x:Rec) RETURN r.id AS rid, x.id AS id, x.rank AS rank, x.score AS score, x.work_key AS work_key, x.title AS title, x.explanation AS explanation, x.explanation_source AS explanation_source, x.claims AS claims, x.paths AS paths ORDER BY rid, rank";
const READ_FEEDBACK =
  "MATCH (:User {id: 'me'})-[f:FEEDBACK]->(x:Rec) RETURN x.id AS rec_id, f.value AS value, f.at AS at ORDER BY at, rec_id, value";
const READ_VERSION = "MATCH (c:CatalogVersion) RETURN c.version AS version LIMIT 1";

const RELINK_LIBRARY =
  "UNWIND $rows AS r MATCH (u:User {id: 'me'}), (w:Work {key: r.work_key}) MERGE (u)-[c:CANDIDATE]->(w) ON CREATE SET c.source = r.source, c.at = r.at";
const RELINK_SEEDS =
  "UNWIND $rows AS r MATCH (s:Session {id: r.sid}), (w:Work {key: r.work_key}) MERGE (s)-[b:SEEDED_BY]->(w) ON CREATE SET b.rank = r.rank, b.w = r.w";
const RELINK_OF = "UNWIND $rows AS r MATCH (x:Rec {id: r.id}), (w:Work {key: r.work_key}) MERGE (x)-[:OF]->(w)";
const READ_REC_PATHS = "MATCH (x:Rec) RETURN x.id AS id, x.work_key AS work_key, x.paths AS paths ORDER BY id";
const relinkEvidence = (label: string) =>
  `UNWIND $rows AS e MATCH (x:Rec {id: e.rec}), (n:${label} {key: e.key}) MERGE (x)-[:EVIDENCE {path: e.path, order: e.order}]->(n)`;

const EVIDENCE_LABELS = { work: "Work", author: "Author", subject: "Subject", list: "List" } as const;

const str = (value: unknown) => (value === null || value === undefined ? "" : String(value));
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

function parsed(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function groupBy<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const list = out.get(k);
    if (list) list.push(row);
    else out.set(k, [row]);
  }
  return out;
}

export function exportUser(execute: Execute): ExportV1 {
  const [user] = execute(READ_USER);
  const [version] = execute(READ_VERSION);
  const seeds = groupBy(execute(READ_SEEDS), (r) => str(r.sid));
  const runs = groupBy(execute(READ_RUNS), (r) => str(r.sid));
  const steps = groupBy(execute(READ_STEPS), (r) => str(r.rid));
  const recs = groupBy(execute(READ_RECS), (r) => str(r.rid));
  return {
    format: EXPORT_FORMAT,
    graph_version: version ? str(version.version) : null,
    user: user
      ? {
          languages: strings(user.languages),
          language_mode: user.language_mode === "hard" ? "hard" : "soft",
          genres: strings(user.genres),
          hidden: strings(user.hidden),
        }
      : null,
    library: execute(READ_LIBRARY).map((r) => ({ work_key: str(r.work_key), source: str(r.source), at: str(r.at) })),
    sessions: execute(READ_SESSIONS).map((s) => ({
      id: str(s.id),
      at: str(s.at),
      mode: str(s.mode),
      query: str(s.query),
      seeds: (seeds.get(str(s.id)) ?? []).map((r) => ({ work_key: str(r.work_key), rank: Number(r.rank), w: Number(r.w) })),
      runs: (runs.get(str(s.id)) ?? []).map((r) => ({
        id: str(r.id),
        algo: str(r.algo),
        graph_version: str(r.graph_version),
        params: parsed(r.params),
        at: str(r.at),
        duration_ms: Number(r.duration_ms),
        steps: (steps.get(str(r.id)) ?? []).map((t) => ({
          i: Number(t.i),
          cypher: parsed(t.cypher),
          chosen: parsed(t.chosen),
          pruned: parsed(t.pruned),
        })),
        recs: (recs.get(str(r.id)) ?? []).map((x) => ({
          id: str(x.id),
          rank: Number(x.rank),
          score: Number(x.score),
          work_key: str(x.work_key),
          title: str(x.title),
          explanation: str(x.explanation),
          explanation_source: str(x.explanation_source),
          claims: parsed(x.claims),
          paths: parsed(x.paths),
        })),
      })),
    })),
    feedback: execute(READ_FEEDBACK).map((r) => ({ rec_id: str(r.rec_id), value: str(r.value), at: str(r.at) })),
  };
}

const USER_LABELS = ["Step", "Rec", "Run", "Session", "User"] as const;

export function forgetUser(execute: Execute) {
  for (const label of USER_LABELS) {
    for (;;) {
      const rows = execute(`MATCH (n:${label}) WITH n LIMIT ${IMPORT_BATCH} DETACH DELETE n RETURN count(*) AS n`);
      if (!rows.length || Number(rows[0].n) === 0) break;
    }
  }
}

function readBackup(bytes: Uint8Array | null): ExportV1 | null {
  if (!bytes) return null;
  try {
    const data = JSON.parse(new TextDecoder().decode(bytes)) as Partial<ExportV1> | null;
    return data && data.format === EXPORT_FORMAT ? (data as ExportV1) : null;
  } catch {
    return null;
  }
}

export async function prepareBackup(execute: Execute, storage: BackupStorage): Promise<ExportV1> {
  if (!execute(READ_VERSION).length) {
    const kept = readBackup(await storage.read(BACKUP_FILE));
    if (kept) return kept;
  }
  const backup = exportUser(execute);
  await storage.write(BACKUP_TMP_FILE, new TextEncoder().encode(JSON.stringify(backup)));
  await storage.rename(BACKUP_TMP_FILE, BACKUP_FILE);
  return backup;
}

function inBatches(execute: Execute, cypher: string, rows: Record<string, unknown>[]) {
  for (let i = 0; i < Math.max(rows.length, 1); i += IMPORT_BATCH) {
    execute(cypher, { rows: rows.slice(i, i + IMPORT_BATCH) });
  }
}

function pathsOf(value: unknown): Path[] {
  const paths = parsed(value);
  return Array.isArray(paths) ? (paths as Path[]) : [];
}

export function relinkUser(execute: Execute, backup: ExportV1) {
  inBatches(execute, RELINK_LIBRARY, backup.library.map((entry) => ({ ...entry })));
  inBatches(
    execute,
    RELINK_SEEDS,
    backup.sessions.flatMap((s) => s.seeds.map((seed) => ({ sid: s.id, work_key: seed.work_key, rank: seed.rank, w: seed.w }))),
  );
  const recs = execute(READ_REC_PATHS);
  inBatches(execute, RELINK_OF, recs.map((r) => ({ id: str(r.id), work_key: str(r.work_key) })));
  const evidence: Record<keyof typeof EVIDENCE_LABELS, Record<string, unknown>[]> = { work: [], author: [], subject: [], list: [] };
  for (const rec of recs) {
    for (const path of pathsOf(rec.paths)) {
      path.nodes.forEach((key, order) => evidence[bridgeType(key) ?? "work"].push({ rec: str(rec.id), key, path: path.id, order }));
    }
  }
  for (const kind of Object.keys(EVIDENCE_LABELS) as (keyof typeof EVIDENCE_LABELS)[]) {
    inBatches(execute, relinkEvidence(EVIDENCE_LABELS[kind]), evidence[kind]);
  }
}
