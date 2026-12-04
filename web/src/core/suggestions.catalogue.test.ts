import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fixtureSnapshot } from "../test/fixtureGraph";
import type { Snapshot } from "./snapshot";
import { importSnapshot } from "./relateImport";
import { browseCatalogue, canContinue, catalogueCountLine, toggleFilter, type CatalogueFilters } from "./suggestions";
import { catalogueFiltersHTML, catalogueSectionHTML, type CatalogueBook } from "../screens/catalogueBrowser";
import { GENRES, LANGS } from "../data/genres";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));
initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });

type Query = (cypher: string, params?: Record<string, unknown>) => Promise<Record<string, unknown>[]>;

const LANG_OF: Record<number, string[]> = {
  1: ["eng"], 2: ["ger"], 3: ["eng", "ger"], 4: ["fre"], 5: ["ita"], 6: ["ger"],
  7: ["spa"], 8: ["eng"], 9: ["ita", "ger"], 10: ["ger"], 11: ["fre"], 12: [],
};
const GENRE_OF: Record<number, string> = {
  1: "crime", 2: "crime", 3: "crime", 4: "scifi", 5: "scifi", 6: "crime",
  7: "scifi", 8: "crime", 9: "crime", 10: "crime", 11: "fantasy", 12: "other",
};

function catalogue(): Snapshot {
  const snap = fixtureSnapshot();
  snap.works = snap.works.map((w, k) => ({ ...w, languages: LANG_OF[k + 1], genre: GENRE_OF[k + 1] }));
  return snap;
}

function memoryQuery(): Query {
  const db = new RelateDb();
  const run = (cypher: string, params?: Record<string, unknown>) => {
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as {
      rows?: Record<string, unknown>[];
      error?: string;
    };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
  importSnapshot((cypher, params) => run(cypher, params), catalogue());
  return async (cypher, params) => run(cypher, params);
}

function ranking(): string[] {
  const snap = catalogue();
  const count = new Map<string, number>();
  for (const w of snap.works) count.set(w.key, 0);
  for (const kind of ["WRITTEN_BY", "HAS_SUBJECT", "IN_LIST"] as const) {
    for (const [work] of snap.edges[kind]) count.set(work, (count.get(work) ?? 0) + 1);
  }
  return [...count.entries()]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([k]) => k);
}

function expected(filters: CatalogueFilters): string[] {
  const byKey = new Map(catalogue().works.map((w) => [w.key, w]));
  return ranking().filter((key) => {
    const w = byKey.get(key)!;
    const langOk = !filters.languages.length || w.languages.some((l: string) => filters.languages.includes(l));
    const genreOk = !filters.genres.length || filters.genres.includes(w.genre as string);
    return langOk && genreOk;
  });
}

const none: CatalogueFilters = { languages: [], genres: [] };

function book(key: string): CatalogueBook {
  const w = catalogue().works.find((x) => x.key === key)!;
  return { id: w.key, title: w.title, authors: w.authors, year: w.first_year, genre: w.genre as CatalogueBook["genre"], languages: w.languages, blurb: w.blurb };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("T69 sfogliare il catalogo", () => {
  it("T69-A1 senza filtri la query restituisce tutto il catalogo dal piu collegato", async () => {
    const page = await browseCatalogue(memoryQuery(), none, 0, 50);
    expect(page.keys).toEqual(ranking());
    expect(page.total).toBe(12);
  });

  it("T69-A1 i filtri iniziali sono tutti spenti: 5 lingue e tutti i generi dell'app", () => {
    const html = catalogueFiltersHTML(none);
    for (const l of LANGS) {
      expect(html).toContain(l.name);
      expect(html).toContain(`data-cat-lang="${l.code}"`);
    }
    for (const [id, g] of Object.entries(GENRES)) {
      expect(html).toContain(g.label.replace("&", "&amp;"));
      expect(html).toContain(`data-cat-genre="${id}"`);
    }
    expect(html).not.toContain('aria-pressed="true"');
    expect(html).toContain('aria-pressed="false"');
  });

  it("T69-A1 la riga mostra copertina, titolo, autore, anno e sigla lingua", () => {
    const keys = ranking().slice(0, 2);
    const html = catalogueSectionHTML({ books: keys.map(book), total: 12, filters: none, picked: [] });
    expect(html).toContain("sb-cover");
    for (const k of keys) {
      const b = book(k);
      expect(html).toContain(b.title);
      expect(html).toContain(b.authors[0]);
      expect(html).toContain(String(b.year));
      expect(html).toContain(`data-pick="${k}"`);
    }
    expect(html).toContain("DE");
    expect(html).toContain("IT");
    expect(html.indexOf(book(keys[0]).title)).toBeLessThan(html.indexOf(book(keys[1]).title));
  });

  it("T69-A1 la sigla lingua mostra tutte le lingue del libro", () => {
    const html = catalogueSectionHTML({ books: [book("OL9W")], total: 1, filters: none, picked: [] });
    expect(html).toContain("IT");
    expect(html).toContain("DE");
  });

  it("T69-A2 lingua e genere: un libro passa se ha almeno una lingua e uno dei generi", async () => {
    const filters: CatalogueFilters = { languages: ["ger"], genres: ["crime"] };
    const page = await browseCatalogue(memoryQuery(), filters, 0, 50);
    expect(page.keys).toEqual(expected(filters));
    expect(page.keys.length).toBeGreaterThan(0);
    expect(page.total).toBe(page.keys.length);
  });

  it("T69-A2 piu lingue e piu generi sono in OR dentro ogni dimensione", async () => {
    const filters: CatalogueFilters = { languages: ["fre", "ita"], genres: ["scifi", "fantasy"] };
    const page = await browseCatalogue(memoryQuery(), filters, 0, 50);
    expect(page.keys).toEqual(expected(filters));
    expect(new Set(page.keys)).toEqual(new Set(["OL4W", "OL5W", "OL11W"]));
  });

  it("T69-A2 una sola dimensione attiva: l'altra non filtra", async () => {
    const q = memoryQuery();
    const onlyLang = await browseCatalogue(q, { languages: ["spa"], genres: [] }, 0, 50);
    expect(onlyLang.keys).toEqual(["OL7W"]);
    const onlyGenre = await browseCatalogue(q, { languages: [], genres: ["fantasy"] }, 0, 50);
    expect(onlyGenre.keys).toEqual(["OL11W"]);
  });

  it("T69-A2 il totale conta tutti i libri che passano, non la pagina", async () => {
    const filters: CatalogueFilters = { languages: ["ger"], genres: ["crime"] };
    const page = await browseCatalogue(memoryQuery(), filters, 0, 2);
    expect(page.keys).toHaveLength(2);
    expect(page.total).toBe(expected(filters).length);
  });

  it("T69-A2 la riga del conteggio nomina lingua e genere", () => {
    expect(catalogueCountLine(214, { languages: ["ger"], genres: ["crime"] })).toBe("214 books · German · Crime & thriller");
  });

  it("T69-A2 la riga del conteggio con piu filtri e senza filtri", () => {
    const line = catalogueCountLine(7, { languages: ["eng", "ger"], genres: ["crime", "scifi"] });
    expect(line.startsWith("7 books")).toBe(true);
    for (const name of ["English", "German", "Crime & thriller", "Science fiction"]) expect(line).toContain(name);
    expect(line.indexOf("German")).toBeLessThan(line.indexOf("Crime & thriller"));
    expect(catalogueCountLine(12, none)).toBe("12 books");
  });

  it("T69-A2 la sezione mostra la riga del conteggio", () => {
    const filters: CatalogueFilters = { languages: ["ger"], genres: ["crime"] };
    const html = catalogueSectionHTML({ books: ["OL2W"].map(book), total: 5, filters, picked: [] });
    expect(html).toContain("5 books · German · Crime &amp; thriller");
  });

  it("T69-A2 toggleFilter attiva e disattiva senza toccare l'altra dimensione", () => {
    const on = toggleFilter(none, "languages", "ger");
    expect(on).toEqual({ languages: ["ger"], genres: [] });
    const both = toggleFilter(on, "genres", "crime");
    expect(both).toEqual({ languages: ["ger"], genres: ["crime"] });
    expect(toggleFilter(both, "languages", "ger")).toEqual({ languages: [], genres: ["crime"] });
    expect(on).toEqual({ languages: ["ger"], genres: [] });
  });

  it("T69-A2 i filtri attivi risultano premuti", () => {
    const html = catalogueFiltersHTML({ languages: ["ger"], genres: ["crime"] });
    expect(html).toMatch(/aria-pressed="true"[^>]*data-cat-lang="ger"|data-cat-lang="ger"[^>]*aria-pressed="true"/);
    expect(html).toMatch(/aria-pressed="true"[^>]*data-cat-genre="crime"|data-cat-genre="crime"[^>]*aria-pressed="true"/);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(2);
  });

  it("T69-A3 le pagine successive continuano nello stesso ordine senza buchi ne doppioni", async () => {
    const q = memoryQuery();
    const filters: CatalogueFilters = { languages: ["ger"], genres: [] };
    const first = await browseCatalogue(q, filters, 0, 2);
    const second = await browseCatalogue(q, filters, 2, 2);
    const rest = await browseCatalogue(q, filters, 4, 2);
    const all = [...first.keys, ...second.keys, ...rest.keys];
    expect(all).toEqual(expected(filters));
    expect(second.total).toBe(first.total);
    expect(rest.total).toBe(first.total);
  });

  it("T69-A3 oltre la fine la pagina e vuota", async () => {
    const page = await browseCatalogue(memoryQuery(), none, 12, 5);
    expect(page.keys).toEqual([]);
    expect(page.total).toBe(12);
  });

  it("T69-A3 Show more compare se ci sono altri libri e sparisce quando finiscono", () => {
    const keys = ranking();
    const more = catalogueSectionHTML({ books: keys.slice(0, 5).map(book), total: 12, filters: none, picked: [] });
    expect(more).toContain("Show more");
    expect(more).toContain("data-cat-more");
    const done = catalogueSectionHTML({ books: keys.map(book), total: 12, filters: none, picked: [] });
    expect(done).not.toContain("Show more");
    expect(done).not.toContain("data-cat-more");
  });

  it("T69-A3 la lista mostra tutti i libri passati nello stesso ordine", () => {
    const keys = ranking().slice(0, 6);
    const html = catalogueSectionHTML({ books: keys.map(book), total: 12, filters: none, picked: [] });
    const positions = keys.map((k) => html.indexOf(`data-pick="${k}"`));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("T69-A4 filtri senza risultati: nessun libro e totale zero", async () => {
    const filters: CatalogueFilters = { languages: ["spa"], genres: ["fantasy"] };
    const page = await browseCatalogue(memoryQuery(), filters, 0, 20);
    expect(page).toEqual({ keys: [], total: 0 });
  });

  it("T69-A4 il messaggio dice che non c'e nessun libro e offre di togliere i filtri", () => {
    const filters: CatalogueFilters = { languages: ["spa"], genres: ["fantasy"] };
    const html = catalogueSectionHTML({ books: [], total: 0, filters, picked: [] });
    expect(html).toContain("No book matches these filters");
    expect(html).toContain("data-cat-clear");
    expect(html).not.toContain("Show more");
    expect(html).not.toContain("data-pick=");
  });

  it("T69-A4 con risultati il messaggio e il comando non compaiono", () => {
    const html = catalogueSectionHTML({ books: [book("OL1W")], total: 1, filters: none, picked: [] });
    expect(html).not.toContain("No book matches");
    expect(html).not.toContain("data-cat-clear");
  });

  it("T69-A5 un libro scelto resta nella lista segnato Added", () => {
    const keys = ranking().slice(0, 4);
    const html = catalogueSectionHTML({ books: keys.map(book), total: 12, filters: none, picked: [keys[1]] });
    for (const k of keys) expect(html).toContain(`data-pick="${k}"`);
    const row = html.slice(html.indexOf(`data-pick="${keys[1]}"`));
    expect(row.slice(0, row.indexOf("</li>"))).toContain("Added");
    expect(html.match(/Added/g)).toHaveLength(1);
  });

  it("T69-A5 i libri non scelti hanno Add", () => {
    const html = catalogueSectionHTML({ books: [book("OL1W")], total: 1, filters: none, picked: [] });
    expect(html).toContain("Add");
    expect(html).not.toContain("Added");
  });

  it("T69-A5 con tre libri scelti Next si abilita", () => {
    expect(canContinue(["OL1W", "OL2W"])).toBe(false);
    expect(canContinue(["OL1W", "OL2W", "OL3W"])).toBe(true);
  });

  it("T69-A5 senza rete la query a pagine funziona e non chiama fetch", async () => {
    const fetchMock = vi.fn(() => {
      throw new Error("network down");
    });
    vi.stubGlobal("fetch", fetchMock);
    const filters: CatalogueFilters = { languages: ["eng"], genres: ["crime"] };
    const page = await browseCatalogue(memoryQuery(), filters, 0, 20);
    expect(page.keys).toEqual(expected(filters));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
