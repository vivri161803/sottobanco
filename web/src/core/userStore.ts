import type { GenreId } from "../types";

export type LibrarySource = "onboarding" | "search" | "like";

export interface LibraryEntry {
  work_key: string;
  source: LibrarySource;
  at: string;
}

export interface UserProfile {
  languages: string[];
  language_mode: "soft" | "hard";
  genres: GenreId[];
}

export interface UserData extends UserProfile {
  hidden: string[];
  library: LibraryEntry[];
}

export interface UserStoreRelate {
  request(
    type: "query" | "write",
    payload: { cypher: string; params?: Record<string, unknown> },
  ): Promise<Record<string, unknown>[]>;
}

const READ_USER =
  "MATCH (u:User {id: 'me'}) RETURN u.languages AS languages, u.language_mode AS language_mode, u.genres AS genres, u.hidden AS hidden";
const READ_LIBRARY =
  "MATCH (:User {id: 'me'})-[c:CANDIDATE]->(w:Work) RETURN w.key AS work_key, c.source AS source, c.at AS at ORDER BY at, work_key";
const SAVE_PROFILE =
  "MERGE (u:User {id: 'me'}) ON CREATE SET u.hidden = [] SET u.languages = $languages, u.language_mode = $language_mode, u.genres = $genres";
const ADD_TO_LIBRARY =
  "MATCH (u:User {id: 'me'}), (w:Work {key: $key}) MERGE (u)-[c:CANDIDATE]->(w) ON CREATE SET c.source = $source, c.at = $at";
const REMOVE_FROM_LIBRARY = "MATCH (:User {id: 'me'})-[c:CANDIDATE]->(:Work {key: $key}) DELETE c";
const LIBRARY_KEYS = "MATCH (:User {id: 'me'})-[:CANDIDATE]->(w:Work) RETURN w.key AS key";

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

export function createUserStore(relate: UserStoreRelate, now: () => string = () => new Date().toISOString()) {
  const query = (cypher: string, params?: Record<string, unknown>) => relate.request("query", { cypher, params });
  const write = (cypher: string, params?: Record<string, unknown>) => relate.request("write", { cypher, params });

  return {
    async load(): Promise<UserData | null> {
      const [user] = await query(READ_USER);
      if (!user) return null;
      const library = (await query(READ_LIBRARY)).map((row) => ({
        work_key: String(row.work_key),
        source: String(row.source) as LibrarySource,
        at: String(row.at),
      }));
      return {
        languages: strings(user.languages),
        language_mode: user.language_mode === "hard" ? "hard" : "soft",
        genres: strings(user.genres) as GenreId[],
        hidden: strings(user.hidden),
        library,
      };
    },
    async saveProfile(profile: UserProfile): Promise<void> {
      await write(SAVE_PROFILE, {
        languages: [...profile.languages],
        language_mode: profile.language_mode,
        genres: [...profile.genres],
      });
    },
    async addToLibrary(workKey: string, source: LibrarySource): Promise<void> {
      await write(ADD_TO_LIBRARY, { key: workKey, source, at: now() });
    },
    async removeFromLibrary(workKey: string): Promise<void> {
      await write(REMOVE_FROM_LIBRARY, { key: workKey });
    },
    async exclusions(): Promise<string[]> {
      return (await query(LIBRARY_KEYS)).map((row) => String(row.key));
    },
  };
}

export type UserStore = ReturnType<typeof createUserStore>;
