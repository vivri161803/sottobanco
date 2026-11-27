import type { Book } from "../types";
import { authorName } from "../data/mock";
import { IMPRINTS } from "../data/imprints";

// Generated typographic covers. Layout and imprint are deterministic from the title:
// layout = djb2(title) mod 4, imprint = (djb2(title) >> 3) mod 8.
export type CoverSize = "sm" | "md" | "lg";
export type CoverScheme = "a" | "b" | "c" | "d";

export function djb2(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h;
}

export const schemeFor = (title: string): CoverScheme => (["a", "b", "c", "d"] as const)[djb2(title) % 4];
export const imprintFor = (title: string) => { const i = (djb2(title) >>> 3) % IMPRINTS.length; return { index: i, name: IMPRINTS[i] }; };

const ARTICLES = /^(the|il|lo|la|le|gli|i|l'|a|an|una|un|uno)\s+/i;
export const coverInitial = (title: string) => title.replace(ARTICLES, "").replace(/^l'/i, "").charAt(0).toUpperCase();

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/** Cover HTML. Decorative: aria-hidden; the real title is always shown next to it in plain text. */
export function coverHTML(book: Pick<Book, "title" | "authors" | "year" | "genre">, size: CoverSize = "md", scheme = schemeFor(book.title)): string {
  const t = esc(book.title);
  const a = esc(book.authors.map(authorName).join(", "));
  const imp = imprintFor(book.title);
  const style = `--cover-bg:var(--g-${book.genre});--cover-fg:var(--g-${book.genre}-fg)`;
  const seal = `<span class="sb-icon sb-cover__seal sb-imprint--${imp.index}"></span>`;
  const name = `<span class="sb-cover__mark">${esc(imp.name)}</span>`;
  const bodies: Record<CoverScheme, string> = {
    a: `<div class="sb-cover__body">${name}<span class="sb-cover__title">${t}</span><span class="sb-cover__rule"></span><span class="sb-cover__author">${a}</span>${seal}</div>`,
    b: `<div class="sb-cover__body"><span class="sb-cover__title">${t}</span><span class="sb-cover__author">${a}</span><span class="sb-cover__foot">${seal}<span class="sb-cover__mark">${esc(imp.name)} · ${book.year}</span></span></div>`,
    c: `${seal}<div class="sb-cover__band"><span class="sb-cover__title">${t}</span><span class="sb-cover__author">${a}</span></div>`,
    d: `<div class="sb-cover__body"><span class="sb-cover__title">${t}</span><span class="sb-cover__author">${a}</span></div><span class="sb-cover__notch">${seal}</span>`,
  };
  return `<div class="sb-cover sb-cover--${size} sb-cover--${scheme}" style="${style}" aria-hidden="true">${bodies[scheme]}<span class="sb-cover__mini">${esc(coverInitial(book.title))}</span></div>`;
}

export function coverElement(book: Parameters<typeof coverHTML>[0], size: CoverSize = "md", scheme?: CoverScheme): HTMLElement {
  const tpl = document.createElement("template");
  tpl.innerHTML = coverHTML(book, size, scheme);
  return tpl.content.firstElementChild as HTMLElement;
}
