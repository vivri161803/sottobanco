import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { memStorage } from "../test/memStorage";
import { importSnapshot, readCatalogVersion, type Execute, type Rows } from "./relateImport";
import { createRelateService } from "./relateService";
import { createRunWriter } from "./runWriter";
import { createUserStore, type UserStoreRelate } from "./userStore";
import type { Snapshot } from "./snapshot";
import type { Recommendation, RunResult, SessionInput } from "../types";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

const BACKUP = "user-backup.json";
const BACKUP_TMP = "user-backup.tmp.json";
const noop = () => {};

function memoryExecute(): Execute {
  const db = new RelateDb();
  return (cypher, params) => {
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as { rows?: Rows; error?: string };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
}

const relateOf = (execute: Execute): UserStoreRelate => ({ request: async (_type, payload) => execute(payload.cypher, payload.params) });

function nextSnapshot(drop: string[] = []): Snapshot {
  const base = fixtureSnapshot();
  const keep = (key: string) => !drop.includes(key);
  return {
    ...base,
    version: "ol-fixture-v2",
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
  seeds: [{ id: "OL1W", rank: 1, w: 1 }, { id: "OL2W", rank: 2, w: 0.5 }],
  languages: ["eng"],
  language_mode: "soft",
  genres: [],
  exclude: [],
  intent: "",
  graph_version: "ol-fixture-v1",
};

function rec(rank: number, id: string, paths: Recommendation["paths"]): Recommendation {
  return {
    rank,
    book: { id, title: `Book ${id}`, authors: [], languages: ["eng"], genre: "other", blurb: "" },
    score: 1 / rank,
    raw_score: 1 / rank,
    seeds: [{ id: "OL1W", share: 1 }],
    via: [],
    paths,
    claims: [],
    explanation: { source: "template", text: `Because of ${id}.`, cited: [] },
  };
}

const RUN: RunResult = {
  run: {
    id: "run_20261128_01",
    algo: "pixie",
    graph_version: "ol-fixture-v1",
    params: { k: 2 },
    started_at: "2026-11-28T10:00:00.000Z",
    duration_ms: 5,
    llm: { used: false, model: null, calls: 0 },
  },
  profile: { seeds: [{ id: "OL1W", title: "Book 1", rank: 1, w: 1 }], languages: ["eng"], language_mode: "soft", genres: [] },
  recommendations: [
    rec(1, "OL4W", [
      { id: "p1", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL4W"], weight: 1 },
      { id: "p2", seed: "OL1W", nodes: ["OL2W", "author:OL2A", "OL4W"], weight: 0.5 },
    ]),
    rec(2, "OL6W", [
      { id: "p3", seed: "OL1W", nodes: ["OL1W", "subject:s1", "OL6W"], weight: 1 },
      { id: "p4", seed: "OL1W", nodes: ["OL1W", "list:OL1L", "OL5W", "author:OL3A", "OL6W"], weight: 1 },
    ]),
  ],
  trace: { kind: "tog", steps: [{ i: 1, cypher: "MATCH (n) RETURN n", chosen: ["OL4W"], pruned: [] }] } as never,
};

async function world() {
  const execute = memoryExecute();
  importSnapshot(execute, fixtureSnapshot());
  const relate = relateOf(execute);
  const store = createUserStore(relate, () => "2026-11-28T09:00:00.000Z");
  await store.saveProfile({ languages: ["eng"], language_mode: "soft", genres: [] });
  await store.addToLibrary("OL1W", "onboarding");
  await store.addToLibrary("OL2W", "search");
  const writer = createRunWriter(relate, () => "2026-11-28T10:00:00.000Z");
  const sid = await writer.startSession(INPUT);
  await writer.writeRun(sid, RUN);
  await store.addFeedback("run_20261128_01_2", "like");
  await store.addFeedback("run_20261128_01_1", "dislike");
  return { execute, relate, store, sid };
}

function userState(execute: Execute) {
  const rows = (cypher: string, fields: string[]) =>
    execute(cypher).map((r) => fields.map((f) => JSON.stringify(r[f])).join("|")).sort();
  return {
    library: rows("MATCH (:User)-[c:CANDIDATE]->(w) RETURN w.key AS k, c.source AS s, c.at AS a", ["k", "s", "a"]),
    seeds: rows("MATCH (s:Session)-[b:SEEDED_BY]->(w) RETURN s.id AS s, w.key AS k, b.rank AS r, b.w AS w", ["s", "k", "r", "w"]),
    sessions: rows("MATCH (:User)-[:HAD]->(s:Session) RETURN s.id AS s, s.mode AS m", ["s", "m"]),
    runs: rows("MATCH (s:Session)-[:RAN]->(r:Run) RETURN s.id AS s, r.id AS r", ["s", "r"]),
    steps: rows("MATCH (r:Run)-[:STEP]->(t:Step) RETURN r.id AS r, t.cypher AS c", ["r", "c"]),
    recs: rows("MATCH (:Run)-[:PRODUCED]->(x:Rec) RETURN x.id AS i, x.work_key AS k, x.paths AS p, x.title AS t", ["i", "k", "p", "t"]),
    of: rows("MATCH (x:Rec)-[:OF]->(w) RETURN x.id AS i, w.key AS k", ["i", "k"]),
    evidence: rows("MATCH (x:Rec)-[e:EVIDENCE]->(n) RETURN x.id AS i, e.path AS p, e.order AS o, n.key AS k", ["i", "p", "o", "k"]),
    feedback: rows("MATCH (:User)-[f:FEEDBACK]->(x:Rec) RETURN x.id AS i, f.value AS v", ["i", "v"]),
    users: rows("MATCH (u:User) RETURN u.id AS i", ["i"]),
  };
}

function dying(execute: Execute, pattern: RegExp, nth: number): Execute & { fired: () => boolean } {
  let seen = 0;
  let fired = false;
  const wrapped = ((cypher: string, params?: Record<string, unknown>) => {
    if (!fired && pattern.test(cypher) && ++seen === nth) {
      fired = true;
      throw new Error("tab closed");
    }
    return execute(cypher, params);
  }) as Execute & { fired: () => boolean };
  wrapped.fired = () => fired;
  return wrapped;
}

function counting(execute: Execute): Execute & { count: () => number } {
  let n = 0;
  const wrapped = ((cypher: string, params?: Record<string, unknown>) => {
    n += 1;
    return execute(cypher, params);
  }) as Execute & { count: () => number };
  wrapped.count = () => n;
  return wrapped;
}

function serviceOn(execute: Execute, backup: ReturnType<typeof memStorage>, snapshot: Snapshot) {
  return createRelateService({
    acquireLock: async () => true,
    openStore: async () => execute,
    loadSnapshot: async () => snapshot,
    backup,
  });
}

const CATALOG_CREATE = /CREATE \(n:(Work|Author|Subject|List)\)/;
const text = (bytes: Uint8Array | undefined) => new TextDecoder().decode(bytes);

async function attempt(service: ReturnType<typeof serviceOn>, snapshot: Snapshot): Promise<boolean> {
  try {
    await service.handle("import", { version: snapshot.version, url: "u" }, noop);
    return true;
  } catch {
    return false;
  }
}

describe("T44 reimport di una nuova versione", () => {
  it("T44-A2 senza uno dei gruppi citati libreria e sessioni restano", async () => {
    const { execute } = await world();
    const before = userState(execute);
    const snapshot = nextSnapshot(["subject:s1"]);
    const backup = memStorage();
    await serviceOn(execute, backup, snapshot).handle("import", { version: snapshot.version, url: "u" }, noop);
    const after = userState(execute);
    expect(readCatalogVersion(execute)).toBe("ol-fixture-v2");
    expect(execute("MATCH (s:Subject {key: 'subject:s1'}) RETURN s.key AS k")).toHaveLength(0);
    for (const key of ["library", "seeds", "sessions", "runs", "steps", "recs", "of", "feedback", "users"] as const) {
      expect(after[key], key).toEqual(before[key]);
    }
  });

  it("T44-A2 gli EVIDENCE puntano ai nodi rimasti e i cammini salvati non cambiano", async () => {
    const { execute } = await world();
    const before = userState(execute);
    const snapshot = nextSnapshot(["subject:s1"]);
    await serviceOn(execute, memStorage(), snapshot).handle("import", { version: snapshot.version, url: "u" }, noop);
    const after = userState(execute);
    const expected = before.evidence.filter((row) => !row.includes("subject:s1"));
    expect(before.evidence.length).toBeGreaterThan(expected.length);
    expect(expected.length).toBeGreaterThan(0);
    expect(after.evidence).toEqual(expected);
    expect(after.recs).toEqual(before.recs);
    const paths = execute("MATCH (x:Rec {id: 'run_20261128_01_1'}) RETURN x.paths AS p")[0].p as string;
    expect(JSON.parse(paths)).toEqual(RUN.recommendations[0].paths);
  });

  it("T44-A2 una libreria su un libro uscito dal catalogo non rompe l'aggiornamento e il resto resta", async () => {
    const { execute } = await world();
    const before = userState(execute);
    const snapshot = nextSnapshot(["OL2W"]);
    await serviceOn(execute, memStorage(), snapshot).handle("import", { version: snapshot.version, url: "u" }, noop);
    const after = userState(execute);
    expect(after.library).toEqual(before.library.filter((row) => !row.includes("OL2W")));
    expect(after.sessions).toEqual(before.sessions);
    expect(after.recs).toEqual(before.recs);
    expect(after.feedback).toEqual(before.feedback);
  });

  it("T44-A2 a fine import il backup non c'è più e CatalogVersion è la nuova versione", async () => {
    const { execute } = await world();
    const backup = memStorage();
    const snapshot = nextSnapshot();
    await serviceOn(execute, backup, snapshot).handle("import", { version: snapshot.version, url: "u" }, noop);
    expect(backup.files.has(BACKUP)).toBe(false);
    expect(backup.files.has(BACKUP_TMP)).toBe(false);
    expect(readCatalogVersion(execute)).toBe("ol-fixture-v2");
  });

  it("T44-A3 prima di cancellare il catalogo scrive il backup in formato export con libreria e seed", async () => {
    const { execute } = await world();
    const backup = memStorage();
    const snapshot = nextSnapshot();
    const service = serviceOn(dying(execute, CATALOG_CREATE, 1), backup, snapshot);
    expect(await attempt(service, snapshot)).toBe(false);
    const saved = JSON.parse(text(backup.files.get(BACKUP))) as {
      format: string;
      library: { work_key: string; source: string }[];
      sessions: { seeds: { work_key: string; rank: number; w: number }[]; runs: { recs: { work_key: string; paths: string }[] }[] }[];
    };
    expect(saved.format).toBe("sottobanco-export-v1");
    expect(saved.library.map((l) => l.work_key).sort()).toEqual(["OL1W", "OL2W", "OL6W"]);
    expect(saved.sessions).toHaveLength(1);
    expect(saved.sessions[0].seeds.map((s) => s.work_key).sort()).toEqual(["OL1W", "OL2W"]);
    expect(saved.sessions[0].runs[0].recs.map((r) => r.work_key).sort()).toEqual(["OL4W", "OL6W"]);
    expect(backup.files.has(BACKUP_TMP)).toBe(false);
  });

  it("T44-A3 interrotto dopo la cancellazione del catalogo, alla riapertura libreria e sessioni tornano dal backup", async () => {
    const { execute } = await world();
    const before = userState(execute);
    const backup = memStorage();
    const snapshot = nextSnapshot();
    const first = dying(execute, CATALOG_CREATE, 1);
    expect(await attempt(serviceOn(first, backup, snapshot), snapshot)).toBe(false);
    expect(first.fired()).toBe(true);
    expect(userState(execute).library).toEqual([]);
    expect(readCatalogVersion(execute)).toBeNull();
    const reopened = serviceOn(execute, backup, snapshot);
    expect(await reopened.handle("status", {}, noop)).toEqual({ version: null });
    expect(await attempt(reopened, snapshot)).toBe(true);
    expect(userState(execute)).toEqual(before);
    expect(readCatalogVersion(execute)).toBe("ol-fixture-v2");
    expect(backup.files.has(BACKUP)).toBe(false);
  });

  it("T44-A3 interrotto due volte di fila il backup non si rigenera e tutto torna intero", async () => {
    const { execute } = await world();
    const before = userState(execute);
    const backup = memStorage();
    const snapshot = nextSnapshot();
    expect(await attempt(serviceOn(dying(execute, CATALOG_CREATE, 1), backup, snapshot), snapshot)).toBe(false);
    const afterFirst = text(backup.files.get(BACKUP));
    expect(JSON.parse(afterFirst).library).toHaveLength(3);
    expect(await attempt(serviceOn(dying(execute, CATALOG_CREATE, 1), backup, snapshot), snapshot)).toBe(false);
    expect(text(backup.files.get(BACKUP))).toBe(afterFirst);
    expect(JSON.parse(text(backup.files.get(BACKUP))).library).toHaveLength(3);
    expect(await attempt(serviceOn(execute, backup, snapshot), snapshot)).toBe(true);
    expect(userState(execute)).toEqual(before);
    expect(backup.files.has(BACKUP)).toBe(false);
  });

  it("T44-A3 un backup già valido viene tenuto così com'è anche se il sottografo utente è vuoto", async () => {
    const { execute } = await world();
    const before = userState(execute);
    const backup = memStorage();
    const snapshot = nextSnapshot();
    expect(await attempt(serviceOn(dying(execute, CATALOG_CREATE, 1), backup, snapshot), snapshot)).toBe(false);
    execute("MATCH (u:User)-[c:CANDIDATE]->() DELETE c");
    const kept = text(backup.files.get(BACKUP));
    expect(await attempt(serviceOn(execute, backup, snapshot), snapshot)).toBe(true);
    expect(JSON.parse(kept).library).toHaveLength(3);
    expect(userState(execute).library).toEqual(before.library);
  });

  it("T44-A3 un backup scritto a metà non si usa e viene riscritto dal sottografo utente", async () => {
    const { execute } = await world();
    const before = userState(execute);
    const backup = memStorage({
      [BACKUP]: new TextEncoder().encode('{"format": "sottobanco-export-v1", "library": [{"work_'),
      [BACKUP_TMP]: new TextEncoder().encode("{"),
    });
    const snapshot = nextSnapshot();
    const service = serviceOn(dying(execute, CATALOG_CREATE, 1), backup, snapshot);
    expect(await attempt(service, snapshot)).toBe(false);
    expect(JSON.parse(text(backup.files.get(BACKUP))).library).toHaveLength(3);
    expect(await attempt(serviceOn(execute, backup, snapshot), snapshot)).toBe(true);
    expect(userState(execute)).toEqual(before);
  });

  it("T44-A3 un backup con un altro formato viene rigenerato", async () => {
    const { execute } = await world();
    const backup = memStorage({ [BACKUP]: new TextEncoder().encode('{"format": "altro", "library": []}') });
    const snapshot = nextSnapshot();
    expect(await attempt(serviceOn(dying(execute, CATALOG_CREATE, 1), backup, snapshot), snapshot)).toBe(false);
    const saved = JSON.parse(text(backup.files.get(BACKUP)));
    expect(saved.format).toBe("sottobanco-export-v1");
    expect(saved.library).toHaveLength(3);
  });

  it("T44-A3 interrotto in qualunque punto dell'import, alla riapertura lo stato utente è intero", async () => {
    const probe = await world();
    const counted = counting(probe.execute);
    await serviceOn(counted, memStorage(), nextSnapshot()).handle("import", { version: "ol-fixture-v2", url: "u" }, noop);
    const total = counted.count();
    expect(total).toBeGreaterThan(10);
    for (let n = 1; n <= total; n++) {
      const { execute } = await world();
      const before = userState(execute);
      const backup = memStorage();
      const snapshot = nextSnapshot();
      let seen = 0;
      const crashing: Execute = (cypher, params) => {
        if (++seen === n) throw new Error("tab closed");
        return execute(cypher, params);
      };
      await attempt(serviceOn(crashing, backup, snapshot), snapshot);
      const reopened = serviceOn(execute, backup, snapshot);
      expect(await attempt(reopened, snapshot), `reopen after crash at statement ${n}`).toBe(true);
      expect(userState(execute), `crash at statement ${n}`).toEqual(before);
      expect(readCatalogVersion(execute)).toBe("ol-fixture-v2");
    }
  }, 120000);

  it("T44-A4 interrotto mentre ricollega l'utente al catalogo, alla riapertura non ci sono archi utente doppi", async () => {
    for (const nth of [1, 2, 3, 4]) {
      const { execute } = await world();
      const before = userState(execute);
      const backup = memStorage();
      const snapshot = nextSnapshot();
      const crashing = dying(execute, /MERGE/, nth);
      const finished = await attempt(serviceOn(crashing, backup, snapshot), snapshot);
      if (nth === 1) expect(crashing.fired()).toBe(true);
      if (!crashing.fired()) {
        expect(finished).toBe(true);
        continue;
      }
      expect(readCatalogVersion(execute)).toBeNull();
      expect(await attempt(serviceOn(execute, backup, snapshot), snapshot)).toBe(true);
      const after = userState(execute);
      expect(after.library, `merge ${nth}`).toEqual(before.library);
      expect(after.seeds, `merge ${nth}`).toEqual(before.seeds);
      expect(after.of, `merge ${nth}`).toEqual(before.of);
      expect(after.evidence, `merge ${nth}`).toEqual(before.evidence);
      expect(after).toEqual(before);
    }
  });

  it("T44-A4 interrotto più volte nel ricollegamento non ci sono archi doppi", async () => {
    const { execute } = await world();
    const before = userState(execute);
    const backup = memStorage();
    const snapshot = nextSnapshot();
    expect(await attempt(serviceOn(dying(execute, /MERGE/, 2), backup, snapshot), snapshot)).toBe(false);
    expect(await attempt(serviceOn(dying(execute, /MERGE/, 3), backup, snapshot), snapshot)).toBe(false);
    expect(await attempt(serviceOn(execute, backup, snapshot), snapshot)).toBe(true);
    const after = userState(execute);
    expect(after.library).toHaveLength(before.library.length);
    expect(after.evidence).toHaveLength(before.evidence.length);
    expect(after).toEqual(before);
  });

  it("T44-A4 il ricollegamento usa MERGE sugli estremi: ripetuto due volte non crea doppioni", async () => {
    const { execute } = await world();
    const before = userState(execute);
    const backup = memStorage();
    const snapshot = nextSnapshot();
    await serviceOn(execute, backup, snapshot).handle("import", { version: snapshot.version, url: "u" }, noop);
    await serviceOn(execute, backup, snapshot).handle("import", { version: snapshot.version, url: "u" }, noop);
    expect(userState(execute)).toEqual(before);
  });
});
