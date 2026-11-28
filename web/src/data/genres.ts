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

export interface LangInfo {
  code: string;
  name: string;
}

export interface LanguageOption {
  code: string;
  label: string;
  on: boolean;
}

export const LANGS: LangInfo[] = [
  { code: "eng", name: "English" },
  { code: "ita", name: "Italian" },
  { code: "fre", name: "French" },
  { code: "ger", name: "German" },
  { code: "spa", name: "Spanish" },
];

export const LANG_LABEL = { eng: "EN", ita: "IT", fre: "FR", ger: "DE", spa: "ES" } as const;

const LANG_NAME: Record<string, string> = Object.fromEntries(LANGS.map((l) => [l.code, l.name]));

export const langName = (code: string): string => LANG_NAME[code] ?? code.toUpperCase();

export const langLabel = (code: string): string => (LANG_LABEL as Record<string, string>)[code] ?? code.toUpperCase();

export function languageOptions(selected: readonly string[]): LanguageOption[] {
  const chosen = new Set(selected);
  const known = new Set(LANGS.map((l) => l.code));
  const base: LanguageOption[] = LANGS.map((l) => ({ code: l.code, label: l.name, on: chosen.has(l.code) }));
  const extra: LanguageOption[] = [];
  const seen = new Set<string>();
  for (const code of selected) {
    if (known.has(code) || seen.has(code)) continue;
    seen.add(code);
    extra.push({ code, label: langName(code), on: true });
  }
  return [...base, ...extra];
}
