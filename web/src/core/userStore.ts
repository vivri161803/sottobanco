import type { Algo, Claim, Explanation, GenreId, Path, Recommendation, RunResult, Seed, ToGStep } from "../types";
import { bridgeType } from "./snapshot";

export type LibrarySource = "onboarding" | "search" | "like";

export interface LibraryEntry {
  work_key: string;
  source: LibrarySource;
  at: string;
}

export interface HistorySeed {
  work_key: string;
  rank: number;
  w: number;
}

export interface HistoryRun {
  id: string;
  algo: Algo;
}

export interface HistorySession {
  id: string;
  at: string;
  mode: "taste" | "seeds";
  query: string;
  seeds: HistorySeed[];
  algos: Algo[];
  runs: HistoryRun[];
  liked: number;
}

export interface CompareRec {
  workKey: string;
  title: string;
  rank: number;
  claims: Claim[];
  paths: Path[];
}

export interface CompareRunInfo {
  id: string;
  durationMs?: number;
  llmCalls?: number;
  graphVersion?: string;
}

export interface CompareSession {
  id: string;
  at: string;
  mode: "taste" | "seeds";
  query: string;
  seeds: string[];
  pixie: CompareRec[];
  tog: CompareRec[];
  runs: Partial<Record<Algo, CompareRunInfo>>;
}

export interface UserProfile {
  languages: string[];
  language_mode: "soft" | "hard";
  genres: GenreId[];
}

export type FeedbackValue = "like" | "dislike" | "undo";

export type EvidenceNodeType = "Author" | "Subject" | "List" | "Work";

export interface ProfileEvidenceItem {
  key: string;
  label: string;
  type: EvidenceNodeType;
  count: number;
}

export interface UserData extends UserProfile {
  hidden: string[];
  library: LibraryEntry[];
  disliked?: string[];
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
const READ_REC_FEEDBACK =
  "MATCH (:User {id: 'me'})-[f:FEEDBACK]->(x:Rec) RETURN x.id AS id, x.work_key AS key, x.title AS title, f.value AS value, f.at AS at";
const ADD_FEEDBACK =
  "MATCH (u:User {id: 'me'}), (x:Rec {id: $id}) MERGE (u)-[f:FEEDBACK {value: $value}]->(x) SET f.at = $at " +
  "WITH u, x WHERE $value = 'like' MATCH (x)-[:OF]->(w:Work) MERGE (u)-[c:CANDIDATE]->(w) ON CREATE SET c.source = 'like', c.at = $at";
const FEEDBACK_TARGET = "MATCH (:User {id: 'me'}), (x:Rec {id: $id}) RETURN x.id AS id";
const READ_HISTORY_SESSIONS =
  "MATCH (:User {id: 'me'})-[:HAD]->(s:Session) RETURN s.id AS id, s.at AS at, s.mode AS mode, s.query AS query ORDER BY at DESC LIMIT 50";
const READ_HISTORY_RUNS =
  "UNWIND $sids AS sid MATCH (s:Session {id: sid})-[:RAN]->(r:Run) RETURN sid, r.id AS id, r.algo AS algo, r.at AS at";
const READ_HISTORY_SEEDS =
  "UNWIND $sids AS sid MATCH (s:Session {id: sid})-[sb:SEEDED_BY]->(w:Work) RETURN sid, w.key AS work_key, sb.rank AS rank, sb.w AS w ORDER BY rank";
const READ_HISTORY_LIKES =
  "UNWIND $sids AS sid MATCH (s:Session {id: sid})-[:RAN]->(:Run)-[:PRODUCED]->(x:Rec)<-[f:FEEDBACK {value: 'like'}]-(:User) RETURN sid, count(f) AS liked";
const READ_RUN =
  "MATCH (r:Run {id: $runId}) OPTIONAL MATCH (s:Session)-[:RAN]->(r) RETURN r.id AS id, r.algo AS algo, r.graph_version AS graph_version, r.params AS params, r.at AS at, r.duration_ms AS duration_ms, r.llm_calls AS llm_calls, s.id AS sid";
const READ_RUN_SEEDS =
  "MATCH (s:Session {id: $sid})-[sb:SEEDED_BY]->(w:Work) RETURN w.key AS id, w.title AS title, sb.rank AS rank, sb.w AS w ORDER BY rank";
const READ_RUN_RECS =
  "MATCH (:Run {id: $runId})-[:PRODUCED]->(x:Rec) OPTIONAL MATCH (x)-[:OF]->(w:Work) RETURN x.rank AS rank, x.score AS score, x.work_key AS work_key, x.title AS title, x.explanation AS explanation, x.explanation_source AS explanation_source, x.explanation_meta AS explanation_meta, x.claims AS claims, x.paths AS paths, w.authors AS authors, w.languages AS languages, w.genre AS genre, w.blurb AS blurb ORDER BY rank";
const READ_RUN_STEPS =
  "MATCH (:Run {id: $runId})-[st:STEP]->(t:Step) RETURN st.i AS i, t.cypher AS cypher, t.chosen AS chosen, t.pruned AS pruned ORDER BY i";
const CATALOGUE_LABELS = {
  work: "Work",
  author: "Author",
  subject: "Subject",
  list: "List",
} as const;
const READ_HIDDEN = "MATCH (u:User {id: 'me'}) RETURN u.hidden AS hidden";
const HIDE_FROM_PROFILE =
  "MATCH (u:User {id: 'me'}) SET u.hidden = CASE WHEN u.hidden IS NULL THEN [$key] WHEN $key IN u.hidden THEN u.hidden ELSE u.hidden + [$key] END";
const MEMORY_LIMIT = 5;
const MEMORY_LABEL_LIMIT = 120;
const READ_FEEDBACK_TITLES =
  "MATCH (:User {id: 'me'})-[f:FEEDBACK {value: $value}]->(x:Rec) RETURN x.work_key AS key, x.title AS title, f.at AS at";
const READ_MEMORY_SUBJECTS =
  "MATCH (:User {id: 'me'})-[:FEEDBACK {value: 'like'}]->(x:Rec)-[:EVIDENCE]->(n:Subject) RETURN n.key AS key, n.label AS label, count(DISTINCT x) AS count";
const READ_COMPARE_SESSION =
  "MATCH (s:Session {id: $sid}) RETURN s.id AS id, s.at AS at, s.mode AS mode, s.query AS query";
const READ_COMPARE_SEEDS =
  "MATCH (s:Session {id: $sid})-[sb:SEEDED_BY]->(w:Work) RETURN w.key AS work_key, sb.rank AS rank ORDER BY rank";
const READ_COMPARE_RUNS =
  "MATCH (s:Session {id: $sid})-[:RAN]->(r:Run) RETURN r.id AS id, r.algo AS algo, r.duration_ms AS duration_ms, r.llm_calls AS llm_calls, r.graph_version AS graph_version, r.at AS at";
const READ_COMPARE_RECS =
  "MATCH (s:Session {id: $sid})-[:RAN]->(r:Run)-[:PRODUCED]->(x:Rec) RETURN r.id AS run_id, r.algo AS algo, x.work_key AS work_key, x.title AS title, x.rank AS rank, x.claims AS claims, x.paths AS paths";

const EVIDENCE_QUERIES: readonly [EvidenceNodeType, string][] = (
  [
    ["Author", "label"],
    ["Subject", "label"],
    ["List", "label"],
    ["Work", "title"],
  ] as const
).map(([type, prop]) => [
  type,
  `MATCH (:User {id: 'me'})-[:FEEDBACK {value: 'like'}]->(x:Rec)-[:EVIDENCE]->(n:${type}) RETURN n.key AS key, n.${prop} AS label, count(DISTINCT x) AS count`,
]);

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

const cutLabel = (text: string): string => (text.length > MEMORY_LABEL_LIMIT ? text.slice(0, MEMORY_LABEL_LIMIT) : text);

function takeDistinctLabels(raw: Iterable<string>): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const text of raw) {
    const label = cutLabel(text);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    out.push(label);
    if (out.length >= MEMORY_LIMIT) break;
  }
  return out;
}

function topTitles(rows: Record<string, unknown>[]): string[] {
  const byKey = new Map<string, { key: string; title: string; at: string }>();
  for (const row of rows) {
    const key = String(row.key ?? "");
    const title = String(row.title ?? key).trim();
    if (!title) continue;
    const at = String(row.at ?? "");
    const id = key || title;
    const prev = byKey.get(id);
    if (!prev || at > prev.at || (at === prev.at && title < prev.title)) {
      byKey.set(id, { key, title, at });
    }
  }
  const sorted = [...byKey.values()].sort(
    (a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0) || a.title.localeCompare(b.title) || a.key.localeCompare(b.key),
  );
  return takeDistinctLabels(sorted.map((item) => item.title));
}

function topSubjects(rows: Record<string, unknown>[]): string[] {
  const sorted = rows
    .map((row) => ({
      key: String(row.key ?? ""),
      label: String(row.label ?? row.key ?? "").trim(),
      count: Number(row.count),
    }))
    .filter((item) => item.label.length > 0 && item.count > 0)
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label) || a.key.localeCompare(b.key));
  return takeDistinctLabels(sorted.map((item) => item.label));
}

function parseAlgos(value: unknown): Algo[] {
  if (!Array.isArray(value)) return [];
  const out: Algo[] = [];
  for (const item of value) {
    if ((item === "pixie" || item === "tog") && !out.includes(item)) out.push(item);
  }
  return out;
}

function parseJsonArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value !== "string" || !value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function latestDislikes(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  const latest = new Map<string, Record<string, unknown>>();
  for (const row of rows) {
    const id = String(row.id);
    const prev = latest.get(id);
    if (!prev || String(row.at ?? "") > String(prev.at ?? "")) latest.set(id, row);
  }
  return [...latest.values()].filter((row) => row.value === "dislike");
}

function finiteNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

function compareRecOrder(a: CompareRec, b: CompareRec): number {
  return a.rank - b.rank || (a.workKey < b.workKey ? -1 : a.workKey > b.workKey ? 1 : 0);
}

function parseNumericRecord(value: unknown): Record<string, number> {
  let raw: unknown = value;
  if (typeof raw === "string") {
    if (!raw) return {};
    try {
      raw = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

function parseExplanation(row: Record<string, unknown>): Explanation {
  const source: Explanation["source"] = row.explanation_source === "llm" ? "llm" : "template";
  const text = String(row.explanation ?? "");
  let cited: string[] = [];
  let fallback = false;
  const metaRaw = row.explanation_meta;
  let meta: Record<string, unknown> | null = null;
  if (typeof metaRaw === "string" && metaRaw) {
    try {
      const parsed: unknown = JSON.parse(metaRaw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        meta = parsed as Record<string, unknown>;
      }
    } catch {
      meta = null;
    }
  } else if (metaRaw && typeof metaRaw === "object" && !Array.isArray(metaRaw)) {
    meta = metaRaw as Record<string, unknown>;
  }
  if (meta) {
    cited = strings(meta.cited);
    fallback = meta.fallback === true;
  }
  const out: Explanation = { source, text, cited };
  if (fallback) out.fallback = true;
  return out;
}

function seedsFromPaths(paths: Path[]): { id: string; share: number }[] {
  const weights = new Map<string, number>();
  for (const path of paths) {
    if (!path || typeof path.seed !== "string" || !path.seed) continue;
    const w = typeof path.weight === "number" && Number.isFinite(path.weight) && path.weight > 0 ? path.weight : 1;
    weights.set(path.seed, (weights.get(path.seed) ?? 0) + w);
  }
  let total = 0;
  for (const w of weights.values()) total += w;
  return [...weights.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([id, w]) => ({ id, share: total > 0 ? w / total : 0 }));
}

function byAtThenId(a: { at: string; id: string }, b: { at: string; id: string }): number {
  if (a.at !== b.at) return a.at < b.at ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function createUserStore(relate: UserStoreRelate, now: () => string = () => new Date().toISOString()) {
  const query = (cypher: string, params?: Record<string, unknown>) => relate.request("query", { cypher, params });
  const write = (cypher: string, params?: Record<string, unknown>) => relate.request("write", { cypher, params });
  const currentDislikes = async () => latestDislikes(await query(READ_REC_FEEDBACK));
  const dislikedKeys = async () => [...new Set((await currentDislikes()).map((row) => String(row.key)))].sort();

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
        disliked: await dislikedKeys(),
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
      const library = (await query(LIBRARY_KEYS)).map((row) => String(row.key));
      return [...new Set([...library, ...(await dislikedKeys())])];
    },
    async addFeedback(recId: string, value: FeedbackValue): Promise<void> {
      if (!(await query(FEEDBACK_TARGET, { id: recId })).length) {
        throw new Error(`recommendation ${recId} is not saved on this device`);
      }
      await write(ADD_FEEDBACK, { id: recId, value, at: now() });
    },
    async history(): Promise<HistorySession[]> {
      const sessionRows = await query(READ_HISTORY_SESSIONS);
      if (!sessionRows.length) return [];
      const sids = sessionRows.map((row) => String(row.id));
      const [runRows, seedRows, likeRows] = await Promise.all([
        query(READ_HISTORY_RUNS, { sids }),
        query(READ_HISTORY_SEEDS, { sids }),
        query(READ_HISTORY_LIKES, { sids }),
      ]);
      const runsBySid = new Map<string, { id: string; algo: Algo; at: string }[]>();
      for (const row of runRows) {
        const algo = row.algo === "pixie" || row.algo === "tog" ? row.algo : null;
        if (!algo) continue;
        const sid = String(row.sid);
        const list = runsBySid.get(sid) ?? [];
        list.push({ id: String(row.id), algo, at: String(row.at ?? "") });
        runsBySid.set(sid, list);
      }
      for (const list of runsBySid.values()) list.sort(byAtThenId);
      const seedsBySid = new Map<string, HistorySeed[]>();
      for (const row of seedRows) {
        const sid = String(row.sid);
        const list = seedsBySid.get(sid) ?? [];
        list.push({ work_key: String(row.work_key), rank: Number(row.rank), w: Number(row.w) });
        seedsBySid.set(sid, list);
      }
      for (const list of seedsBySid.values()) list.sort((a, b) => a.rank - b.rank);
      const likesBySid = new Map<string, number>();
      for (const row of likeRows) likesBySid.set(String(row.sid), Number(row.liked));
      return sessionRows.map((row) => {
        const id = String(row.id);
        const runs: HistoryRun[] = (runsBySid.get(id) ?? []).map(({ id: runId, algo }) => ({ id: runId, algo }));
        return {
          id,
          at: String(row.at),
          mode: row.mode === "taste" ? "taste" : "seeds",
          query: String(row.query ?? ""),
          seeds: seedsBySid.get(id) ?? [],
          algos: parseAlgos(runs.map((r) => r.algo)),
          runs,
          liked: likesBySid.get(id) ?? 0,
        };
      });
    },
    async runResult(runId: string): Promise<RunResult | null> {
      if (!runId) return null;
      const [runRow] = await query(READ_RUN, { runId });
      if (!runRow) return null;
      const algo: Algo = runRow.algo === "tog" ? "tog" : "pixie";
      const sid = typeof runRow.sid === "string" && runRow.sid ? runRow.sid : null;
      const [seedRows, recRows, stepRows] = await Promise.all([
        sid ? query(READ_RUN_SEEDS, { sid }) : Promise.resolve([]),
        query(READ_RUN_RECS, { runId }),
        algo === "tog" ? query(READ_RUN_STEPS, { runId }) : Promise.resolve([]),
      ]);
      const seeds: Seed[] = [...seedRows]
        .map((row) => ({
          id: String(row.id),
          title: String(row.title ?? row.id),
          rank: Number(row.rank),
          w: Number(row.w),
        }))
        .sort((a, b) => a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
      const recommendations: Recommendation[] = [...recRows]
        .map((row) => {
          const workKey = String(row.work_key);
          const score = finiteNumber(row.score) ?? 0;
          const paths = parseJsonArray<Path>(row.paths);
          const claims = parseJsonArray<Claim>(row.claims);
          const genre = typeof row.genre === "string" && row.genre ? (row.genre as GenreId) : "other";
          return {
            rank: Number(row.rank),
            book: {
              id: workKey,
              title: String(row.title ?? workKey),
              authors: strings(row.authors),
              languages: strings(row.languages),
              genre,
              blurb: typeof row.blurb === "string" ? row.blurb : "",
            },
            score,
            raw_score: score,
            seeds: seedsFromPaths(paths),
            via: [],
            paths,
            claims,
            explanation: parseExplanation(row),
          };
        })
        .sort((a, b) => a.rank - b.rank || (a.book.id < b.book.id ? -1 : a.book.id > b.book.id ? 1 : 0));
      const trace: RunResult["trace"] =
        algo === "tog"
          ? {
              kind: "tog",
              steps: [...stepRows]
                .sort((a, b) => Number(a.i) - Number(b.i))
                .map(
                  (row): ToGStep => ({
                    i: Number(row.i),
                    cypher: parseJsonArray<unknown>(row.cypher).map(String),
                    chosen: parseJsonArray<unknown>(row.chosen).map(String),
                    pruned: parseJsonArray<unknown>(row.pruned).map(String),
                  }),
                ),
            }
          : { kind: "pixie", steps_total: 0, steps_per_seed: {}, early_stopped: false };
      return {
        run: {
          id: String(runRow.id),
          algo,
          graph_version: String(runRow.graph_version ?? ""),
          params: parseNumericRecord(runRow.params),
          started_at: String(runRow.at ?? ""),
          duration_ms: finiteNumber(runRow.duration_ms) ?? 0,
          llm: {
            used: recommendations.some((r) => r.explanation.source === "llm"),
            model: null,
            calls: finiteNumber(runRow.llm_calls) ?? 0,
          },
        },
        profile: {
          seeds,
          languages: [],
          language_mode: "soft",
          genres: [],
        },
        recommendations,
        trace,
      };
    },
    async existingKeys(keys: string[]): Promise<Set<string>> {
      const grouped: Record<keyof typeof CATALOGUE_LABELS, string[]> = { work: [], author: [], subject: [], list: [] };
      const seen = new Set<string>();
      for (const key of keys) {
        if (!key || seen.has(key)) continue;
        seen.add(key);
        grouped[bridgeType(key) ?? "work"].push(key);
      }
      const found = new Set<string>();
      const tasks = (Object.keys(CATALOGUE_LABELS) as (keyof typeof CATALOGUE_LABELS)[])
        .filter((kind) => grouped[kind].length > 0)
        .map(async (kind) => {
          const label = CATALOGUE_LABELS[kind];
          const rows = await query(`UNWIND $keys AS k MATCH (n:${label} {key: k}) RETURN n.key AS key`, { keys: grouped[kind] });
          for (const row of rows) {
            if (typeof row.key === "string" && row.key) found.add(row.key);
          }
        });
      await Promise.all(tasks);
      return found;
    },
    async profileEvidence(): Promise<ProfileEvidenceItem[]> {
      const [hiddenRows, ...groups] = await Promise.all([
        query(READ_HIDDEN),
        ...EVIDENCE_QUERIES.map(([, cypher]) => query(cypher)),
      ]);
      const hidden = new Set(strings(hiddenRows[0]?.hidden));
      const items: ProfileEvidenceItem[] = [];
      groups.forEach((rows, index) => {
        const [type] = EVIDENCE_QUERIES[index];
        for (const row of rows) {
          const key = String(row.key);
          if (hidden.has(key)) continue;
          items.push({
            key,
            label: String(row.label ?? key),
            type,
            count: Number(row.count),
          });
        }
      });
      items.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label) || a.key.localeCompare(b.key));
      return items;
    },
    async hideFromProfile(key: string): Promise<void> {
      await write(HIDE_FROM_PROFILE, { key });
    },
    async memorySummary(): Promise<string> {
      const [likedRows, dislikedRows, subjectRows] = await Promise.all([
        query(READ_FEEDBACK_TITLES, { value: "like" }),
        currentDislikes(),
        query(READ_MEMORY_SUBJECTS),
      ]);
      const liked = topTitles(likedRows);
      const disliked = topTitles(dislikedRows);
      const subjects = topSubjects(subjectRows);
      const parts: string[] = [];
      if (liked.length) parts.push(`likes: ${liked.join(", ")}`);
      if (disliked.length) parts.push(`dislikes: ${disliked.join(", ")}`);
      if (subjects.length) parts.push(`subjects: ${subjects.join(", ")}`);
      return parts.join("; ");
    },
    async compareSession(sid: string): Promise<CompareSession | null> {
      const [session] = await query(READ_COMPARE_SESSION, { sid });
      if (!session) return null;
      const [seedRows, runRows, recRows] = await Promise.all([
        query(READ_COMPARE_SEEDS, { sid }),
        query(READ_COMPARE_RUNS, { sid }),
        query(READ_COMPARE_RECS, { sid }),
      ]);
      const seeds = [...seedRows]
        .sort((a, b) => Number(a.rank) - Number(b.rank))
        .map((row) => String(row.work_key));
      const runs: Partial<Record<Algo, CompareRunInfo>> = {};
      const sortedRuns = [...runRows].sort((a, b) => {
        const atA = String(a.at ?? "");
        const atB = String(b.at ?? "");
        if (atA !== atB) return atA < atB ? -1 : 1;
        const idA = String(a.id ?? "");
        const idB = String(b.id ?? "");
        return idA < idB ? -1 : idA > idB ? 1 : 0;
      });
      for (const row of sortedRuns) {
        const algo = row.algo === "pixie" || row.algo === "tog" ? row.algo : null;
        if (!algo) continue;
        const info: CompareRunInfo = { id: String(row.id) };
        const durationMs = finiteNumber(row.duration_ms);
        if (durationMs !== undefined) info.durationMs = durationMs;
        const llmCalls = finiteNumber(row.llm_calls);
        if (llmCalls !== undefined) info.llmCalls = llmCalls;
        if (typeof row.graph_version === "string" && row.graph_version) info.graphVersion = row.graph_version;
        runs[algo] = info;
      }
      const pixie: CompareRec[] = [];
      const tog: CompareRec[] = [];
      for (const row of recRows) {
        const algo = row.algo === "pixie" || row.algo === "tog" ? row.algo : null;
        if (!algo) continue;
        const chosenRun = runs[algo];
        if (chosenRun && String(row.run_id ?? "") !== chosenRun.id) continue;
        const rec: CompareRec = {
          workKey: String(row.work_key),
          title: String(row.title ?? row.work_key),
          rank: Number(row.rank),
          claims: parseJsonArray<Claim>(row.claims),
          paths: parseJsonArray<Path>(row.paths),
        };
        if (algo === "pixie") pixie.push(rec);
        else tog.push(rec);
      }
      pixie.sort(compareRecOrder);
      tog.sort(compareRecOrder);
      return {
        id: String(session.id),
        at: String(session.at ?? ""),
        mode: session.mode === "taste" ? "taste" : "seeds",
        query: String(session.query ?? ""),
        seeds,
        pixie,
        tog,
        runs,
      };
    },
  };
}

export type UserStore = ReturnType<typeof createUserStore>;
