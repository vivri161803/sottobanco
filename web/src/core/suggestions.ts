import { GENRES, langName } from "../data/genres";
import type { BookView } from "./labels";

export const SUGGESTED_BOOKS = 10;

const MIN_ONBOARDING_BOOKS = 3;

export type SuggestionsQuery = (
  cypher: string,
  params?: Record<string, unknown>,
) => Promise<Record<string, unknown>[]>;

export interface CatalogueFilters {
  languages: string[];
  genres: string[];
}

export interface CataloguePage {
  keys: string[];
  total: number;
}

export type BookSearch = (text: string, k: number) => Promise<BookView[]>;

export interface FilteredSearch {
  books: BookView[];
  unfilteredFound: boolean;
}

export interface ChosenPreferences {
  languages: string[];
  genres: string[];
}

export interface OnboardingPreferences {
  languages: string[];
  genres: string[];
  languagesChosen: boolean;
  genresChosen: boolean;
}

const TOP_CONNECTED_WORKS =
  "MATCH (w:Work) OPTIONAL MATCH (w)-[r:WRITTEN_BY|HAS_SUBJECT|IN_LIST]->() RETURN w.key AS key, count(r) AS degree ORDER BY degree DESC, key ASC LIMIT $limit";

export async function topConnectedWorks(
  query: SuggestionsQuery,
  limit = SUGGESTED_BOOKS,
): Promise<string[]> {
  const max = Math.max(0, Math.floor(limit));
  if (max === 0) return [];
  const rows = await query(TOP_CONNECTED_WORKS, { limit: max });
  return rows.map((row) => String(row.key));
}

export function visibleSuggestions(
  suggested: readonly string[],
  picked: readonly string[],
): string[] {
  const chosen = new Set(picked);
  return suggested.filter((key) => !chosen.has(key));
}

export function canContinue(picked: readonly string[]): boolean {
  return picked.length >= MIN_ONBOARDING_BOOKS;
}

export function toggleFilter(
  filters: CatalogueFilters,
  kind: "languages" | "genres",
  value: string,
): CatalogueFilters {
  const current = filters[kind];
  const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
  return kind === "languages"
    ? { languages: next, genres: [...filters.genres] }
    : { languages: [...filters.languages], genres: next };
}

export function catalogueCountLine(total: number, filters: CatalogueFilters): string {
  const parts = [total === 1 ? "1 book" : `${total} books`];
  if (filters.languages.length) {
    parts.push(filters.languages.map(langName).join(", "));
  }
  if (filters.genres.length) {
    const genres = GENRES as Record<string, { label: string }>;
    parts.push(filters.genres.map((id) => genres[id]?.label ?? id).join(", "));
  }
  return parts.join(" · ");
}

function catalogueWhere(filters: CatalogueFilters): { clause: string; params: Record<string, unknown> } {
  const predicates: string[] = [];
  const params: Record<string, unknown> = {};
  if (filters.languages.length) {
    predicates.push("ANY(l IN w.languages WHERE l IN $languages)");
    params.languages = [...filters.languages];
  }
  if (filters.genres.length) {
    predicates.push("w.genre IN $genres");
    params.genres = [...filters.genres];
  }
  return {
    clause: predicates.length ? ` WHERE ${predicates.join(" AND ")}` : "",
    params,
  };
}

export async function browseCatalogue(
  query: SuggestionsQuery,
  filters: CatalogueFilters,
  offset: number,
  limit: number,
): Promise<CataloguePage> {
  const start = Math.max(0, Math.floor(offset));
  const max = Math.max(0, Math.floor(limit));
  const { clause, params } = catalogueWhere(filters);
  const countRows = await query(`MATCH (w:Work)${clause} RETURN count(w) AS total`, params);
  const total = countRows.length ? Number(countRows[0].total ?? 0) : 0;
  if (total === 0 || max === 0 || start >= total) {
    return { keys: [], total };
  }
  const pageRows = await query(
    `MATCH (w:Work)${clause} OPTIONAL MATCH (w)-[r:WRITTEN_BY|HAS_SUBJECT|IN_LIST]->() RETURN w.key AS key, count(r) AS degree ORDER BY degree DESC, key ASC SKIP $offset LIMIT $limit`,
    { ...params, offset: start, limit: max },
  );
  return { keys: pageRows.map((row) => String(row.key)), total };
}

function hasActiveFilters(filters: CatalogueFilters): boolean {
  return filters.languages.length > 0 || filters.genres.length > 0;
}

function matchesFilters(book: BookView, filters: CatalogueFilters): boolean {
  const langOk = !filters.languages.length || book.languages.some((l) => filters.languages.includes(l));
  const genreOk = !filters.genres.length || filters.genres.includes(book.genre);
  return langOk && genreOk;
}

export async function searchCatalogue(
  search: BookSearch,
  text: string,
  filters: CatalogueFilters,
  k = 8,
): Promise<FilteredSearch> {
  const max = Math.max(0, Math.floor(k));
  if (!text.trim() || max === 0) {
    return { books: [], unfilteredFound: false };
  }
  const active = hasActiveFilters(filters);
  const fetchLimit = active ? Math.max(max * 10, 80) : max;
  const hits = await search(text, fetchLimit);
  const unfilteredFound = hits.length > 0;
  const books = active ? hits.filter((b) => matchesFilters(b, filters)).slice(0, max) : hits.slice(0, max);
  return { books, unfilteredFound };
}

export function prefilledPreferences(
  filters: CatalogueFilters,
  chosen: ChosenPreferences,
): ChosenPreferences {
  return {
    languages: chosen.languages.length ? [...chosen.languages] : [...filters.languages],
    genres: chosen.genres.length ? [...chosen.genres] : [...filters.genres],
  };
}

export function navigatePreferences(
  from: number,
  to: number,
  filters: CatalogueFilters,
  current: OnboardingPreferences,
  initial: { languages: string[]; genres: string[] },
): OnboardingPreferences {
  const languagesChosen = current.languagesChosen || (to > from && from === 2);
  const genresChosen = current.genresChosen || (to > from && from === 3);
  let languages = [...current.languages];
  let genres = [...current.genres];
  if (to === 2 && !languagesChosen) {
    const prefilled = prefilledPreferences(filters, { languages: [], genres }).languages;
    languages = prefilled.length ? prefilled : [...initial.languages];
  }
  if (to === 3 && !genresChosen) {
    const prefilled = prefilledPreferences(filters, { languages, genres: [] }).genres;
    genres = prefilled.length ? prefilled : [...initial.genres];
  }
  return { languages, genres, languagesChosen, genresChosen };
}
