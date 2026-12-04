import { catalogueStatus, onCatalogueChange } from "../app/catalogue";
import { state, setLlmSettings, type Provider } from "../app/state";
import type { LlmSettings } from "../core/llm";
import { finishOnboarding } from "../app/userState";
import { bookView, getBooks, searchBooks, type BookView } from "../core/labels";
import { relateClient } from "../core/relateClient";
import {
  browseCatalogue,
  canContinue,
  prefilledPreferences,
  searchCatalogue,
  toggleFilter,
  type CatalogueFilters,
  type FilteredSearch,
} from "../core/suggestions";
import { catalogueFiltersHTML, catalogueSectionHTML, searchAllNoteHTML } from "./catalogueBrowser";
import { GENRES, languageOptions } from "../data/genres";
import type { GenreId } from "../types";
import { coverHTML } from "../lib/cover";
import { debounce } from "../lib/debounce";
import { esc } from "../lib/explain";

export const ONBOARDING_LLM_OPTIONS: [Provider, string, string, string][] = [
  ["openrouter", "outbound", "OpenRouter", "Your own key. Fast; titles and paths go to OpenRouter."],
  ["ollama", "on-device", "Ollama", "A model running on this computer. Slower, nothing leaves."],
  ["openai-compatible", "outbound", "Custom endpoint", "Any OpenAI-compatible service at the URL you give, with the model you name."],
  ["none", "pixie", "Skip for now", "Pixie and notes from the graph. You can add a model later in Settings."],
];

export interface OnboardingLlmFields {
  url: string;
  key: string;
  model: string;
}

const ONBOARDING_DEFAULT_MODELS: Partial<Record<Provider, string>> = {
  openrouter: "google/gemma-4-31b-it",
  ollama: "qwen2.5:7b-instruct",
};

export function onboardingStartState(provider: Provider, fields: OnboardingLlmFields): { enabled: boolean; hint: string } {
  if (provider !== "openai-compatible") return { enabled: true, hint: "" };
  const url = fields.url.trim();
  if (!url) return { enabled: false, hint: "Write the endpoint URL to start." };
  if (!/^https?:\/\//i.test(url)) return { enabled: false, hint: "The endpoint URL must start with http:// or https://." };
  return { enabled: true, hint: "" };
}

export function buildOnboardingLlmSettings(provider: Provider, fields: OnboardingLlmFields): LlmSettings {
  const custom = provider === "openai-compatible";
  const usesKey = provider === "openrouter" || custom;
  return {
    provider,
    baseUrl: custom ? fields.url.trim() : "",
    model: custom ? fields.model.trim() : ONBOARDING_DEFAULT_MODELS[provider] ?? "",
    apiKey: usesKey ? fields.key.trim() : "",
  };
}

export function mountOnboarding(main: HTMLElement, params: URLSearchParams) {
  const PAGE_SIZE = 20;
  const EMPTY_FILTERS: CatalogueFilters = { languages: [], genres: [] };
  const initialLanguages = [...state.languages];
  const initialGenres = [...state.genres];
  let step = Math.min(4, Math.max(1, Number(params.get("step") ?? 1)));
  let query = "";
  let picked = [...state.library];
  let searchResult: FilteredSearch = { books: [], unfilteredFound: false };
  let searchFilters: CatalogueFilters = EMPTY_FILTERS;
  let filters: CatalogueFilters = { languages: [], genres: [] };
  let languagesChosen = false;
  let genresChosen = false;
  let catalogueBooks: BookView[] = [];
  let catalogueTotal = 0;
  let catalogueLoaded = false;
  let catalogueError: string | null = null;
  let searchSeq = 0;
  let choice: Provider = "openrouter";
  let saveError: string | null = null;
  const llmFields: OnboardingLlmFields = { url: "", key: "", model: "" };

  const chip = (on: boolean, attrs: string, label: string, extra = "") => `<button class="sb-chip sb-chip--lg" aria-pressed="${on}" ${attrs}>${extra}${label}</button>`;
  const bookRow = (b: BookView) => {
    const on = picked.includes(b.id);
    return `<li>${coverHTML(b, "sm")}<span><span class="serif" style="font-weight:500">${esc(b.title)}</span><br><span class="t-micro t-muted">${esc(b.authors.join(", "))} · ${b.year}</span></span>
      <button class="sb-btn sb-btn--sm ${on ? "" : "sb-btn--quiet"}" aria-pressed="${on}" data-pick="${esc(b.id)}"><span class="sb-icon sb-icon--16 sb-icon--add-book"></span>${on ? "Added" : "Add"}</button></li>`;
  };

  function stepHTML() {
    if (step === 1) {
      const hasSearch = searchResult.books.length > 0 || query.trim().length > 0;
      const searchNote = hasSearch ? searchAllNoteHTML(searchResult, searchFilters) : "";
      const searchList = hasSearch && (searchResult.books.length > 0 || !searchNote)
        ? `<ul class="sb-pool sb-pool--boxed">${searchResult.books.map(bookRow).join("") || `<li class="t-muted" style="display:block">Nothing matches «${esc(query)}». Try the author's surname.</li>`}</ul>`
        : "";
      const catalogueBody = catalogueError
        ? `<p class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__text">Could not load the catalogue: ${esc(catalogueError)}</span></p>`
        : catalogueLoaded
          ? catalogueSectionHTML({ books: catalogueBooks, total: catalogueTotal, filters, picked })
          : `<p class="t-small t-muted">Loading catalogue…</p>`;
      const catalogueSection = `<div class="g-col">${catalogueFiltersHTML(filters)}${catalogueBody}</div>`;
      return `
      <div class="sb-onb__intro"><h1 class="t-h1">Your books</h1><p class="t-muted">Pick at least three books from recent years that you liked. They go into your library, and you'll use them to start from your own books.</p></div>
      <div class="sb-field"><label class="sb-field__label" for="onb-q">Search by title or author</label><input id="onb-q" class="sb-input" value="${esc(query)}" autocomplete="off"></div>
      ${searchList}
      ${searchNote}
      ${catalogueSection}
      <div class="g-between" style="align-items:center"><span class="sb-seed-chips">${picked.map((id) => `<span class="sb-seed-chip" style="--cover-bg:var(--g-${bookView(id).genre})"><span class="sb-seed-chip__swatch"></span><span class="serif">${esc(bookView(id).title)}</span></span>`).join("")}</span>
        <strong role="status" style="color:${canContinue(picked) ? "var(--ink)" : "var(--accent)"}">${picked.length} of at least 3</strong></div>`;
    }
    if (step === 2) return `
      <div class="sb-onb__intro"><h1 class="t-h1">Languages you read in</h1><p class="t-muted">Pick one or more. The catalogue has books in many languages; I'll lean towards these.</p></div>
      <div class="g-wrap">${languageOptions(state.languages).map((l) => chip(l.on, `data-lang="${esc(l.code)}"`, esc(l.label))).join("")}</div>
      <div class="sb-choice" role="radiogroup" aria-label="How strict">
        <button class="sb-choice__opt" role="radio" aria-checked="${!state.languagesStrict}" data-strict="0"><span class="sb-choice__title">Prefer these</span><span class="t-small t-muted">Books in other languages can still turn up, a little lower.</span></button>
        <button class="sb-choice__opt" role="radio" aria-checked="${state.languagesStrict}" data-strict="1"><span class="sb-choice__title">Only these</span><span class="t-small t-muted">I never show you a book that isn't available in your languages.</span></button>
      </div>`;
    if (step === 3) return `
      <div class="sb-onb__intro"><h1 class="t-h1">Genres you enjoy</h1><p class="t-muted">Only a preference: I'll still show you good books from other shelves.</p></div>
      <div class="g-wrap">${(Object.keys(GENRES) as GenreId[]).map((g) => chip(state.genres.includes(g), `data-genre="${g}" style="--cover-bg:var(--g-${g})"`, GENRES[g].label, `<span class="sb-badge__swatch"></span>`)).join("")}</div>`;
    return `
      <div class="sb-onb__intro"><span class="sc t-faint">Optional</span><h1 class="t-h1 g-inline"><span class="sb-icon sb-icon--48 sb-icon--tog" style="--size:36px"></span>The bookseller who reasons</h1>
      <p class="t-muted">ToG and the bookseller's notes use a language model. Pixie and the notes built from the graph never need one. If you connect a model, this is what it sees:</p></div>
      <table class="sb-outflow"><tbody><tr><th scope="row">Leaves</th><td>the titles of your starting books, the paths in the graph, short descriptions of the candidates</td></tr><tr><th scope="row">Stays here</th><td>your full profile, your history, your library</td></tr></tbody></table>
      <div class="sb-choice sb-choice--4" role="radiogroup" aria-label="Language model">${ONBOARDING_LLM_OPTIONS.map(([id, icon, title, desc]) => `
        <button class="sb-choice__opt" role="radio" aria-checked="${choice === id}" data-llm="${id}"><span class="sb-choice__title g-inline"><span class="sb-icon sb-icon--24 sb-icon--${icon}"></span>${title}</span><span class="t-small t-muted">${desc}</span></button>`).join("")}</div>
      ${choice === "openrouter" ? `<div class="sb-field"><label class="sb-field__label" for="onb-key">OpenRouter key</label><input id="onb-key" class="sb-input t-mono" type="password" value="${esc(llmFields.key)}" autocomplete="off"><span class="t-small t-faint g-inline"><span class="sb-icon sb-icon--16 sb-icon--on-device"></span>The key is saved only in this browser.</span></div>` : ""}
      ${choice === "openai-compatible" ? `<div class="sb-field"><label class="sb-field__label" for="onb-url">Endpoint</label><input id="onb-url" class="sb-input t-mono" value="${esc(llmFields.url)}" placeholder="https://…/v1" autocomplete="off"></div><div class="sb-field"><label class="sb-field__label" for="onb-model">Model · optional</label><input id="onb-model" class="sb-input t-mono" value="${esc(llmFields.model)}" autocomplete="off"></div><div class="sb-field"><label class="sb-field__label" for="onb-key">Key · optional</label><input id="onb-key" class="sb-input t-mono" type="password" value="${esc(llmFields.key)}" autocomplete="off"><span class="t-small t-faint g-inline"><span class="sb-icon sb-icon--16 sb-icon--on-device"></span>The key is saved only in this browser.</span></div>` : ""}`;
  }

  function render() {
    const blocked = (step === 1 && !canContinue(picked)) || (step === 2 && state.languages.length === 0);
    const start = onboardingStartState(choice, llmFields);
    main.className = "sb-onb";
    main.innerHTML = `<div class="sb-onb__inner">
      <header class="g-between" style="align-items:center"><span class="sb-brand"><span class="sb-icon sb-icon--logo"></span><span class="sb-brand__name">Sottobanco</span></span><span class="sc t-faint">Step ${step} of 4</span></header>
      <div class="sb-steps" role="progressbar" aria-label="Setup progress" aria-valuemin="1" aria-valuemax="4" aria-valuenow="${step}">${[1, 2, 3, 4].map((i) => `<span ${i <= step ? 'class="on"' : ""}></span>`).join("")}</div>
      <section class="sb-onb__body">${stepHTML()}</section>
      ${saveError ? `<p class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__text">Your choices could not be saved: ${esc(saveError)} Try again.</span></p>` : ""}
      <footer class="sb-onb__foot">${step > 1 ? `<button class="sb-btn sb-btn--quiet" data-nav="-1">Back</button>` : "<span></span>"}
        ${step < 4 ? `<button class="sb-btn sb-btn--primary sb-btn--lg" data-nav="1" ${blocked ? "disabled" : ""}>Next</button>` : `<span class="g-inline"><span class="t-small t-muted" role="status" data-start-hint>${esc(start.hint)}</span><button class="sb-btn sb-btn--primary sb-btn--lg" data-action="finish" ${start.enabled ? "" : "disabled"}>${choice === "none" ? "Start without a model" : "Start"}</button></span>`}</footer>
    </div>`;
  }

  const applyFilters = (next: CatalogueFilters) => {
    filters = next;
    renderKeepingFocus();
    void loadCatalogue(false);
    if (query.trim()) void search(false);
  };

  main.onclick = (e) => {
    const t = e.target as HTMLElement;
    const nav = t.closest<HTMLElement>("[data-nav]")?.dataset.nav;
    if (nav) {
      const delta = Number(nav);
      if (delta > 0 && step === 2) languagesChosen = true;
      if (delta > 0 && step === 3) genresChosen = true;
      step += delta;
      if (step === 2 && !languagesChosen) {
        const prefilled = prefilledPreferences(filters, { languages: [], genres: state.genres }).languages;
        state.languages = prefilled.length ? prefilled : [...initialLanguages];
      }
      if (step === 3 && !genresChosen) {
        const prefilled = prefilledPreferences(filters, { languages: state.languages, genres: [] }).genres as GenreId[];
        state.genres = prefilled.length ? prefilled : [...initialGenres];
      }
      return render();
    }
    const pick = t.closest<HTMLElement>("[data-pick]")?.dataset.pick; if (pick) { picked = picked.includes(pick) ? picked.filter((x) => x !== pick) : [...picked, pick]; return render(); }
    const catLang = t.closest<HTMLElement>("[data-cat-lang]")?.dataset.catLang; if (catLang) { applyFilters(toggleFilter(filters, "languages", catLang)); return; }
    const catGenre = t.closest<HTMLElement>("[data-cat-genre]")?.dataset.catGenre; if (catGenre) { applyFilters(toggleFilter(filters, "genres", catGenre)); return; }
    if (t.closest("[data-cat-clear]")) { applyFilters({ languages: [], genres: [] }); return; }
    if (t.closest("[data-search-all]")) { void search(true); return; }
    if (t.closest("[data-cat-more]")) { void loadCatalogue(true); return; }
    const lang = t.closest<HTMLElement>("[data-lang]")?.dataset.lang; if (lang) { state.languages = state.languages.includes(lang) ? state.languages.filter((x) => x !== lang) : [...state.languages, lang]; languagesChosen = true; return render(); }
    const strict = t.closest<HTMLElement>("[data-strict]")?.dataset.strict; if (strict) { state.languagesStrict = strict === "1"; languagesChosen = true; return render(); }
    const g = t.closest<HTMLElement>("[data-genre]")?.dataset.genre as GenreId | undefined; if (g) { state.genres = state.genres.includes(g) ? state.genres.filter((x) => x !== g) : [...state.genres, g]; genresChosen = true; return render(); }
    const llm = t.closest<HTMLElement>("[data-llm]")?.dataset.llm as Provider | undefined; if (llm) { if (llm !== choice) llmFields.key = ""; choice = llm; return render(); }
    if (t.closest("[data-action='finish']")) void finish();
  };
  const finish = async () => {
    if (!onboardingStartState(choice, llmFields).enabled) return;
    setLlmSettings(buildOnboardingLlmSettings(choice, llmFields));
    saveError = null;
    try {
      await finishOnboarding(picked);
    } catch (error) {
      saveError = error instanceof Error ? error.message : String(error);
      render();
      return;
    }
    location.hash = "#/new";
  };
  const renderKeepingFocus = () => {
    const input = main.querySelector<HTMLInputElement>("#onb-q");
    const focused = input !== null && document.activeElement === input;
    const pos = input?.selectionStart ?? null;
    render();
    const el = main.querySelector<HTMLInputElement>("#onb-q");
    if (el && focused) { el.focus(); el.setSelectionRange(pos, pos); }
  };
  const wasConnected = main.isConnected;
  let active = true;
  const isMounted = () => active && (!wasConnected || main.isConnected);
  const search = async (ignoreFilters = false) => {
    const seq = ++searchSeq;
    const text = query.trim();
    const activeFilters: CatalogueFilters = ignoreFilters
      ? EMPTY_FILTERS
      : { languages: [...filters.languages], genres: [...filters.genres] };
    const found = text
      ? await searchCatalogue(searchBooks, text, activeFilters).catch(() => ({ books: [], unfilteredFound: false }))
      : { books: [], unfilteredFound: false };
    if (seq !== searchSeq) return;
    searchResult = found;
    searchFilters = activeFilters;
    if (isMounted() && step === 1) renderKeepingFocus();
  };
  let catalogueLoading = false;
  let catalogueRetried = false;
  let catalogueSeq = 0;
  let stopCatalogue: (() => void) | null = null;
  const unsubscribeCatalogue = () => {
    if (!stopCatalogue) return;
    stopCatalogue();
    stopCatalogue = null;
  };
  const cleanup = () => {
    active = false;
    unsubscribeCatalogue();
  };
  window.addEventListener("hashchange", cleanup, { once: true });
  const waitForCatalogue = () => {
    if (stopCatalogue || !isMounted()) return;
    stopCatalogue = onCatalogueChange(() => {
      if (!isMounted()) {
        unsubscribeCatalogue();
        return;
      }
      if (catalogueStatus().ready) {
        unsubscribeCatalogue();
        void loadCatalogue(false);
      }
    });
  };
  const runCatalogueQuery = (cypher: string, queryParams?: Record<string, unknown>) =>
    relateClient().request("query", { cypher, params: queryParams });
  const fetchCataloguePage = async (activeFilters: CatalogueFilters, offset: number) => {
    const page = await browseCatalogue(runCatalogueQuery, activeFilters, offset, PAGE_SIZE);
    const books = page.keys.length ? await getBooks(page.keys) : [];
    return { books, total: page.total };
  };
  const loadCatalogue = async (append: boolean) => {
    if (!isMounted()) return;
    if (append && catalogueLoading) return;
    if (!catalogueStatus().ready) {
      waitForCatalogue();
      return;
    }
    const seq = ++catalogueSeq;
    const activeFilters: CatalogueFilters = {
      languages: [...filters.languages],
      genres: [...filters.genres],
    };
    const offset = append ? catalogueBooks.length : 0;
    catalogueLoading = true;
    catalogueError = null;
    try {
      let page: { books: BookView[]; total: number };
      try {
        page = await fetchCataloguePage(activeFilters, offset);
      } catch (firstError) {
        if (!catalogueRetried && isMounted() && catalogueStatus().ready && seq === catalogueSeq) {
          catalogueRetried = true;
          page = await fetchCataloguePage(activeFilters, offset);
        } else {
          throw firstError;
        }
      }
      if (!isMounted() || seq !== catalogueSeq) return;
      catalogueRetried = false;
      catalogueBooks = append ? [...catalogueBooks, ...page.books] : page.books;
      catalogueTotal = page.total;
      catalogueLoaded = true;
      if (step === 1) renderKeepingFocus();
    } catch (error) {
      if (!isMounted() || seq !== catalogueSeq) return;
      catalogueError = error instanceof Error ? error.message : String(error);
      if (step === 1) renderKeepingFocus();
    } finally {
      if (seq === catalogueSeq) catalogueLoading = false;
    }
  };
  const scheduleSearch = debounce(() => { void search(false); }, 200);
  main.oninput = (e) => {
    const t = e.target as HTMLInputElement;
    const llmField = ({ "onb-url": "url", "onb-key": "key", "onb-model": "model" } as const)[t.id as "onb-url" | "onb-key" | "onb-model"];
    if (llmField) {
      llmFields[llmField] = t.value;
      const start = onboardingStartState(choice, llmFields);
      const button = main.querySelector<HTMLButtonElement>("[data-action='finish']");
      if (button) button.disabled = !start.enabled;
      const hint = main.querySelector<HTMLElement>("[data-start-hint]");
      if (hint) hint.textContent = start.hint;
      return;
    }
    if (t.id !== "onb-q") return;
    query = t.value;
    if (!query.trim()) {
      searchSeq++;
      searchResult = { books: [], unfilteredFound: false };
      searchFilters = EMPTY_FILTERS;
      renderKeepingFocus();
      return;
    }
    scheduleSearch();
  };
  render();
  if (picked.length) {
    void getBooks(picked).then(() => {
      if (isMounted()) renderKeepingFocus();
    }).catch(() => {});
  }
  void loadCatalogue(false);
}
