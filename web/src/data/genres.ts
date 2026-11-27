import type { GenreId } from "../types";

// Genre labels and CSS variable names. Colours live in tokens.css (--g-*).
export const GENRES: Record<GenreId, { label: string; cssVar: string }> = {
  literary:   { label: "Literary fiction", cssVar: "literary" },
  crime:      { label: "Crime & thriller",    cssVar: "crime" },
  scifi:      { label: "Science fiction",         cssVar: "scifi" },
  fantasy:    { label: "Fantasy",              cssVar: "fantasy" },
  romance:    { label: "Romance",              cssVar: "romance" },
  horror:     { label: "Horror",               cssVar: "horror" },
  historical: { label: "Historical",      cssVar: "historical" },
  nonfiction: { label: "Non-fiction",           cssVar: "nonfiction" },
  memoir:     { label: "Biography & memoir",   cssVar: "memoir" },
  poetry:     { label: "Poetry",               cssVar: "poetry" },
  kids:       { label: "Young readers",              cssVar: "kids" },
  other:      { label: "Other",                cssVar: "other" },
};

export const LANG_LABEL = { ita: "IT", eng: "EN" } as const;

export const langLabel = (code: string): string => (LANG_LABEL as Record<string, string>)[code] ?? code.toUpperCase();
