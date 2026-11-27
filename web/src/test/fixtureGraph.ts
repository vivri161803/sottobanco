import type { Snapshot } from "../core/snapshot";

const WORK_LANGS: Record<number, string[]> = {
  1: ["eng"], 2: ["eng"], 3: ["eng"], 4: ["eng"], 5: ["eng"], 6: ["eng"], 7: ["eng"], 8: ["eng"],
  9: ["ita"], 10: ["ita"], 11: ["ita"], 12: [],
};

const WORK_B: Record<number, string[]> = {
  1: ["author:OL1A", "subject:s1", "list:OL1L"],
  2: ["author:OL1A", "subject:s2", "list:OL2L"],
  3: ["author:OL1A", "subject:s3"],
  4: ["author:OL2A", "subject:s1", "subject:s2"],
  5: ["author:OL2A", "subject:s3", "subject:s5", "list:OL1L"],
  6: ["author:OL3A", "subject:s1", "subject:s4"],
  7: ["author:OL3A", "subject:s2", "list:OL2L"],
  8: ["author:OL3A", "subject:s3"],
  9: ["author:OL3A", "subject:s4", "subject:s5", "list:OL1L"],
  10: ["author:OL3A", "subject:s4", "subject:s5", "list:OL2L"],
  11: ["author:OL4A", "subject:s6"],
  12: ["author:OL4A", "subject:s6"],
};

const AUTHOR_NAMES: Record<string, string> = {
  "author:OL1A": "Ada Writer",
  "author:OL2A": "Bruno Pen",
  "author:OL3A": "Carla Elder",
  "author:OL4A": "Dario Far",
};

function emb(i: number): string {
  const v = new Int8Array(384);
  const n = i === 10 ? 9 : i;
  for (let j = 0; j < 384; j++) v[j] = ((n * 31 + j * 7) % 255) - 127;
  return Buffer.from(v.buffer).toString("base64");
}

export function fixtureSnapshot(): Snapshot {
  const edges: Snapshot["edges"] = { WRITTEN_BY: [], HAS_SUBJECT: [], IN_LIST: [] };
  const degree: Record<string, number> = {};
  const workKey = (i: number) => `OL${i}W`;
  for (let i = 1; i <= 12; i++) {
    for (const b of WORK_B[i]) {
      const kind = b.startsWith("author:") ? "WRITTEN_BY" : b.startsWith("subject:") ? "HAS_SUBJECT" : "IN_LIST";
      edges[kind].push([workKey(i), b]);
      degree[b] = (degree[b] ?? 0) + 1;
    }
  }
  const works = Array.from({ length: 12 }, (_, k) => {
    const i = k + 1;
    const author = WORK_B[i].find((b) => b.startsWith("author:"))!;
    return {
      key: workKey(i),
      title: `Book ${i}`,
      first_year: 2024,
      languages: WORK_LANGS[i],
      genre: "other",
      blurb: `Blurb of book ${i}`,
      authors: [AUTHOR_NAMES[author]],
      emb: emb(i),
    };
  });
  const authors = Object.keys(AUTHOR_NAMES).map((key) => ({ key, label: AUTHOR_NAMES[key], degree: degree[key] }));
  const subjects = [1, 2, 3, 4, 5, 6].map((n) => ({ key: `subject:s${n}`, label: `Subject ${n}`, degree: degree[`subject:s${n}`] }));
  const lists = ["OL1L", "OL2L"].map((n) => ({ key: `list:${n}`, label: `List ${n}`, degree: degree[`list:${n}`] }));
  const maxWorkDegree = Math.max(...Object.values(WORK_B).map((b) => b.length));
  return {
    version: "ol-fixture-v1",
    built_at: "2026-11-27T00:00:00Z",
    max_work_degree: maxWorkDegree,
    embedding: { model: "fixture", dim: 384, prefix_query: "query: ", prefix_passage: "passage: " },
    works,
    authors,
    subjects,
    lists,
    edges,
  } as Snapshot;
}
