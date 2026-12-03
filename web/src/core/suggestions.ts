export const SUGGESTED_BOOKS = 10;

const MIN_ONBOARDING_BOOKS = 3;

export type SuggestionsQuery = (
  cypher: string,
  params?: Record<string, unknown>,
) => Promise<Record<string, unknown>[]>;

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
