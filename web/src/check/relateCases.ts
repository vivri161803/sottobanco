import type { CheckCase } from "./checkCase";

export type Execute = (cypher: string, params?: Record<string, unknown>) => Record<string, unknown>[];

type Probe = { name: string; run: (execute: Execute) => { pass: boolean; detail: string } };

const SETUP = [
  "UNWIND $works AS r CREATE (n:Work) SET n = r",
  "CREATE (:Author {key: 'author:A1', label: 'Ada Writer'}), (:Subject {key: 'subject:sea', label: 'Sea'})",
  "MATCH (w:Work), (a:Author {key: 'author:A1'}) WHERE w.key IN ['W1', 'W2'] CREATE (w)-[:WRITTEN_BY]->(a)",
  "MATCH (w:Work {key: 'W1'}), (s:Subject {key: 'subject:sea'}) CREATE (w)-[:HAS_SUBJECT]->(s)",
];

const WORKS = [
  { key: "W1", title: "Silent Tower", authors: ["Ada Writer"] },
  { key: "W2", title: "Red Sea", authors: ["Ada Writer"] },
  { key: "W3", title: "Blue Sky", authors: ["Bruno Pen"] },
];

const json = (value: unknown) => JSON.stringify(value);

const PROBES: Probe[] = [
  {
    name: "UNWIND with list parameter",
    run: (execute) => {
      const rows = execute("UNWIND $keys AS k MATCH (w:Work {key: k}) RETURN w.key AS key", { keys: ["W1", "W3"] });
      return { pass: json(rows.map((r) => r.key)) === json(["W1", "W3"]), detail: `rows ${json(rows)}` };
    },
  },
  {
    name: "type(r)",
    run: (execute) => {
      const rows = execute("MATCH (:Work {key: 'W1'})-[r]->() RETURN type(r) AS t ORDER BY t");
      return { pass: json(rows.map((r) => r.t)) === json(["HAS_SUBJECT", "WRITTEN_BY"]), detail: `rows ${json(rows)}` };
    },
  },
  {
    name: "relationship types with |",
    run: (execute) => {
      const rows = execute("MATCH (:Work {key: 'W1'})-[:WRITTEN_BY|HAS_SUBJECT]->(b) RETURN count(b) AS n");
      return { pass: rows[0]?.n === 2, detail: `rows ${json(rows)}` };
    },
  },
  {
    name: "IN on a parameter",
    run: (execute) => {
      const rows = execute("MATCH (w:Work) WHERE NOT w.key IN $seen RETURN w.key AS key ORDER BY key", { seen: ["W1", "W2"] });
      return { pass: json(rows.map((r) => r.key)) === json(["W3"]), detail: `rows ${json(rows)}` };
    },
  },
  {
    name: "FOREACH",
    run: (execute) => {
      execute("MATCH (w:Work {key: 'W1'}) FOREACH (i IN $steps | CREATE (:CheckStep {i: i})-[:OF]->(w))", { steps: [1, 2, 3] });
      const rows = execute("MATCH (s:CheckStep)-[:OF]->(:Work {key: 'W1'}) RETURN count(s) AS n");
      return { pass: rows[0]?.n === 3, detail: `rows ${json(rows)}` };
    },
  },
  {
    name: "MERGE on a relationship",
    run: (execute) => {
      const merge = "MATCH (w:Work {key: 'W3'}), (s:Subject {key: 'subject:sea'}) MERGE (w)-[:HAS_SUBJECT]->(s)";
      execute(merge);
      execute(merge);
      const rows = execute("MATCH (:Work {key: 'W3'})-[r:HAS_SUBJECT]->() RETURN count(r) AS n");
      return { pass: rows[0]?.n === 1, detail: `relationships after two MERGE: ${json(rows)}` };
    },
  },
  {
    name: "DETACH DELETE",
    run: (execute) => {
      execute("CREATE (:Gone {key: 'g'})-[:IN_LIST]->(:GoneList {key: 'gl'})");
      execute("MATCH (n:Gone) DETACH DELETE n");
      const rows = execute("MATCH (n:Gone) RETURN count(n) AS n");
      const left = execute("MATCH (:GoneList)<-[r]-() RETURN count(r) AS n");
      return { pass: rows[0]?.n === 0 && left[0]?.n === 0, detail: `nodes ${json(rows)}, relationships ${json(left)}` };
    },
  },
  {
    name: "SET n = map",
    run: (execute) => {
      const rows = execute("CREATE (n:Mapped) SET n = $m RETURN n.key AS key, n.tags AS tags, n.year AS year", {
        m: { key: "m1", tags: ["a", "b"], year: 2025 },
      });
      return { pass: json(rows) === json([{ key: "m1", tags: ["a", "b"], year: 2025 }]), detail: `rows ${json(rows)}` };
    },
  },
  {
    name: "key index",
    run: (execute) => {
      execute("CREATE INDEX check_work_key IF NOT EXISTS FOR (n:Work) ON (n.key)");
      const indexes = execute("SHOW INDEXES").filter((r) => json(r.labelsOrTypes) === json(["Work"]) && json(r.properties) === json(["key"]));
      const rows = execute("MATCH (w:Work {key: 'W2'}) RETURN w.title AS title");
      return {
        pass: indexes.some((r) => r.type === "RANGE") && rows[0]?.title === "Red Sea",
        detail: `index ${json(indexes.map((r) => r.type))}, lookup ${json(rows)}`,
      };
    },
  },
  {
    name: "full-text index",
    run: (execute) => {
      execute("CREATE FULLTEXT INDEX check_work_text IF NOT EXISTS FOR (w:Work) ON EACH [w.title, w.authors]");
      const search = "MATCH (w:Work) SEARCH w IN (FULLTEXT INDEX check_work_text FOR $q LIMIT 10) SCORE AS score RETURN w.key AS key ORDER BY key";
      const byTitle = execute(search, { q: "silent*" }).map((r) => r.key);
      const byAuthor = execute(search, { q: "ada*" }).map((r) => r.key);
      return {
        pass: json(byTitle) === json(["W1"]) && json(byAuthor) === json(["W1", "W2"]),
        detail: `title "silent*" ${json(byTitle)}, author list "ada*" ${json(byAuthor)}`,
      };
    },
  },
  {
    name: "vector index",
    run: (execute) => {
      execute("CREATE VECTOR INDEX check_vec IF NOT EXISTS FOR (n:CheckVec) ON (n.embedding) OPTIONS {indexConfig: {`vector.dimensions`: 4, `vector.similarity_function`: 'cosine'}}");
      execute("UNWIND $rows AS r CREATE (n:CheckVec {key: r.key, embedding: r.embedding})", {
        rows: [{ key: "x", embedding: [1, 0, 0, 0] }, { key: "y", embedding: [0, 1, 0, 0] }],
      });
      const rows = execute("MATCH (n:CheckVec) SEARCH n IN (VECTOR INDEX check_vec FOR $q LIMIT 2) SCORE AS score RETURN n.key AS key, score", { q: [0.9, 0.1, 0, 0] });
      return { pass: rows[0]?.key === "x", detail: `nearest to [0.9, 0.1, 0, 0]: ${json(rows)}` };
    },
  },
  {
    name: "int8 vector",
    run: (execute) => {
      execute("CREATE VECTOR INDEX check_vec8 IF NOT EXISTS FOR (n:CheckVec8) ON (n.embedding) OPTIONS {indexConfig: {`vector.dimensions`: 4, `vector.similarity_function`: 'cosine'}}");
      execute("UNWIND $rows AS r CREATE (n:CheckVec8 {key: r.key}) SET n.embedding = vector(r.embedding, 4, INT8)", {
        rows: [{ key: "x", embedding: [127, 0, 0, 0] }, { key: "y", embedding: [0, 127, 0, 0] }],
      });
      const stored = execute("MATCH (n:CheckVec8 {key: 'y'}) RETURN n.embedding AS e");
      const rows = execute("MATCH (n:CheckVec8) SEARCH n IN (VECTOR INDEX check_vec8 FOR $q LIMIT 2) SCORE AS score RETURN n.key AS key, score", { q: [0.1, 0.9, 0, 0] });
      const storedType = (stored[0]?.e as { type?: string } | undefined)?.type;
      return {
        pass: storedType === "INTEGER8" && rows[0]?.key === "y",
        detail: `stored ${json(stored[0]?.e)}, nearest to [0.1, 0.9, 0, 0]: ${json(rows)}`,
      };
    },
  },
  {
    name: "partial writes after a failed statement",
    run: (execute) => {
      let error = "no error";
      try {
        execute("UNWIND [1, 2, 0] AS x CREATE (:CheckPartial {v: 10 / x})");
      } catch (e) {
        error = e instanceof Error ? e.message : String(e);
      }
      const rows = execute("MATCH (n:CheckPartial) RETURN count(n) AS n");
      const left = Number(rows[0]?.n ?? 0);
      return {
        pass: error !== "no error" && left === 0,
        detail: `partial writes: ${left > 0 ? "yes" : "no"} (${left} nodes left; statement error: ${error})`,
      };
    },
  },
];

export function runRelateCases(execute: Execute): CheckCase[] {
  let setupError: string | null = null;
  try {
    for (const statement of SETUP) execute(statement, { works: WORKS });
  } catch (e) {
    setupError = e instanceof Error ? e.message : String(e);
  }
  return PROBES.map(({ name, run }) => {
    if (setupError) return { name, pass: false, detail: `setup failed: ${setupError}` };
    try {
      return { name, ...run(execute) };
    } catch (e) {
      return { name, pass: false, detail: `error: ${e instanceof Error ? e.message : String(e)}` };
    }
  });
}
