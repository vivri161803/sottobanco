import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fixtureSnapshot } from "../test/fixtureGraph";
import type { Snapshot } from "./snapshot";
import { importSnapshot, searchText } from "./relateImport";
import type { BookView } from "./labels";
import {
  prefilledPreferences,
  searchCatalogue,
  type CatalogueFilters,
} from "./suggestions";
import { searchAllNoteHTML } from "../screens/catalogueBrowser";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));
initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });

const LANG_OF: Record<number, string[]> = {
  1: ["ger"], 2: ["ger"], 3: ["ger"], 4: ["eng"], 5: ["eng"], 6: ["eng"],
  7: ["eng"], 8: ["eng"], 9: ["eng"], 10: ["eng"], 11: ["eng"], 12: ["eng"],
};

function catalogue(): Snapshot {
  const snap = fixtureSnapshot();
  snap.works = snap.works.map((w, k) => ({ ...w, languages: LANG_OF[k + 1], genre: k < 3 ? "crime" : "scifi" }));
  return snap;
}

type Search = (text: string, k: number) => Promise<BookView[]>;

function memorySearch(): Search {
  const db = new RelateDb();
  const run = (cypher: string, params?: Record<string, unknown>) => {
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as {
      rows?: Record<string, unknown>[];
      error?: string;
    };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
  const snap = catalogue();
  importSnapshot((cypher, params) => run(cypher, params), snap);
  const byKey = new Map(
    snap.works.map((w) => [
      w.key,
      { id: w.key, title: w.title, authors: w.authors, year: w.first_year, genre: w.genre, languages: w.languages, blurb: w.blurb } as BookView,
    ]),
  );
  return async (text, k) => searchText((c, p) => run(c, p), text, k).map((h) => byKey.get(h.key)!);
}

const none: CatalogueFilters = { languages: [], genres: [] };
const english: CatalogueFilters = { languages: ["eng"], genres: [] };

describe("T70 ricerca con i filtri e preferenze precompilate", () => {
  it("T70-A1 la ricerca per autore trova i suoi libri", async () => {
    expect((await memorySearch()("Ada Writer", 12)).map((b) => b.id).sort()).toEqual(["OL1W", "OL2W", "OL3W"]);
  });

  it("T70-A1 il catalogo di prova e' tarato: i primi 8 risultati non filtrati contengono libri tedeschi", async () => {
    const top = await memorySearch()("Book", 8);
    expect(top).toHaveLength(8);
    expect(top.some((b) => b.languages.includes("ger"))).toBe(true);
    expect((await memorySearch()("Book", 12)).filter((b) => b.languages.includes("eng"))).toHaveLength(9);
  });

  it("T70-A1 con un filtro lingua la ricerca per titolo restituisce solo libri che lo rispettano, fino a 8", async () => {
    const result = await searchCatalogue(memorySearch(), "Book", english);
    expect(result.books).toHaveLength(8);
    for (const b of result.books) expect(b.languages).toContain("eng");
    expect(new Set(result.books.map((b) => b.id)).size).toBe(8);
  });

  it("T70-A1 la ricerca per autore rispetta lingua e genere insieme", async () => {
    const filters: CatalogueFilters = { languages: ["ger"], genres: ["crime"] };
    const result = await searchCatalogue(memorySearch(), "Ada Writer", filters);
    expect(new Set(result.books.map((b) => b.id))).toEqual(new Set(["OL1W", "OL2W", "OL3W"]));
    const scifi = await searchCatalogue(memorySearch(), "Ada Writer", { languages: [], genres: ["scifi"] });
    expect(scifi.books).toEqual([]);
  });

  it("T70-A1 senza filtri la ricerca restituisce fino a 8 risultati", async () => {
    const result = await searchCatalogue(memorySearch(), "Book", none);
    expect(result.books).toHaveLength(8);
  });

  it("T70-A1 il numero massimo di risultati si puo' ridurre", async () => {
    const result = await searchCatalogue(memorySearch(), "Book", english, 3);
    expect(result.books).toHaveLength(3);
    for (const b of result.books) expect(b.languages).toContain("eng");
  });

  it("T70-A2 con i filtri senza risultati ma senza filtri si', lo segnala", async () => {
    const filters: CatalogueFilters = { languages: ["eng"], genres: [] };
    const result = await searchCatalogue(memorySearch(), "Ada Writer", filters);
    expect(result.books).toEqual([]);
    expect(result.unfilteredFound).toBe(true);
  });

  it("T70-A2 se nemmeno senza filtri c'e' qualcosa, non lo segnala", async () => {
    const result = await searchCatalogue(memorySearch(), "Zzzxqv", english);
    expect(result.books).toEqual([]);
    expect(result.unfilteredFound).toBe(false);
  });

  it("T70-A2 il messaggio offre Search all languages and genres", () => {
    const html = searchAllNoteHTML({ books: [], unfilteredFound: true }, english);
    expect(html).toContain("Search all languages and genres");
    expect(html).toContain("data-search-all");
    expect(html).toContain("filters");
  });

  it("T70-A2 il messaggio non compare con risultati, senza filtri o senza nulla anche senza filtri", async () => {
    const result = await searchCatalogue(memorySearch(), "Book", english);
    expect(searchAllNoteHTML(result, english)).not.toContain("Search all languages and genres");
    expect(searchAllNoteHTML({ books: [], unfilteredFound: true }, none)).not.toContain("Search all languages and genres");
    expect(searchAllNoteHTML({ books: [], unfilteredFound: false }, english)).not.toContain("Search all languages and genres");
    expect(searchAllNoteHTML({ books: [], unfilteredFound: false }, english)).not.toContain("data-search-all");
  });

  it("T70-A2 la ricerca senza filtri mostra i risultati che i filtri nascondevano", async () => {
    const search = memorySearch();
    const filtered = await searchCatalogue(search, "Ada Writer", english);
    expect(filtered.books).toEqual([]);
    const all = await searchCatalogue(search, "Ada Writer", none);
    expect(new Set(all.books.map((b) => b.id))).toEqual(new Set(["OL1W", "OL2W", "OL3W"]));
  });

  it("T70-A3 le lingue dei filtri arrivano selezionate al passo 2 quando non ne sono state scelte", () => {
    const out = prefilledPreferences({ languages: ["ger", "fre"], genres: [] }, { languages: [], genres: [] });
    expect(out.languages).toEqual(["ger", "fre"]);
  });

  it("T70-A3 i generi dei filtri arrivano selezionati al passo 3 quando non ne sono stati scelti", () => {
    const out = prefilledPreferences({ languages: [], genres: ["crime", "scifi"] }, { languages: [], genres: [] });
    expect(out.genres).toEqual(["crime", "scifi"]);
  });

  it("T70-A3 senza filtri attivi non precompila nulla", () => {
    expect(prefilledPreferences(none, { languages: [], genres: [] })).toEqual({ languages: [], genres: [] });
  });

  it("T70-A3 il risultato e' una copia che l'utente puo' modificare senza toccare i filtri", () => {
    const filters: CatalogueFilters = { languages: ["ger"], genres: ["crime"] };
    const out = prefilledPreferences(filters, { languages: [], genres: [] });
    out.languages.push("fre");
    out.genres.push("scifi");
    expect(filters).toEqual({ languages: ["ger"], genres: ["crime"] });
  });

  it("T70-A4 le lingue gia' scelte restano anche se i filtri cambiano", () => {
    const out = prefilledPreferences({ languages: ["ger"], genres: [] }, { languages: ["fre", "ita"], genres: [] });
    expect(out.languages).toEqual(["fre", "ita"]);
  });

  it("T70-A4 i generi gia' scelti restano anche se i filtri cambiano", () => {
    const out = prefilledPreferences({ languages: [], genres: ["crime"] }, { languages: [], genres: ["poetry"] });
    expect(out.genres).toEqual(["poetry"]);
  });

  it("T70-A4 una dimensione scelta non blocca la precompilazione dell'altra", () => {
    const out = prefilledPreferences(
      { languages: ["ger"], genres: ["crime"] },
      { languages: ["fre"], genres: [] },
    );
    expect(out).toEqual({ languages: ["fre"], genres: ["crime"] });
  });

  it("T70-A4 le scelte fatte non vengono modificate", () => {
    const chosen = { languages: ["fre"], genres: ["poetry"] };
    prefilledPreferences({ languages: ["ger"], genres: ["crime"] }, chosen);
    expect(chosen).toEqual({ languages: ["fre"], genres: ["poetry"] });
  });
});
