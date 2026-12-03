// Types matching the run JSON contract (prompt, section 8).

export type RunResult = Run;

export type GenreId =
  | "literary" | "crime" | "scifi" | "fantasy" | "romance" | "horror"
  | "historical" | "nonfiction" | "memoir" | "poetry" | "kids" | "other";

export type Lang = string;
export type Algo = "pixie" | "tog";
export type NodeKind = "book" | "author" | "subject" | "list";
export type ClaimKind = "same_author" | "shared_subject" | "same_list" | "indirect";

export interface Book {
  id: string;            // es. "OL111W"
  title: string;
  authors: string[];
  year: number;
  languages: Lang[];
  genre: GenreId;
  blurb: string;
  subjects: string[];    // subject ids
  lists: string[];       // list ids
}

export interface Bridge { id: string; kind: Exclude<NodeKind, "book">; label: string; }

export interface Seed { id: string; title: string; rank: number; w: number; }

export interface Path { id: string; seed: string; nodes: string[]; weight: number; }

export interface Claim {
  id: string; kind: ClaimKind; seed: string; via: string; path: string; hint: string;
}

export interface Explanation {
  source: "llm" | "template";
  text: string;          // LLM citations look like "[c1]" and become superscript note marks
  cited: string[];
  fallback?: boolean;    // true when the LLM cited badly and we fell back to the template
}

export interface Recommendation {
  rank: number;
  book: Pick<Book, "id" | "title" | "languages" | "genre" | "blurb"> & { authors: string[] };
  score: number;
  raw_score: number;
  seeds: { id: string; share: number }[];
  via: { id: string; type: Bridge["kind"]; label: string; count: number }[];
  paths: Path[];
  claims: Claim[];
  explanation: Explanation;
}

export interface ToGStep { i: number; cypher: string[]; chosen: string[]; pruned: string[]; why?: Record<string, string>; scores?: Record<string, number>; entered?: string[]; }

export interface Run {
  run: {
    id: string; algo: Algo; graph_version: string;
    params: Record<string, number>;
    started_at: string;
    duration_ms: number;
    llm: { used: boolean; model: string | null; calls: number };
  };
  profile: { seeds: Seed[]; languages: Lang[]; language_mode: "soft" | "hard"; genres: GenreId[] };
  recommendations: Recommendation[];
  trace: { kind: "pixie"; steps_total: number; steps_per_seed: Record<string, number>; early_stopped: boolean } | { kind: "tog"; steps: ToGStep[] };
}

export type PrivacyState = "device" | "remote" | "local-llm";

export interface SessionSeed { id: string; rank: number; w: number; }

export interface SessionInput {
  mode: "taste" | "seeds";
  query?: string;
  query_vector?: number[];
  seeds: SessionSeed[];
  languages: Lang[];
  language_mode: "soft" | "hard";
  genres: GenreId[];
  exclude: string[];
  intent: string;
  graph_version: string;
}

export interface Candidate {
  id: string;
  score: number;
  seedWeight: Record<string, number>;
  via: Record<string, number>;
  paths: Path[];
}

export interface ExportV1 {
  format: "sottobanco-export-v1";
  graph_version: string | null;
  user: { languages: string[]; language_mode: "soft" | "hard"; genres: string[]; hidden: string[] } | null;
  library: { work_key: string; source: string; at: string }[];
  sessions: {
    id: string;
    at: string;
    mode: string;
    query: string;
    seeds: { work_key: string; rank: number; w: number }[];
    runs: {
      id: string;
      algo: string;
      graph_version: string;
      params: unknown;
      at: string;
      duration_ms: number;
      steps: { i: number; cypher: unknown; chosen: unknown; pruned: unknown }[];
      recs: {
        id: string;
        rank: number;
        score: number;
        work_key: string;
        title: string;
        explanation: string;
        explanation_source: string;
        claims: unknown;
        paths: unknown;
      }[];
    }[];
  }[];
  feedback: { rec_id: string; value: string; at: string }[];
}
