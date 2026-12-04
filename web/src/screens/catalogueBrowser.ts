import type { BookView } from "../core/labels";
import { catalogueCountLine, type CatalogueFilters, type FilteredSearch } from "../core/suggestions";
import { GENRES, LANGS, langLabel } from "../data/genres";
import { coverHTML } from "../lib/cover";
import { esc } from "../lib/explain";
import type { GenreId } from "../types";

export type CatalogueBook = BookView;

export interface CatalogueSectionOptions {
  books: readonly CatalogueBook[];
  total: number;
  filters: CatalogueFilters;
  picked: readonly string[];
}

export function catalogueFiltersHTML(filters: CatalogueFilters): string {
  const langButtons = LANGS.map((l) => {
    const on = filters.languages.includes(l.code);
    return `<button type="button" class="sb-chip" aria-pressed="${on}" data-cat-lang="${esc(l.code)}">${esc(l.name)}</button>`;
  }).join("");
  const genreButtons = (Object.keys(GENRES) as GenreId[]).map((id) => {
    const on = filters.genres.includes(id);
    const label = GENRES[id].label;
    return `<button type="button" class="sb-chip" aria-pressed="${on}" data-cat-genre="${esc(id)}" style="--cover-bg:var(--g-${esc(id)})"><span class="sb-badge__swatch"></span>${esc(label)}</button>`;
  }).join("");
  return `<div class="sb-cat-filters">
    <div class="sb-cat-filters__group" role="group" aria-label="Language"><span class="sb-cat-filters__label sc t-faint">Language</span><div class="g-wrap">${langButtons}</div></div>
    <div class="sb-cat-filters__group" role="group" aria-label="Genre"><span class="sb-cat-filters__label sc t-faint">Genre</span><div class="g-wrap">${genreButtons}</div></div>
  </div>`;
}

function catalogueRowHTML(book: CatalogueBook, chosen: ReadonlySet<string>): string {
  const on = chosen.has(book.id);
  const meta = [book.authors.join(", "), book.year ? String(book.year) : ""].filter(Boolean).map(esc).join(" · ");
  const langs = book.languages.length
    ? `<span class="sb-cat-langs">${book.languages.map((code) => `<span class="sb-badge sb-badge--lang">${esc(langLabel(code))}</span>`).join("")}</span>`
    : "";
  return `<li>${coverHTML(book, "sm")}<span class="sb-cat-book"><span class="serif" style="font-weight:500">${esc(book.title)}</span><span class="sb-cat-meta"><span class="t-micro t-muted">${meta}</span>${langs}</span></span>
    <button type="button" class="sb-btn sb-btn--sm ${on ? "" : "sb-btn--quiet"}" aria-pressed="${on}" data-pick="${esc(book.id)}"><span class="sb-icon sb-icon--16 sb-icon--add-book"></span>${on ? "Added" : "Add"}</button></li>`;
}

export function catalogueSectionHTML({ books, total, filters, picked }: CatalogueSectionOptions): string {
  const countLine = `<p class="t-small t-muted" role="status">${esc(catalogueCountLine(total, filters))}</p>`;
  if (!books.length) {
    return `<div class="g-col">${countLine}<div class="sb-empty"><p class="t-body">No book matches these filters.</p><button type="button" class="sb-btn sb-btn--sm" data-cat-clear>Clear filters</button></div></div>`;
  }
  const chosen = new Set(picked);
  const rows = books.map((book) => catalogueRowHTML(book, chosen)).join("");
  const more = books.length < total
    ? `<div class="sb-cat-more"><button type="button" class="sb-btn sb-btn--quiet" data-cat-more>Show more</button></div>`
    : "";
  return `<div class="g-col">${countLine}<ul class="sb-pool sb-pool--boxed" aria-label="Catalogue">${rows}</ul>${more}</div>`;
}

export function searchAllNoteHTML(result: FilteredSearch, filters: CatalogueFilters): string {
  const hasFilters = filters.languages.length > 0 || filters.genres.length > 0;
  if (result.books.length > 0 || !result.unfilteredFound || !hasFilters) return "";
  return `<div class="sb-empty" role="status"><p class="t-body">No matches with these filters, though there are results in other languages or genres.</p><button type="button" class="sb-btn sb-btn--sm" data-search-all>Search all languages and genres</button></div>`;
}
