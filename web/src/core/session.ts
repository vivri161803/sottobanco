import type { GenreId, SessionInput } from "../types";
import { seedWeights } from "../lib/weights";

export interface SeedsSessionArgs {
  mode: "seeds";
  seeds: string[];
  languages: string[];
  language_mode: "soft" | "hard";
  genres: GenreId[];
  exclude: string[];
  graph_version: string;
  titles?: Record<string, string>;
}

export interface TasteSessionArgs {
  mode: "taste";
  query: string;
  query_vector: number[];
  seeds: string[];
  languages: string[];
  language_mode: "soft" | "hard";
  genres: GenreId[];
  exclude: string[];
  graph_version: string;
}

export type SessionArgs = SeedsSessionArgs | TasteSessionArgs;

export function buildSessionInput(args: SessionArgs): SessionInput {
  const weights = seedWeights(args.seeds.length);
  const seeds = args.seeds.slice(0, weights.length).map((id, i) => ({ id, rank: i + 1, w: weights[i] }));
  const exclude = [...new Set([...seeds.map((s) => s.id), ...args.exclude])];
  if (args.mode === "taste") {
    return {
      mode: "taste",
      query: args.query,
      query_vector: [...args.query_vector],
      seeds,
      languages: [...args.languages],
      language_mode: args.language_mode,
      genres: [...args.genres],
      exclude,
      intent: args.query,
      graph_version: args.graph_version,
    };
  }
  const titles = seeds.map((s) => args.titles?.[s.id] ?? s.id);
  const intentParts = [`Books like ${titles.join(", ")}`];
  if (args.genres.length) intentParts.push(`genres: ${args.genres.join(", ")}`);
  if (args.languages.length) intentParts.push(`languages: ${args.languages.join(", ")}`);
  return {
    mode: args.mode,
    seeds,
    languages: [...args.languages],
    language_mode: args.language_mode,
    genres: [...args.genres],
    exclude,
    intent: intentParts.join("; "),
    graph_version: args.graph_version,
  };
}
