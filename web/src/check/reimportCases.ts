import type { CheckCase } from "./checkCase";
import type { Execute } from "./relateCases";
import { importSnapshot, readCatalogVersion } from "../core/relateImport";
import { BACKUP_FILE, BACKUP_TMP_FILE, type BackupStorage } from "../core/relateReimport";
import { createRelateService } from "../core/relateService";
import { runStatement, sessionStatement } from "../core/runWriter";
import type { Snapshot } from "../core/snapshot";
import type { Recommendation, RunResult, SessionInput } from "../types";

const EMB = "AQIDBA==";

function snapshotV1(): Snapshot {
  return {
    version: "relate-check-reimport-v1",
    built_at: "2026-12-01T00:00:00Z",
    max_work_degree: 3,
    embedding: { model: "check", dim: 4, prefix_query: "query: ", prefix_passage: "passage: " },
    works: [
      { key: "OL1W", title: "Silent Tower", first_year: 2024, languages: ["eng"], genre: "other", blurb: "", authors: ["Ada Writer"], emb: EMB },
      { key: "OL2W", title: "Red Sea", first_year: 2024, languages: ["eng"], genre: "other", blurb: "", authors: ["Ada Writer"], emb: EMB },
      { key: "OL3W", title: "Blue Sky", first_year: 2024, languages: ["ita"], genre: "other", blurb: "", authors: ["Bruno Pen"], emb: EMB },
    ],
    authors: [
      { key: "author:A1", label: "Ada Writer", degree: 2 },
      { key: "author:A2", label: "Bruno Pen", degree: 1 },
    ],
    subjects: [{ key: "subject:sea", label: "Sea", degree: 2 }],
    lists: [{ key: "list:L1", label: "Favorites", degree: 2 }],
    edges: {
      WRITTEN_BY: [["OL1W", "author:A1"], ["OL2W", "author:A1"], ["OL3W", "author:A2"]],
      HAS_SUBJECT: [["OL1W", "subject:sea"], ["OL2W", "subject:sea"]],
      IN_LIST: [["OL1W", "list:L1"], ["OL3W", "list:L1"]],
    },
  };
}

function snapshotV2(drop: string[] = []): Snapshot {
  const base = snapshotV1();
  const keep = (key: string) => !drop.includes(key);
  return {
    ...base,
    version: "relate-check-reimport-v2",
    works: base.works.filter((w) => keep(w.key)),
    authors: base.authors.filter((a) => keep(a.key)),
    subjects: base.subjects.filter((s) => keep(s.key)),
    lists: base.lists.filter((l) => keep(l.key)),
    edges: {
      WRITTEN_BY: base.edges.WRITTEN_BY.filter(([a, b]) => keep(a) && keep(b)),
      HAS_SUBJECT: base.edges.HAS_SUBJECT.filter(([a, b]) => keep(a) && keep(b)),
      IN_LIST: base.edges.IN_LIST.filter(([a, b]) => keep(a) && keep(b)),
    },
  };
}

const INPUT: SessionInput = {
  mode: "seeds",
  seeds: [{ id: "OL1W", rank: 1, w: 1 }, { id: "OL3W", rank: 2, w: 0.5 }],
  languages: ["eng"],
  language_mode: "soft",
  genres: [],
  exclude: [],
  intent: "",
  graph_version: "relate-check-reimport-v1",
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
    id: "run_20261201_01",
    algo: "pixie",
    graph_version: "relate-check-reimport-v1",
    params: { k: 2 },
    started_at: "2026-12-01T10:00:00.000Z",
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

const USER = [
  "MERGE (u:User {id: 'me'}) SET u.languages = ['eng'], u.language_mode = 'soft', u.genres = [], u.hidden = []",
  "MATCH (u:User {id: 'me'}), (w:Work {key: 'OL1W'}) CREATE (u)-[:CANDIDATE {source: 'onboarding', at: '2026-12-01T09:00:00.000Z'}]->(w)",
  "MATCH (u:User {id: 'me'}), (w:Work {key: 'OL3W'}) CREATE (u)-[:CANDIDATE {source: 'like', at: '2026-12-01T11:00:00.000Z'}]->(w)",
  "MATCH (u:User {id: 'me'}), (x:Rec {id: 'run_20261201_01_2'}) CREATE (u)-[:FEEDBACK {value: 'like', at: '2026-12-01T11:00:00.000Z'}]->(x)",
];

function seedWorld(execute: Execute) {
  execute("MATCH (n) DETACH DELETE n");
  importSnapshot(execute, snapshotV1());
  execute(USER[0]);
  execute(USER[1]);
  const session = sessionStatement(INPUT, "2026-12-01T10:00:00.000Z");
  execute(session.cypher, session.params);
  const run = runStatement(session.id, RUN);
  execute(run.cypher, run.params);
  execute(USER[2]);
  execute(USER[3]);
}

const QUERIES: Record<string, string> = {
  library: "MATCH (:User)-[c:CANDIDATE]->(w) RETURN w.key AS a, c.source AS b, c.at AS c",
  seeds: "MATCH (s:Session)-[b:SEEDED_BY]->(w) RETURN s.id AS a, w.key AS b, b.rank AS c",
  sessions: "MATCH (:User)-[:HAD]->(s:Session) RETURN s.id AS a, s.mode AS b, s.at AS c",
  recs: "MATCH (:Run)-[:PRODUCED]->(x:Rec) RETURN x.id AS a, x.work_key AS b, x.paths AS c",
  of: "MATCH (x:Rec)-[:OF]->(w) RETURN x.id AS a, w.key AS b, 0 AS c",
  evidence: "MATCH (x:Rec)-[e:EVIDENCE]->(n) RETURN x.id AS a, e.path AS b, toString(e.order) + ':' + n.key AS c",
  feedback: "MATCH (:User)-[f:FEEDBACK]->(x:Rec) RETURN x.id AS a, f.value AS b, f.at AS c",
};

type UserState = Record<string, string[]>;

function userState(execute: Execute): UserState {
  const out: UserState = {};
  for (const [name, cypher] of Object.entries(QUERIES)) {
    out[name] = execute(cypher).map((r) => `${String(r.a)}|${String(r.b)}|${String(r.c)}`).sort();
  }
  return out;
}

function differences(before: UserState, after: UserState): string[] {
  return Object.keys(before).filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
}

function crashing(execute: Execute, pattern: RegExp, nth: number): Execute {
  let seen = 0;
  return (cypher, params) => {
    if (pattern.test(cypher) && ++seen === nth) throw new Error("tab closed");
    return execute(cypher, params);
  };
}

function service(execute: Execute, backup: BackupStorage, snapshot: Snapshot) {
  return createRelateService({
    acquireLock: async () => true,
    openStore: async () => execute,
    loadSnapshot: async () => snapshot,
    backup,
  });
}

async function attempt(execute: Execute, backup: BackupStorage, snapshot: Snapshot): Promise<boolean> {
  try {
    await service(execute, backup, snapshot).handle("import", { version: snapshot.version, url: "check" }, () => {});
    return true;
  } catch {
    return false;
  }
}

async function clearBackup(backup: BackupStorage) {
  await backup.remove(BACKUP_FILE);
  await backup.remove(BACKUP_TMP_FILE);
}

const CATALOG_CREATE = /CREATE \(n:(Work|Author|Subject|List)\)/;
const text = (bytes: Uint8Array | null) => (bytes ? new TextDecoder().decode(bytes) : "");

async function withoutGroupCase(execute: Execute, backup: BackupStorage): Promise<CheckCase> {
  await clearBackup(backup);
  seedWorld(execute);
  const before = userState(execute);
  const snapshot = snapshotV2(["subject:sea"]);
  const done = await attempt(execute, backup, snapshot);
  const after = userState(execute);
  const expectedEvidence = before.evidence.filter((row) => !row.endsWith(":subject:sea"));
  const changed = differences(before, after).filter((key) => key !== "evidence");
  const evidenceOk = JSON.stringify(after.evidence) === JSON.stringify(expectedEvidence);
  const pass = done && changed.length === 0 && evidenceOk && readCatalogVersion(execute) === snapshot.version;
  return {
    name: "reimport without a cited subject keeps library, sessions and saved paths",
    pass,
    detail: `import ${done ? "finished" : "failed"}; changed: ${changed.join(", ") || "none"}; EVIDENCE ${after.evidence.length} of ${before.evidence.length} (expected ${expectedEvidence.length})`,
  };
}

async function interruptedAfterDeleteCase(execute: Execute, backup: BackupStorage): Promise<CheckCase> {
  await clearBackup(backup);
  seedWorld(execute);
  const before = userState(execute);
  const snapshot = snapshotV2();
  const first = await attempt(crashing(execute, CATALOG_CREATE, 1), backup, snapshot);
  const lost = userState(execute).library.length;
  const reopened = await attempt(execute, backup, snapshot);
  const changed = differences(before, userState(execute));
  const left = text(await backup.read(BACKUP_FILE));
  const pass = !first && lost === 0 && reopened && changed.length === 0 && left === "";
  return {
    name: "update interrupted after deleting the catalogue comes back from the backup",
    pass,
    detail: `first attempt ${first ? "finished" : "interrupted"}, library after the crash ${lost}; reopen ${reopened ? "finished" : "failed"}; changed: ${changed.join(", ") || "none"}; backup ${left ? "left behind" : "removed"}`,
  };
}

async function interruptedTwiceCase(execute: Execute, backup: BackupStorage): Promise<CheckCase> {
  await clearBackup(backup);
  seedWorld(execute);
  const before = userState(execute);
  const snapshot = snapshotV2();
  await attempt(crashing(execute, CATALOG_CREATE, 1), backup, snapshot);
  const firstBackup = text(await backup.read(BACKUP_FILE));
  await attempt(crashing(execute, CATALOG_CREATE, 1), backup, snapshot);
  const secondBackup = text(await backup.read(BACKUP_FILE));
  const reopened = await attempt(execute, backup, snapshot);
  const changed = differences(before, userState(execute));
  const same = firstBackup !== "" && firstBackup === secondBackup;
  const pass = same && reopened && changed.length === 0;
  return {
    name: "update interrupted twice in a row keeps the first backup and restores everything",
    pass,
    detail: `backup ${same ? "unchanged" : "regenerated or missing"}; reopen ${reopened ? "finished" : "failed"}; changed: ${changed.join(", ") || "none"}`,
  };
}

async function interruptedRelinkCase(execute: Execute, backup: BackupStorage): Promise<CheckCase> {
  const results: string[] = [];
  let pass = true;
  for (const nth of [1, 2, 3, 4]) {
    await clearBackup(backup);
    seedWorld(execute);
    const before = userState(execute);
    const snapshot = snapshotV2();
    const first = await attempt(crashing(execute, /MERGE/, nth), backup, snapshot);
    const reopened = await attempt(execute, backup, snapshot);
    const changed = differences(before, userState(execute));
    const ok = !first && reopened && changed.length === 0;
    pass &&= ok;
    results.push(`crash at MERGE ${nth}: ${ok ? "no duplicates" : `changed ${changed.join(", ") || "none"}`}`);
  }
  return { name: "update interrupted while relinking the user leaves no duplicate edges", pass, detail: results.join("; ") };
}

async function caught(name: string, run: () => Promise<CheckCase>): Promise<CheckCase> {
  try {
    return await run();
  } catch (error) {
    return { name, pass: false, detail: `error: ${error instanceof Error ? error.message : String(error)}` };
  }
}

export async function reimportCases(execute: Execute, backup: BackupStorage): Promise<CheckCase[]> {
  const cases = [
    await caught("reimport without a cited subject keeps library, sessions and saved paths", () => withoutGroupCase(execute, backup)),
    await caught("update interrupted after deleting the catalogue comes back from the backup", () => interruptedAfterDeleteCase(execute, backup)),
    await caught("update interrupted twice in a row keeps the first backup and restores everything", () => interruptedTwiceCase(execute, backup)),
    await caught("update interrupted while relinking the user leaves no duplicate edges", () => interruptedRelinkCase(execute, backup)),
  ];
  await clearBackup(backup);
  return cases;
}
