import type { GenreId } from "../types";
import { relateClient } from "./relateClient";
import { bridgeType } from "./snapshot";

export interface BookView {
  id: string;
  title: string;
  authors: string[];
  year: number;
  genre: GenreId;
  languages: string[];
  blurb: string;
}

const books = new Map<string, BookView>();
const bridges = new Map<string, string>();

const BOOKS_QUERY =
  "UNWIND $keys AS k MATCH (w:Work {key: k}) RETURN w.key AS key, w.title AS title, w.authors AS authors, w.first_year AS first_year, w.genre AS genre, w.languages AS languages, w.blurb AS blurb";
const BRIDGE_LABELS = {
  author: "Author",
  subject: "Subject",
  list: "List",
} as const;

export async function getBooks(keys: string[]): Promise<BookView[]> {
  const missing = [...new Set(keys.filter((k) => !books.has(k)))];
  if (missing.length) {
    const rows = await relateClient().request("query", { cypher: BOOKS_QUERY, params: { keys: missing } });
    for (const row of rows) {
      const view: BookView = {
        id: String(row.key),
        title: String(row.title ?? row.key),
        authors: Array.isArray(row.authors) ? row.authors.map(String) : [],
        year: Number(row.first_year ?? 0),
        genre: (row.genre ?? "other") as GenreId,
        languages: Array.isArray(row.languages) ? row.languages.map(String) : [],
        blurb: String(row.blurb ?? ""),
      };
      books.set(view.id, view);
    }
  }
  return keys.map(bookView);
}

export function bookView(key: string): BookView {
  return books.get(key) ?? { id: key, title: key, authors: [], year: 0, genre: "other", languages: [], blurb: "" };
}

export function cacheBridgeLabels(entries: Iterable<{ id: string; label: string }>): void {
  for (const entry of entries) {
    bridges.set(entry.id, entry.label);
  }
}

export function bridgeLabel(key: string): string {
  return bridges.get(key) ?? key;
}

export async function getBridgeLabels(keys: string[]): Promise<void> {
  const byType: Record<keyof typeof BRIDGE_LABELS, string[]> = { author: [], subject: [], list: [] };
  const seen = new Set<string>();
  for (const key of keys) {
    if (seen.has(key) || bridges.has(key)) continue;
    const kind = bridgeType(key);
    if (!kind) continue;
    seen.add(key);
    byType[kind].push(key);
  }
  const tasks = (Object.keys(BRIDGE_LABELS) as (keyof typeof BRIDGE_LABELS)[])
    .filter((kind) => byType[kind].length > 0)
    .map(async (kind) => {
      const label = BRIDGE_LABELS[kind];
      const rows = await relateClient().request("query", {
        cypher: `UNWIND $keys AS k MATCH (n:${label} {key: k}) RETURN n.key AS key, n.label AS label`,
        params: { keys: byType[kind] },
      });
      for (const row of rows) {
        const key = String(row.key ?? "");
        const text = String(row.label ?? key);
        if (key) bridges.set(key, text);
      }
    });
  await Promise.all(tasks);
}

export async function searchBooks(text: string, k = 8): Promise<BookView[]> {
  const hits = await relateClient().request("searchText", { text, k });
  return getBooks(hits.map((h) => h.key));
}
