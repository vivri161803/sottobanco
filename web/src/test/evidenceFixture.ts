import type { Snapshot } from "../core/snapshot";

type Membership = Record<string, string[]>;

const EMB = Buffer.from(new Int8Array(384).buffer).toString("base64");

function build(
  version: string,
  titles: Record<string, string>,
  members: Membership,
  labels: Record<string, string>,
): Snapshot {
  const edges: Snapshot["edges"] = { WRITTEN_BY: [], HAS_SUBJECT: [], IN_LIST: [] };
  const degree: Record<string, number> = {};
  const authorOf: Record<string, string> = {};
  for (const [work, bridges] of Object.entries(members)) {
    for (const b of bridges) {
      const kind = b.startsWith("author:") ? "WRITTEN_BY" : b.startsWith("subject:") ? "HAS_SUBJECT" : "IN_LIST";
      edges[kind].push([work, b]);
      degree[b] = (degree[b] ?? 0) + 1;
      if (kind === "WRITTEN_BY") authorOf[work] = labels[b];
    }
  }
  const group = (prefix: string) =>
    Object.keys(degree)
      .filter((k) => k.startsWith(prefix))
      .map((key) => ({ key, label: labels[key] ?? key, degree: degree[key] }));
  return {
    version,
    built_at: "2026-11-27T00:00:00Z",
    max_work_degree: Math.max(...Object.values(members).map((b) => b.length)),
    embedding: { model: "fixture", dim: 384, prefix_query: "query: ", prefix_passage: "passage: " },
    works: Object.keys(members).map((key) => ({
      key,
      title: titles[key] ?? key,
      first_year: 2024,
      languages: ["eng"],
      genre: "other",
      blurb: "",
      authors: authorOf[key] ? [authorOf[key]] : [],
      emb: EMB,
    })),
    authors: group("author:"),
    subjects: group("subject:"),
    lists: group("list:"),
    edges,
  } as Snapshot;
}

export function evidenceSnapshot(): Snapshot {
  return build(
    "ol-evidence-v1",
    { SEEDW: "Book A", BOOKW: "Book B", MIDW: "Book M", ISOW: "Book Iso", ISO2W: "Book Iso2" },
    {
      SEEDW: ["author:AX", "subject:S1", "list:L1", "subject:S2"],
      BOOKW: ["author:AX", "subject:S1", "list:L1", "list:L2"],
      MIDW: ["subject:S2", "list:L2"],
      ISOW: ["author:AZ", "subject:S9"],
      ISO2W: ["author:AY", "subject:S9"],
    },
    {
      "author:AX": "Author X",
      "author:AY": "Author Y",
      "author:AZ": "Author Z",
      "subject:S1": "Subject One",
      "subject:S2": "Subject Two",
      "subject:S9": "Subject Nine",
      "list:L1": "List One",
      "list:L2": "List Two",
    },
  );
}

export function bigFixture(n: number): Snapshot {
  const members: Membership = {
    SEEDW: ["author:A0", "subject:BIGA"],
    TARGETW: ["author:A1", "subject:BIGB"],
  };
  const titles: Record<string, string> = { SEEDW: "Seed Book", TARGETW: "Target Book" };
  for (let i = 1; i <= n; i++) {
    members[`BIG${i}W`] = [`author:AB${i}`, "subject:BIGA", "subject:BIGB"];
    titles[`BIG${i}W`] = `Big Book ${i}`;
  }
  return build("ol-big-v1", titles, members, { "subject:BIGA": "Big A", "subject:BIGB": "Big B" });
}
