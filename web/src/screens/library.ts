// My library: the pool (starting books), liked, excluded. Search and sort.
import { state } from "../app/state";
import { catalogueStatus } from "../app/catalogue";
import { bookById, authorName } from "../data/mock";
import { bookView, getBooks } from "../core/labels";
import { removeFromLibrary } from "../app/userState";
import type { LibrarySource } from "../core/userStore";
import { coverHTML } from "../lib/cover";
import { esc } from "../lib/explain";

type Sort = "recent" | "title" | "author";

const ORIGIN: Record<LibrarySource, string> = {
  onboarding: "Added when you set up",
  search: "Added from the search",
  like: "Liked in a session",
};

export function mountLibrary(main: HTMLElement) {
  let q = ""; let sort: Sort = "recent"; let saveError: string | null = null;
  const filt = (ids: string[]) => {
    const s = q.trim().toLowerCase();
    const list = ids.filter((id) => { const b = bookById(id); return !s || b.title.toLowerCase().includes(s) || b.authors.some((a) => authorName(a).toLowerCase().includes(s)); });
    if (sort === "title") list.sort((a, b) => bookById(a).title.localeCompare(bookById(b).title));
    if (sort === "author") list.sort((a, b) => authorName(bookById(a).authors[0]).localeCompare(authorName(bookById(b).authors[0])));
    return list;
  };
  const filtLibrary = (ids: string[]) => {
    const s = q.trim().toLowerCase();
    const list = ids.filter((id) => { const b = bookView(id); return !s || b.title.toLowerCase().includes(s) || b.authors.some((a) => a.toLowerCase().includes(s)); });
    if (sort === "recent") list.reverse();
    if (sort === "title") list.sort((a, b) => bookView(a).title.localeCompare(bookView(b).title));
    if (sort === "author") list.sort((a, b) => (bookView(a).authors[0] ?? "").localeCompare(bookView(b).authors[0] ?? ""));
    return list;
  };
  const libraryCard = (id: string) => {
    const b = bookView(id);
    const origin = ORIGIN[state.librarySource[id] ?? "onboarding"];
    return `<li class="sb-shelf__book">${coverHTML(b, "md")}<span class="sb-seed__title">${esc(b.title)}</span><span class="sb-seed__author">${esc(b.authors.join(", "))}</span><span class="t-micro t-faint" data-origin>${origin}</span><span class="g-wrap"><button class="sb-btn sb-btn--sm" data-use="${id}" aria-label="Use ${esc(b.title)} as a starting book"><span class="sb-icon sb-icon--16 sb-icon--add-book"></span>Start from it</button><button class="sb-link-btn" style="color:var(--ink-2)" data-drop="${id}">Remove</button></span></li>`;
  };
  const card = (id: string, kind: "pool" | "liked" | "excluded") => {
    const b = bookById(id);
    const actions = kind === "pool"
      ? `<button class="sb-btn sb-btn--sm" data-use="${id}" aria-label="Use ${esc(b.title)} as a starting book"><span class="sb-icon sb-icon--16 sb-icon--add-book"></span>Start from it</button><button class="sb-link-btn" style="color:var(--ink-2)" data-drop="${id}">Remove</button>`
      : kind === "excluded" ? `<button class="sb-btn sb-btn--sm" data-restore="${id}">Restore</button>` : "";
    return `<li class="sb-shelf__book ${kind === "excluded" ? "is-excluded" : ""}">${coverHTML(b, "md")}<span class="sb-seed__title">${esc(b.title)}</span><span class="sb-seed__author">${esc(b.authors.map(authorName).join(", "))}</span><span class="g-wrap">${actions}</span></li>`;
  };
  const section = (title: string, icon: string, note: string, ids: string[], kind: "pool" | "liked" | "excluded", empty: string) => `
    <section class="sb-shelf" aria-label="${title}">
      <div class="sb-shelf__head"><h2 class="t-h2 g-inline"><span class="sb-icon sb-icon--24 sb-icon--${icon}"></span>${title} <span class="t-small t-mono t-faint">${ids.length}</span></h2><span class="t-small t-faint">${note}</span></div>
      ${ids.length ? `<ul class="sb-shelf__grid">${ids.map((id) => (kind === "pool" ? libraryCard(id) : card(id, kind))).join("")}</ul>` : `<p class="t-note t-muted">${empty}</p>`}
    </section>`;

  function render() {
    const nothing = !state.library.length && !state.liked.size && !state.excluded.size;
    main.className = "sb-main sb-main--narrow";
    main.innerHTML = `
      <header class="g-between" style="align-items:flex-end"><div class="sb-screen-head"><span class="sc sb-eyebrow">My library</span><h1 class="t-h1">Your shelf</h1></div>
        <div class="g-wrap" style="align-items:flex-end">
          <div class="sb-field"><label class="sb-field__label" for="lib-q">Search your library</label><input id="lib-q" class="sb-input" placeholder="Title or author" value="${esc(q)}" autocomplete="off"></div>
          <div class="sb-field"><label class="sb-field__label" for="lib-sort">Sort by</label><select id="lib-sort" class="sb-input">${(["recent", "title", "author"] as Sort[]).map((s) => `<option value="${s}" ${s === sort ? "selected" : ""}>${{ recent: "Recently added", title: "Title", author: "Author" }[s]}</option>`).join("")}</select></div>
        </div></header>
      ${saveError ? `<p class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__text">${esc(saveError)}</span></p>` : ""}
      ${nothing ? `<div class="sb-empty"><span class="sb-icon sb-icon--64 sb-icon--stamp sb-empty__glyph"></span><h2 class="t-h3">The shelf is empty</h2><p class="t-muted">Books you liked end up here. You'll need them to start from your own books.</p><a class="sb-btn sb-btn--primary" href="#/new"><span class="sb-icon sb-icon--add-book"></span>Add a book</a></div>` : `
      ${section("In your pool", "stamp", "The books you start from when you pick «From my books».", filtLibrary([...state.library]), "pool", "Your pool is empty. Add books you liked to start from them.")}
      ${section("Liked", "add-book", "Marked «I like it» in a session; they also join your pool.", filt([...state.liked]), "liked", "Nothing here yet.")}
      ${section("Excluded", "exclude-book", "Marked «Not for me»: they never come back, in either algorithm.", filt([...state.excluded]), "excluded", "No excluded books. Anything you mark «Not for me» shows up here.")}`}
      <footer class="colophon"><span class="sc">Colophon</span><span>Your library stays on this device — catalogue <span class="t-mono">${esc(catalogueStatus().version ?? "—")}</span></span></footer>`;
  }
  main.onclick = (e) => {
    const t = e.target as HTMLElement;
    const use = t.closest<HTMLElement>("[data-use]")?.dataset.use;
    if (use) { const c = state.counter; c.mode = "seeds"; if (!c.mineSeeds.includes(use)) c.mineSeeds = [use, ...c.mineSeeds].slice(0, 10); location.hash = "#/new"; return; }
    const drop = t.closest<HTMLElement>("[data-drop]")?.dataset.drop; if (drop) {
      saveError = null;
      void removeFromLibrary(drop)
        .catch((error: unknown) => { saveError = `The book could not be removed: ${error instanceof Error ? error.message : String(error)}`; })
        .then(render);
      return;
    }
    const restore = t.closest<HTMLElement>("[data-restore]")?.dataset.restore; if (restore) { state.excluded.delete(restore); return render(); }
  };
  main.oninput = (e) => { const t = e.target as HTMLInputElement; if (t.id === "lib-q") { q = t.value; render(); const el = main.querySelector<HTMLInputElement>("#lib-q")!; el.focus(); el.setSelectionRange(q.length, q.length); } };
  main.onchange = (e) => { const t = e.target as HTMLSelectElement; if (t.id === "lib-sort") { sort = t.value as Sort; render(); } };
  render();
  if (state.library.length) void getBooks(state.library).then(render);
}
