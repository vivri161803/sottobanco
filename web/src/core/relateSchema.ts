export const IMPORT_BATCH = 1000;

export const KEY_INDEXES = ["Work", "Author", "Subject", "List", "CatalogVersion"].map(
  (label) => `CREATE INDEX ${label.toLowerCase()}_key IF NOT EXISTS FOR (n:${label}) ON (n.key)`,
);

export const CREATE_NODES: Record<"Author" | "Subject" | "List", string> = {
  Author: "UNWIND $rows AS r CREATE (n:Author) SET n = r",
  Subject: "UNWIND $rows AS r CREATE (n:Subject) SET n = r",
  List: "UNWIND $rows AS r CREATE (n:List) SET n = r",
};

export const createWorkNodes = (dim: number) =>
  `UNWIND $rows AS r CREATE (n:Work) SET n = r.props, n.embedding = vector(r.embedding, ${dim}, INT8)`;

export const CREATE_EDGES: Record<"WRITTEN_BY" | "HAS_SUBJECT" | "IN_LIST", string> = {
  WRITTEN_BY: "UNWIND $rows AS e MATCH (a:Work {key: e[0]}), (b:Author {key: e[1]}) CREATE (a)-[:WRITTEN_BY]->(b)",
  HAS_SUBJECT: "UNWIND $rows AS e MATCH (a:Work {key: e[0]}), (b:Subject {key: e[1]}) CREATE (a)-[:HAS_SUBJECT]->(b)",
  IN_LIST: "UNWIND $rows AS e MATCH (a:Work {key: e[0]}), (b:List {key: e[1]}) CREATE (a)-[:IN_LIST]->(b)",
};

export const FULLTEXT_INDEX = "CREATE FULLTEXT INDEX work_text IF NOT EXISTS FOR (w:Work) ON EACH [w.title, w.authors]";

export const vectorIndex = (dim: number) =>
  `CREATE VECTOR INDEX work_emb IF NOT EXISTS FOR (w:Work) ON (w.embedding) OPTIONS {indexConfig: {\`vector.dimensions\`: ${dim}, \`vector.similarity_function\`: 'cosine'}}`;

export const SEARCH_TEXT =
  "MATCH (w:Work) SEARCH w IN (FULLTEXT INDEX work_text FOR $q LIMIT $k) SCORE AS score RETURN w.key AS key, score ORDER BY score DESC";

export const SEARCH_VECTOR =
  "MATCH (w:Work) SEARCH w IN (VECTOR INDEX work_emb FOR $v LIMIT $k) SCORE AS score RETURN w.key AS key, score ORDER BY score DESC";

export const READ_CATALOG_VERSION = "MATCH (c:CatalogVersion) RETURN c.version AS version LIMIT 1";

export const WRITE_CATALOG_VERSION =
  "CREATE (:CatalogVersion {key: 'catalog', version: $version, built_at: $built_at, max_work_degree: $max_work_degree})";

export function fullTextQuery(text: string): string | null {
  const terms = text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").match(/[a-z0-9]+/g);
  return terms?.length ? terms.map((t) => `${t}*`).join(" AND ") : null;
}

export function decodeEmbedding(base64: string): number[] {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  return Array.from(new Int8Array(bytes.buffer));
}
