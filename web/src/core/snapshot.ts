export interface SnapshotWork {
  key: string;
  title: string;
  first_year: number;
  languages: string[];
  genre: string;
  blurb: string;
  authors: string[];
  emb: string;
}

export interface SnapshotGroup {
  key: string;
  label: string;
  degree: number;
  kind?: "subject" | "place" | "time";
}

export type SnapshotEdge = [string, string];

export interface Snapshot {
  version: string;
  built_at: string;
  max_work_degree: number;
  embedding: { model: string; dim: number; prefix_query: string; prefix_passage: string };
  works: SnapshotWork[];
  authors: SnapshotGroup[];
  subjects: SnapshotGroup[];
  lists: SnapshotGroup[];
  edges: { WRITTEN_BY: SnapshotEdge[]; HAS_SUBJECT: SnapshotEdge[]; IN_LIST: SnapshotEdge[] };
}

export type BridgeType = "author" | "subject" | "list";

export function bridgeType(key: string): BridgeType | null {
  const prefix = key.slice(0, key.indexOf(":"));
  return prefix === "author" || prefix === "subject" || prefix === "list" ? prefix : null;
}
