// New session — "the counter": by mood or from my books, then pick an algorithm.
import { state, hasLLM, acceptConsent, needsConsent, privacyState, runUsesLlm, type AlgoChoice } from "../app/state";
import { bookView, getBooks, searchBooks, type BookView } from "../core/labels";
import { relateClient } from "../core/relateClient";
import { addToLibrary, userStore } from "../app/userState";
import { debounce } from "../lib/debounce";
import { buildSessionInput } from "../core/session";
import { readyAlgoClient, startBoth, startPixie, startTog } from "../app/runController";
import { findTasteSeeds } from "../app/taste";
import { catalogueStatus } from "../app/catalogue";
import { coverHTML } from "../lib/cover";
import { seedWeights, formatNum, MIN_SEEDS, MAX_SEEDS } from "../lib/weights";
import { esc } from "../lib/explain";
import type { DownloadProgress } from "../core/encoder";
import { modelDownloadHTML, modelDownloadPercent, modelDownloadVisible } from "./modelDownload";

const ALGOS: { id: AlgoChoice; name: string; desc: string; meta: string; icons: string[] }[] = [
  { id: "pixie", name: "Pixie", desc: "Explores the catalogue by affinity. Fast, all on your device.", meta: "under a second · nothing leaves", icons: ["pixie"] },
  { id: "tog", name: "ToG", desc: "An artificial bookseller reasons over the connections. Slower, uses the LLM.", meta: "about 10 seconds · uses the LLM", icons: ["tog"] },
  { id: "both", name: "Both", desc: "Compare the two on the same books.", meta: "about 10 seconds · uses the LLM", icons: ["pixie", "tog"] },
];
export const CONSENT_NOTE = "Requests also go to the provider of the model you chose, under its own terms.";
const WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const bookAuthors = (id: string) => bookView(id).authors.join(", ");

export function mountCounter(main: HTMLElement) {
  const s = state.counter;
  const hasKey = hasLLM();
  if (!hasKey && s.algo !== "pixie") s.algo = "pixie";
  const seeds = () => (s.mode === "taste" ? s.moodSeeds : s.mineSeeds);
  let running = false;
  let finding = false;
  let modelProgress: DownloadProgress | null = null;
  let runError: string | null = null;
  let poolQuery = "";
  let found: BookView[] = [];
  let searchSeq = 0;
  s.mineSeeds = s.mineSeeds.filter((id) => state.library.includes(id));
  if (!s.mineSeeds.length) s.mineSeeds = state.library.slice(0, 3);
  if (s.phrase.trim() !== s.searchedPhrase) {
    s.moodSeeds = [];
    s.proposedSeeds = [];
    s.queryVector = null;
    s.searchedPhrase = "";
  }

  function render() {
    const list = seeds(); const w = seedWeights(list.length);
    const usesLlm = runUsesLlm(s.algo, state.provider);
    const outflow = !usesLlm || privacyState() !== "remote"
      ? (usesLlm ? "everything on this device, with your local model" : "everything on this device")
      : s.algo === "pixie" ? "the model will see titles and the graph's claims, not your profile" : "the model will see titles and paths, not your profile";
    const version = catalogueStatus().version ?? "—";
    main.className = "sb-main sb-main--narrow";
    main.innerHTML = `
      <header class="sb-screen-head"><span class="sc sb-eyebrow">New session</span><h1 class="t-h1">What shall we look for today?</h1></header>
      <div class="sb-tabs" role="tablist" aria-label="How to start">
        <button class="sb-tab sb-tab--serif" role="tab" aria-selected="${s.mode === "taste"}" data-mode="taste">By mood</button>
        <button class="sb-tab sb-tab--serif" role="tab" aria-selected="${s.mode === "seeds"}" data-mode="seeds">From my books</button>
      </div>
      ${s.mode === "taste" ? moodHTML(list, w) : mineHTML(list, w)}
      <section class="g-section" aria-labelledby="algo-h">
        <h2 id="algo-h" class="t-h3" style="font-size:1.5rem">How should I look?</h2>
        <div class="sb-algo" role="radiogroup" aria-label="Algorithm">
          ${ALGOS.map((a) => { const disabled = a.id !== "pixie" && !hasKey; return `
            <button class="sb-algo__opt" role="radio" aria-checked="${s.algo === a.id}" aria-disabled="${disabled}" data-algo="${a.id}">
              <span class="sb-algo__name"><span class="sb-algo__radio"></span>${a.name}<span class="sb-algo__icons">${a.icons.map((i) => `<span class="sb-icon sb-icon--24 sb-icon--${i}"></span>`).join("")}</span></span>
              <span class="sb-algo__desc">${a.desc}</span>
              ${disabled ? `<a class="sb-algo__cta" href="#/settings?section=llm">Set up the LLM</a>` : `<span class="sb-algo__meta">${a.meta}</span>`}
            </button>`; }).join("")}
        </div>
      </section>
      <div class="sb-go">
        <span class="t-muted">${list.length} starting books · ${ALGOS.find((a) => a.id === s.algo)!.name} · ${outflow}</span>
        <button class="sb-btn sb-btn--primary sb-btn--lg" data-action="recommend" ${list.length < MIN_SEEDS || (s.mode === "taste" && (!s.searchedPhrase || !s.queryVector)) || running || finding ? "disabled" : ""}>${running ? "Recommending…" : "Recommend"}</button>
      </div>
      ${runError ? `<p class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__text">${esc(runError)}</span></p>` : ""}
      <footer class="colophon"><span class="sc">Colophon</span><span>Everything above runs on this device — catalogue <span class="t-mono">${esc(version)}</span></span></footer>
      ${dialogHTML()}`;
  }

  function moodHTML(list: string[], w: number[]) {
    return `<section class="g-section">
      <div class="sb-field">
        <label class="sb-field__label" for="mood">Tell me in a sentence, even a vague one</label>
        <div class="sb-mood"><textarea id="mood" rows="2" placeholder="What do you feel like reading?">${esc(s.phrase)}</textarea>
        <button class="sb-btn" data-action="find" ${!s.phrase.trim() || finding ? "disabled" : ""}>${finding ? "Finding…" : "Find starting books"}</button></div>
        <span class="t-small t-faint g-inline"><span class="sb-icon sb-icon--16 sb-icon--on-device"></span>Your sentence stays on this device: the search runs here.</span>
      </div>
      ${finding && modelDownloadVisible(modelProgress) ? modelDownloadHTML(modelProgress) : ""}
      ${list.length ? `<div class="g-between"><h2 class="t-h3" style="font-size:1.5rem">I'd start from these ${WORDS[list.length] ?? list.length}</h2><span class="t-small t-faint">The first one counts most · weights ${w.map((x) => formatNum(x)).join(" · ")}</span></div>
      <div class="sb-seed-grid">${list.map((id, i) => { const b = bookView(id); return `
        <div class="sb-seed"><div class="sb-seed__head">${coverHTML(b, "md")}<span class="sb-seed__pos">${i + 1}</span></div>
          <span class="sb-seed__title">${esc(b.title)}</span><span class="sb-seed__author">${esc(bookAuthors(id))}</span>
          <div class="sb-score sb-score--accent" style="--v:${w[i] / w[0]}"><span class="sb-score__track"><span class="sb-score__fill"></span></span><span class="sb-score__value">${formatNum(w[i])}</span></div>
          <button class="sb-btn sb-btn--sm sb-btn--quiet" data-remove="${id}" aria-label="Remove ${esc(b.title)}">Remove</button></div>`; }).join("")}</div>` : ""}
      ${s.proposedSeeds.length >= MIN_SEEDS && list.length < MIN_SEEDS ? `<p class="sb-alert sb-alert--error" role="status"><span class="sb-alert__text" style="color:var(--accent-strong)">I need at least 3 starting books. <button class="sb-link-btn" data-action="reset">Bring back the suggested ones</button></span></p>` : ""}
    </section>`;
  }

  function mineHTML(list: string[], w: number[]) {
    const q = poolQuery.trim().toLowerCase();
    const pool = state.library.filter((id) => !list.includes(id)).filter((id) => {
      const b = bookView(id); return !q || b.title.toLowerCase().includes(q) || b.authors.some((a) => a.toLowerCase().includes(q));
    });
    const extra = found.filter((b) => !state.library.includes(b.id));
    return `<section class="sb-mine">
      <div class="g-col">
        <h2 class="t-h3" style="font-size:1.5rem">Your library</h2>
        <div class="sb-field"><label class="sb-field__label" for="pool-q">Search your library or the catalogue</label><input id="pool-q" class="sb-input" placeholder="Title or author" value="${esc(poolQuery)}" autocomplete="off"></div>
        <ul class="sb-pool">${pool.map((id) => `<li>${coverHTML(bookView(id), "sm")}<span><span class="serif" style="font-weight:500">${esc(bookView(id).title)}</span><br><span class="t-micro t-muted">${esc(bookAuthors(id))}</span></span>
          <button class="sb-btn sb-btn--sm sb-btn--quiet" data-use="${id}" ${list.length >= MAX_SEEDS ? "disabled" : ""}><span class="sb-icon sb-icon--16 sb-icon--add-book"></span>Use</button></li>`).join("")}</ul>
        ${extra.length ? `<h3 class="t-small t-muted">From the catalogue</h3><ul class="sb-pool" aria-label="From the catalogue">${extra.map((b) => `<li>${coverHTML(b, "sm")}<span><span class="serif" style="font-weight:500">${esc(b.title)}</span><br><span class="t-micro t-muted">${esc(b.authors.join(", "))}</span></span>
          <button class="sb-btn sb-btn--sm sb-btn--quiet" data-add="${esc(b.id)}" aria-label="Add ${esc(b.title)} to your library"><span class="sb-icon sb-icon--16 sb-icon--add-book"></span>Add</button></li>`).join("")}</ul>` : ""}
      </div>
      <div class="g-col">
        <div class="g-between"><h2 class="t-h3" style="font-size:1.5rem">Starting books, in order</h2><span class="t-small t-faint">${list.length} of 3–10 · drag or use arrow keys</span></div>
        <ol class="sb-seed-list">${list.map((id, i) => `<li class="sb-seed-row sb-seed-row--wide">
          <button class="sb-seed-row__handle" data-move="${id}" aria-label="Move ${esc(bookView(id).title)}, position ${i + 1}. Use arrow keys."><svg width="10" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="2" cy="2" r="1.5"/><circle cx="8" cy="2" r="1.5"/><circle cx="2" cy="8" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="2" cy="14" r="1.5"/><circle cx="8" cy="14" r="1.5"/></g></svg></button>
          <span class="serif" style="color:var(--accent);font-size:18px">${i + 1}</span>${coverHTML(bookView(id), "sm")}
          <span><span class="serif" style="font-weight:500">${esc(bookView(id).title)}</span><br><span class="t-micro t-muted">${esc(bookAuthors(id))}</span></span>
          <span class="sb-score sb-score--accent" style="--v:${w[i] / w[0]}"><span class="sb-score__track"><span class="sb-score__fill"></span></span><span class="sb-score__value">${formatNum(w[i])}</span></span>
          <button class="sb-link-btn" style="color:var(--ink-2)" data-remove="${id}">Remove</button></li>`).join("")}</ol>
      </div>
    </section>`;
  }

  function dialogHTML() {
    const provider = { openrouter: "OpenRouter", ollama: "Ollama", "openai-compatible": "your custom endpoint", none: "" }[state.provider];
    const what = s.algo === "pixie" ? "the bookseller's notes on Pixie" : "ToG";
    return `<dialog class="sb-dialog" id="dlg-llm" aria-labelledby="dlg-llm-t">
      <form method="dialog" class="sb-dialog__body">
        <span class="sb-dialog__eyebrow g-inline"><span class="sb-icon sb-icon--outbound"></span><span class="sc">Before the first call to the model</span></span>
        <h2 id="dlg-llm-t" class="t-h2">For ${esc(what)}, a few things go to ${esc(provider)}</h2>
        <table class="sb-outflow"><tbody>
          <tr><th scope="row">Leaves</th><td>${s.algo === "pixie" ? "titles, authors and short descriptions of the 10 books, the titles of your starting books, the claims from the graph" : `${s.mode === "taste" ? "your sentence, " : ""}the titles of your starting books, the paths in the graph, title and short description of the candidates`}</td></tr>
          <tr><th scope="row">Stays here</th><td>your full profile, your history, your library, the books you excluded</td></tr>
        </tbody></table>
        <p class="t-small t-muted">${CONSENT_NOTE} I'll ask again if you change service. You can change your mind in Settings › Privacy.</p>
        <div class="sb-dialog__actions"><button class="sb-btn" value="pixie" autofocus><span class="sb-icon sb-icon--pixie"></span>Use Pixie only</button><button class="sb-btn sb-btn--primary" value="ok">Continue</button></div>
      </form>
    </dialog>`;
  }

  const clearTasteResult = () => {
    s.moodSeeds = [];
    s.proposedSeeds = [];
    s.queryVector = null;
    s.searchedPhrase = "";
  };

  const findSeeds = async () => {
    const phrase = s.phrase.trim();
    if (!phrase || finding) return;
    finding = true; runError = null; modelProgress = null; render();
    let stopProgress: (() => void) | null = null;
    try {
      const algo = await readyAlgoClient();
      stopProgress = algo.onEvent((event) => {
        if (event.type !== "encoderProgress" || !finding) return;
        const next = event.payload as DownloadProgress;
        const changed = !modelProgress || modelDownloadPercent(next) !== modelDownloadPercent(modelProgress) || modelDownloadVisible(next) !== modelDownloadVisible(modelProgress);
        modelProgress = next;
        if (changed) renderKeepingFocus("#mood");
      });
      const { seeds: proposed, vector } = await findTasteSeeds(phrase, state.seedsPerSession, {
        relate: relateClient(),
        algo,
      });
      if (s.phrase.trim() !== phrase) return;
      if (proposed.length < MIN_SEEDS) {
        clearTasteResult();
        runError = "I couldn't find enough starting books for this sentence. Try describing it differently.";
        return;
      }
      await getBooks(proposed);
      if (s.phrase.trim() !== phrase) return;
      s.moodSeeds = proposed;
      s.proposedSeeds = [...proposed];
      s.queryVector = vector;
      s.searchedPhrase = phrase;
    } catch (error) {
      runError = error instanceof Error ? error.message : String(error);
    } finally {
      stopProgress?.();
      finding = false;
      modelProgress = null;
      render();
    }
  };

  const runSession = async (explainer: "template" | "llm") => {
    running = true; runError = null; render();
    try {
      const exclude = await userStore().exclusions();
      const graph_version = catalogueStatus().version ?? "";
      const languages = [...state.languages];
      const language_mode = state.languagesStrict ? "hard" : "soft";
      const genres = [...state.genres];
      const input = s.mode === "taste"
        ? buildSessionInput({
            mode: "taste",
            query: s.searchedPhrase,
            query_vector: s.queryVector ?? [],
            seeds: s.moodSeeds,
            languages,
            language_mode,
            genres,
            exclude,
            graph_version,
          })
        : buildSessionInput({
            mode: "seeds",
            seeds: s.mineSeeds,
            languages,
            language_mode,
            genres,
            exclude,
            graph_version,
            titles: Object.fromEntries(s.mineSeeds.map((id) => [id, bookView(id).title])),
          });
      if (s.algo === "tog") {
        const started = await startTog(input);
        location.hash = `#/run/${started.id}?algo=tog`;
      } else if (s.algo === "both") {
        const started = await startBoth(input, explainer);
        location.hash = `#/run/${started.pixie.id}?algo=both`;
      } else {
        const started = await startPixie(input, explainer);
        location.hash = `#/run/${started.id}?algo=pixie`;
      }
    } catch (error) {
      running = false; runError = error instanceof Error ? error.message : String(error); render();
    }
  };
  const go = (explainer: "template" | "llm") => {
    void runSession(explainer);
  };

  main.onclick = (e) => {
    const t = e.target as HTMLElement;
    const mode = t.closest<HTMLElement>("[data-mode]")?.dataset.mode;
    if (mode) { s.mode = mode as typeof s.mode; return render(); }
    const algo = t.closest<HTMLElement>("[data-algo]");
    if (algo && algo.getAttribute("aria-disabled") !== "true") { s.algo = algo.dataset.algo as AlgoChoice; return render(); }
    const rm = t.closest<HTMLElement>("[data-remove]")?.dataset.remove;
    if (rm) { if (s.mode === "taste") s.moodSeeds = s.moodSeeds.filter((x) => x !== rm); else s.mineSeeds = s.mineSeeds.filter((x) => x !== rm); return render(); }
    const add = t.closest<HTMLElement>("[data-add]")?.dataset.add;
    if (add) {
      runError = null;
      void addToLibrary(add, "search")
        .catch((error: unknown) => { runError = `The book could not be added: ${error instanceof Error ? error.message : String(error)}`; })
        .then(() => renderKeepingFocus());
      return;
    }
    const use = t.closest<HTMLElement>("[data-use]")?.dataset.use;
    if (use && s.mineSeeds.length < MAX_SEEDS) { s.mineSeeds = [...s.mineSeeds, use]; return render(); }
    if (t.closest("[data-action='find']")) { void findSeeds(); return; }
    if (t.closest("[data-action='reset']")) { s.moodSeeds = [...s.proposedSeeds]; return render(); }
    if (t.closest("[data-action='recommend']")) {
      const usesLlm = runUsesLlm(s.algo, state.provider);
      if (needsConsent(state.llm, state.consent, usesLlm)) {
        render();
        const dlg = main.querySelector<HTMLDialogElement>("#dlg-llm")!;
        dlg.onclose = () => {
          if (dlg.returnValue === "ok") { acceptConsent(); go("llm"); }
          else if (dlg.returnValue === "pixie") { s.algo = "pixie"; go("template"); }
        };
        dlg.showModal();
      } else go(usesLlm ? "llm" : "template");
    }
  };
  const renderKeepingFocus = (selector = "#pool-q") => {
    const input = main.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
    const focused = input !== null && document.activeElement === input;
    const start = input?.selectionStart ?? null;
    const end = input?.selectionEnd ?? null;
    render();
    const el = main.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector);
    if (el && focused) {
      el.focus();
      if (start !== null && end !== null) el.setSelectionRange(start, end);
    }
  };
  const searchCatalogue = async () => {
    const seq = ++searchSeq;
    const results = poolQuery.trim() ? await searchBooks(poolQuery, 6).catch(() => []) : [];
    if (seq !== searchSeq) return;
    found = results;
    renderKeepingFocus();
  };
  const scheduleSearch = debounce(() => { void searchCatalogue(); }, 200);
  main.oninput = (e) => {
    const t = e.target as HTMLElement;
    if (t.id === "mood") {
      s.phrase = (t as HTMLTextAreaElement).value;
      const stale = (s.moodSeeds.length > 0 || s.proposedSeeds.length > 0 || s.queryVector !== null || s.searchedPhrase !== "") && s.phrase.trim() !== s.searchedPhrase;
      if (stale) {
        clearTasteResult();
        runError = null;
        renderKeepingFocus("#mood");
      } else {
        const btn = main.querySelector<HTMLButtonElement>("[data-action='find']");
        if (btn) btn.disabled = !s.phrase.trim() || finding;
      }
    }
    if (t.id === "pool-q") { poolQuery = (t as HTMLInputElement).value; renderKeepingFocus(); scheduleSearch(); }
  };
  main.onkeydown = (e) => {
    const id = (e.target as HTMLElement).closest<HTMLElement>("[data-move]")?.dataset.move;
    if (!id || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
    e.preventDefault();
    const list = [...s.mineSeeds]; const i = list.indexOf(id); const j = i + (e.key === "ArrowUp" ? -1 : 1);
    if (j < 0 || j >= list.length) return;
    [list[i], list[j]] = [list[j], list[i]]; s.mineSeeds = list; render();
    main.querySelector<HTMLElement>(`[data-move="${id}"]`)?.focus();
  };
  render();
  const initialKeys = [...state.library, ...s.moodSeeds];
  if (initialKeys.length) void getBooks(initialKeys).then(render);
}
