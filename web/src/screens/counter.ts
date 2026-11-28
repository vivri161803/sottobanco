// New session — "the counter": by mood or from my books, then pick an algorithm.
import { state, hasLLM, type AlgoChoice } from "../app/state";
import { bookById, authorName } from "../data/mock";
import { bookView, getBooks, searchBooks, type BookView } from "../core/labels";
import { addToLibrary, userStore } from "../app/userState";
import { debounce } from "../lib/debounce";
import { buildSessionInput } from "../core/session";
import { startPixie } from "../app/runController";
import { catalogueStatus } from "../app/catalogue";
import { coverHTML } from "../lib/cover";
import { seedWeights, formatNum, MIN_SEEDS, MAX_SEEDS } from "../lib/weights";
import { esc } from "../lib/explain";

const ALGOS: { id: AlgoChoice; name: string; desc: string; meta: string; icons: string[] }[] = [
  { id: "pixie", name: "Pixie", desc: "Explores the catalogue by affinity. Fast, all on your device.", meta: "under a second · nothing leaves", icons: ["pixie"] },
  { id: "tog", name: "ToG", desc: "An artificial bookseller reasons over the connections. Slower, uses the LLM.", meta: "about 10 seconds · uses the LLM", icons: ["tog"] },
  { id: "both", name: "Both", desc: "Compare the two on the same books.", meta: "about 10 seconds · uses the LLM", icons: ["pixie", "tog"] },
];
const WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const authors = (id: string) => bookById(id).authors.map(authorName).join(", ");
const libraryAuthors = (id: string) => bookView(id).authors.join(", ");

export function mountCounter(main: HTMLElement) {
  const s = state.counter;
  const hasKey = hasLLM();
  if (!hasKey && s.algo !== "pixie") s.algo = "pixie";
  const seeds = () => (s.mode === "mood" ? s.moodSeeds : s.mineSeeds);
  let running = false;
  let runError: string | null = null;
  let poolQuery = "";
  let found: BookView[] = [];
  let searchSeq = 0;
  s.mineSeeds = s.mineSeeds.filter((id) => state.library.includes(id));
  if (!s.mineSeeds.length) s.mineSeeds = state.library.slice(0, 3);

  function render() {
    const list = seeds(); const w = seedWeights(list.length);
    const needsLLM = s.algo !== "pixie";
    main.className = "sb-main sb-main--narrow";
    main.innerHTML = `
      <header class="sb-screen-head"><span class="sc sb-eyebrow">New session</span><h1 class="t-h1">What shall we look for today?</h1></header>
      <div class="sb-tabs" role="tablist" aria-label="How to start">
        <button class="sb-tab sb-tab--serif" role="tab" aria-selected="${s.mode === "mood"}" data-mode="mood">By mood</button>
        <button class="sb-tab sb-tab--serif" role="tab" aria-selected="${s.mode === "mine"}" data-mode="mine">From my books</button>
      </div>
      ${s.mode === "mood" ? moodHTML(list, w) : mineHTML(list, w)}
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
        <span class="t-muted">${list.length} starting books · ${ALGOS.find((a) => a.id === s.algo)!.name} · ${needsLLM ? "the LLM will see titles and paths, not your profile" : "everything on this device"}</span>
        <button class="sb-btn sb-btn--primary sb-btn--lg" data-action="recommend" ${list.length < MIN_SEEDS || running ? "disabled" : ""}>${running ? "Recommending…" : "Recommend"}</button>
      </div>
      ${runError ? `<p class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__text">${esc(runError)}</span></p>` : ""}
      <footer class="colophon"><span class="sc">Colophon</span><span>Everything above runs on this device — catalogue <span class="t-mono">ol-2025-2026-v1</span></span></footer>
      ${dialogHTML()}`;
  }

  function moodHTML(list: string[], w: number[]) {
    return `<section class="g-section">
      <div class="sb-field">
        <label class="sb-field__label" for="mood">Tell me in a sentence, even a vague one</label>
        <div class="sb-mood"><textarea id="mood" rows="2" placeholder="What do you feel like reading?">${esc(s.phrase)}</textarea>
        <button class="sb-btn" data-action="find">Find starting books</button></div>
        <span class="t-small t-faint g-inline"><span class="sb-icon sb-icon--16 sb-icon--on-device"></span>Your sentence stays on this device: the search runs here.</span>
      </div>
      <div class="g-between"><h2 class="t-h3" style="font-size:1.5rem">I'd start from these ${WORDS[list.length] ?? list.length}</h2><span class="t-small t-faint">The first one counts most · weights ${w.map((x) => formatNum(x)).join(" · ")}</span></div>
      <div class="sb-seed-grid">${list.map((id, i) => `
        <div class="sb-seed"><div class="sb-seed__head">${coverHTML(bookById(id), "md")}<span class="sb-seed__pos">${i + 1}</span></div>
          <span class="sb-seed__title">${esc(bookById(id).title)}</span><span class="sb-seed__author">${esc(authors(id))}</span>
          <div class="sb-score sb-score--accent" style="--v:${w[i] / w[0]}"><span class="sb-score__track"><span class="sb-score__fill"></span></span><span class="sb-score__value">${formatNum(w[i])}</span></div>
          <button class="sb-btn sb-btn--sm sb-btn--quiet" data-remove="${id}" aria-label="Remove ${esc(bookById(id).title)}">Remove</button></div>`).join("")}</div>
      ${list.length < MIN_SEEDS ? `<p class="sb-alert sb-alert--error" role="status"><span class="sb-alert__text" style="color:var(--accent-strong)">I need at least 3 starting books. <button class="sb-link-btn" data-action="reset">Bring back the suggested ones</button></span></p>` : ""}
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
        <ul class="sb-pool">${pool.map((id) => `<li>${coverHTML(bookView(id), "sm")}<span><span class="serif" style="font-weight:500">${esc(bookView(id).title)}</span><br><span class="t-micro t-muted">${esc(libraryAuthors(id))}</span></span>
          <button class="sb-btn sb-btn--sm sb-btn--quiet" data-use="${id}" ${list.length >= MAX_SEEDS ? "disabled" : ""}><span class="sb-icon sb-icon--16 sb-icon--add-book"></span>Use</button></li>`).join("")}</ul>
        ${extra.length ? `<h3 class="t-small t-muted">From the catalogue</h3><ul class="sb-pool" aria-label="From the catalogue">${extra.map((b) => `<li>${coverHTML(b, "sm")}<span><span class="serif" style="font-weight:500">${esc(b.title)}</span><br><span class="t-micro t-muted">${esc(b.authors.join(", "))}</span></span>
          <button class="sb-btn sb-btn--sm sb-btn--quiet" data-add="${esc(b.id)}" aria-label="Add ${esc(b.title)} to your library"><span class="sb-icon sb-icon--16 sb-icon--add-book"></span>Add</button></li>`).join("")}</ul>` : ""}
      </div>
      <div class="g-col">
        <div class="g-between"><h2 class="t-h3" style="font-size:1.5rem">Starting books, in order</h2><span class="t-small t-faint">${list.length} of 3–10 · drag or use arrow keys</span></div>
        <ol class="sb-seed-list">${list.map((id, i) => `<li class="sb-seed-row sb-seed-row--wide">
          <button class="sb-seed-row__handle" data-move="${id}" aria-label="Move ${esc(bookView(id).title)}, position ${i + 1}. Use arrow keys."><svg width="10" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="2" cy="2" r="1.5"/><circle cx="8" cy="2" r="1.5"/><circle cx="2" cy="8" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="2" cy="14" r="1.5"/><circle cx="8" cy="14" r="1.5"/></g></svg></button>
          <span class="serif" style="color:var(--accent);font-size:18px">${i + 1}</span>${coverHTML(bookView(id), "sm")}
          <span><span class="serif" style="font-weight:500">${esc(bookView(id).title)}</span><br><span class="t-micro t-muted">${esc(libraryAuthors(id))}</span></span>
          <span class="sb-score sb-score--accent" style="--v:${w[i] / w[0]}"><span class="sb-score__track"><span class="sb-score__fill"></span></span><span class="sb-score__value">${formatNum(w[i])}</span></span>
          <button class="sb-link-btn" style="color:var(--ink-2)" data-remove="${id}">Remove</button></li>`).join("")}</ol>
      </div>
    </section>`;
  }

  function dialogHTML() {
    return `<dialog class="sb-dialog" id="dlg-llm" aria-labelledby="dlg-llm-t">
      <form method="dialog" class="sb-dialog__body">
        <span class="sb-dialog__eyebrow g-inline"><span class="sb-icon sb-icon--outbound"></span><span class="sc">First call to the bookseller</span></span>
        <h2 id="dlg-llm-t" class="t-h2">To reason, ToG sends a few things to OpenRouter</h2>
        <table class="sb-outflow"><tbody>
          <tr><th scope="row">Leaves</th><td>your sentence, the titles of your starting books, the paths in the graph, title and short description of the candidates</td></tr>
          <tr><th scope="row">Stays here</th><td>your full profile, your history, your library, the books you excluded</td></tr>
        </tbody></table>
        <p class="t-small t-muted">I'll only ask this once. You can change your mind in Settings › Privacy.</p>
        <div class="sb-dialog__actions"><button class="sb-btn" value="pixie" autofocus><span class="sb-icon sb-icon--pixie"></span>Use Pixie only</button><button class="sb-btn sb-btn--primary" value="ok">Continue</button></div>
      </form>
    </dialog>`;
  }

  const runFromMyBooks = async () => {
    running = true; runError = null; render();
    try {
      const input = buildSessionInput({
        mode: "seeds", seeds: s.mineSeeds, languages: [...state.languages], language_mode: state.languagesStrict ? "hard" : "soft",
        genres: [...state.genres], exclude: await userStore().exclusions(), graph_version: catalogueStatus().version ?? "",
        titles: Object.fromEntries(s.mineSeeds.map((id) => [id, bookView(id).title])),
      });
      const started = startPixie(input);
      location.hash = `#/run/${started.id}?algo=pixie`;
    } catch (error) {
      running = false; runError = error instanceof Error ? error.message : String(error); render();
    }
  };
  const go = () => {
    if (s.mode === "mine") { void runFromMyBooks(); return; }
    location.hash = `#/run/a?algo=${s.algo}`;
  };

  main.onclick = (e) => {
    const t = e.target as HTMLElement;
    const mode = t.closest<HTMLElement>("[data-mode]")?.dataset.mode;
    if (mode) { s.mode = mode as typeof s.mode; return render(); }
    const algo = t.closest<HTMLElement>("[data-algo]");
    if (algo && algo.getAttribute("aria-disabled") !== "true") { s.algo = algo.dataset.algo as AlgoChoice; return render(); }
    const rm = t.closest<HTMLElement>("[data-remove]")?.dataset.remove;
    if (rm) { if (s.mode === "mood") s.moodSeeds = s.moodSeeds.filter((x) => x !== rm); else s.mineSeeds = s.mineSeeds.filter((x) => x !== rm); return render(); }
    const add = t.closest<HTMLElement>("[data-add]")?.dataset.add;
    if (add) {
      runError = null;
      void addToLibrary(add, "search")
        .catch((error: unknown) => { runError = `The book could not be added: ${error instanceof Error ? error.message : String(error)}`; })
        .then(renderKeepingFocus);
      return;
    }
    const use = t.closest<HTMLElement>("[data-use]")?.dataset.use;
    if (use && s.mineSeeds.length < MAX_SEEDS) { s.mineSeeds = [...s.mineSeeds, use]; return render(); }
    if (t.closest("[data-action='reset']")) { s.moodSeeds = ["OL1013W", "OL1001W", "OL1004W", "OL1024W", "OL1009W"]; return render(); }
    if (t.closest("[data-action='recommend']")) {
      if (s.mode === "mine") return go();
      if (s.algo !== "pixie" && !state.llmConsented && state.provider === "openrouter") {
        const dlg = main.querySelector<HTMLDialogElement>("#dlg-llm")!;
        dlg.onclose = () => {
          if (dlg.returnValue === "ok") { state.llmConsented = true; go(); }
          else if (dlg.returnValue === "pixie") { s.algo = "pixie"; go(); }
        };
        dlg.showModal();
      } else go();
    }
  };
  const renderKeepingFocus = () => {
    const input = main.querySelector<HTMLInputElement>("#pool-q");
    const focused = input !== null && document.activeElement === input;
    const pos = input?.selectionStart ?? null;
    render();
    const el = main.querySelector<HTMLInputElement>("#pool-q");
    if (el && focused) { el.focus(); el.setSelectionRange(pos, pos); }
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
    if (t.id === "mood") s.phrase = (t as HTMLTextAreaElement).value;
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
  if (state.library.length) void getBooks(state.library).then(render);
}
