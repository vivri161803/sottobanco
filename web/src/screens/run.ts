import { state } from "../app/state";
import { catalogueStatus } from "../app/catalogue";
import { GENRES, langLabel } from "../data/genres";
import { coverHTML } from "../lib/cover";
import { formatNum } from "../lib/weights";
import { esc, explanationHTML, claimHTML } from "../lib/explain";
import { getFallbackPixie, getPendingRun, getPixiePartner, getRun, getRunSession, getTogMemory, getTogPartner, getTogSteps, onTogSteps, type PendingRun } from "../app/runController";
import { runNotebookHTML } from "./togNotebook";
import { loadingAreaHTML, showsLoading } from "./runLoading";
import { savedStepViews, type TogStepView } from "../app/togSteps";
import type { GraphState } from "../lib/graph-state";
import { pathGraphState } from "../lib/graph-path";
import { togFallbackNotice } from "../lib/togNotice";
import { mountGraph } from "../lib/graph-sigma";
import { createRunGraph } from "./runGraph";
import { giveFeedback, userStore } from "../app/userState";
import type { FeedbackValue } from "../core/userStore";
import type { FeedbackAction } from "./feedbackActions";
import { getRunSaveStatus, judgementActionsForRun, saveWarningText } from "../app/runSaveStatus";
import { bookView, bridgeLabel, cacheBridgeLabels, getBooks, getBridgeLabels } from "../core/labels";
import { bridgeType } from "../core/snapshot";
import type { Recommendation, RunResult } from "../types";

function decodeRunId(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export function mountRun(main: HTMLElement, _params: URLSearchParams, rawRunId?: string) {
  const runId = rawRunId ? decodeRunId(rawRunId) : undefined;
  const result = runId ? getRun(runId) : undefined;
  const pending = result ? undefined : runId ? getPendingRun(runId) : undefined;
  if (showsLoading({ done: Boolean(result) }) && pending) return mountRunPending(main, pending);
  if (result) return mountRunResult(main, result);
  if (!runId) return mountRunEmpty(main);
  mountRunSaved(main, runId);
}

function mountRunSaved(main: HTMLElement, runId: string) {
  const route = location.hash;
  const current = () => main.isConnected && location.hash === route;

  function renderStatus(body: string) {
    main.className = "sb-main sb-main--narrow";
    main.innerHTML = `
      <header class="sb-screen-head"><span class="sc sb-eyebrow">Run</span><h1 class="t-h1">Opening run</h1></header>
      ${body}
      <footer class="colophon"><span class="sc">Colophon</span><span>Catalogue <span class="t-mono">${esc(catalogueStatus().version ?? "—")}</span></span></footer>`;
  }

  async function load() {
    renderStatus(`<p class="t-muted" role="status">Loading run…</p>`);
    try {
      const store = userStore();
      const result = await store.runResult(runId);
      if (!current()) return;
      if (!result) {
        mountRunEmpty(main);
        return;
      }
      const pathKeys = [...new Set(result.recommendations.flatMap((r) => r.paths.flatMap((p) => p.nodes)))];
      const existing = pathKeys.length ? await store.existingKeys(pathKeys) : new Set<string>();
      if (!current()) return;
      const togViews = savedStepViews(result);
      const bookKeys = [
        ...new Set([
          ...result.profile.seeds.map((s) => s.id),
          ...result.recommendations.map((r) => r.book.id),
          ...pathKeys.filter((k) => !bridgeType(k)),
          ...togBooks(togViews),
        ]),
      ];
      const bridgeKeys = [
        ...new Set([
          ...pathKeys.filter((k) => bridgeType(k) !== null),
          ...togViews.flatMap((v) => [...v.chosen, ...v.pruned]).filter((k) => bridgeType(k) !== null),
        ]),
      ];
      await Promise.allSettled([
        bookKeys.length ? getBooks(bookKeys) : Promise.resolve(),
        bridgeKeys.length ? getBridgeLabels(bridgeKeys) : Promise.resolve(),
      ]);
      if (!current()) return;
      mountRunResult(main, result, { exists: (key) => existing.has(key), preloaded: true, reopened: true });
    } catch (error) {
      if (!current()) return;
      const message = error instanceof Error ? error.message : String(error);
      renderStatus(
        `<div class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__body"><span class="sb-alert__title">This run could not be loaded.</span><span class="sb-alert__text">${esc(message)}</span><span><button type="button" class="sb-btn sb-btn--primary sb-btn--sm" data-action="retry"><span class="sb-icon sb-icon--replay"></span>Try again</button></span></span></div>`,
      );
    }
  }

  main.onclick = (e) => {
    const target = e.target as HTMLElement;
    if (target.closest("[data-action='retry']")) void load();
  };
  main.onkeydown = null;
  void load();
}

function mountRunEmpty(main: HTMLElement) {
  main.className = "sb-main sb-main--narrow";
  main.innerHTML = `
    <header class="sb-screen-head"><span class="sc sb-eyebrow">Run</span><h1 class="t-h1">This run is no longer open</h1></header>
    <div class="sb-empty">
      <span class="sb-icon sb-icon--64 sb-icon--replay sb-empty__glyph"></span>
      <h2 class="t-h3">This run is not open on this device</h2>
      <p class="t-muted">Runs stay in memory while this tab is open. After a reload, you can browse your past sessions or start a new one at the counter.</p>
      <div class="g-wrap">
        <a class="sb-btn sb-btn--primary" href="#/new">Go to the counter</a>
        <a class="sb-btn" href="#/history">Go to your sessions</a>
      </div>
    </div>
    <footer class="colophon"><span class="sc">Colophon</span><span>Catalogue <span class="t-mono">${esc(catalogueStatus().version ?? "—")}</span></span></footer>`;
  main.onclick = null;
  main.onkeydown = null;
}

const COUNT_WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

const listPhrase = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

function togBooks(views: TogStepView[]): string[] {
  const chosen = views.flatMap((v) => [...v.frontier, ...v.books]);
  const pruned = views.flatMap((v) => v.pruned);
  return [...new Set([...chosen, ...pruned])].filter((k) => !bridgeType(k));
}

function stepViewsOf(result: RunResult): TogStepView[] {
  const live = getTogSteps(result.run.id);
  if (live.length > 0) return live.map((v) => (v.pending ? { ...v, pending: false } : v));
  return savedStepViews(result);
}

const nodeLabel = (key: string) => (bridgeType(key) ? bridgeLabel(key) : bookView(key).title);

function commonCount(a: Recommendation[], b: Recommendation[]): number {
  const inB = new Set(b.map((r) => r.book.id));
  let count = 0;
  for (const rec of a) if (inB.has(rec.book.id)) count += 1;
  return count;
}

function bothTabsHTML(
  active: "pixie" | "tog",
  otherReady: boolean,
  compare?: { sessionId: string; common: number } | null,
): string {
  const compareTab = compare
    ? `<a class="sb-tab" role="tab" aria-selected="false" href="#/compare/${encodeURIComponent(compare.sessionId)}">Compare · ${compare.common} in common</a>`
    : `<button class="sb-tab" role="tab" aria-selected="false" disabled>Compare</button>`;
  return `<div class="sb-tabs" role="tablist" aria-label="Results">
    <button class="sb-tab" role="tab" aria-selected="${active === "pixie"}" data-tab="pixie"${active !== "pixie" && !otherReady ? " disabled" : ""}><span class="sb-icon sb-icon--pixie"></span>Pixie</button>
    <button class="sb-tab" role="tab" aria-selected="${active === "tog"}" data-tab="tog"${active !== "tog" && !otherReady ? " disabled" : ""}><span class="sb-icon sb-icon--tog"></span>ToG${active === "pixie" && !otherReady ? " · after Pixie" : ""}</button>
    ${compareTab}
  </div>`;
}

function mountRunResult(
  main: HTMLElement,
  result: RunResult,
  options: { exists?: (key: string) => boolean; preloaded?: boolean; reopened?: boolean } = {},
) {
  const fallbackPixie = result.run.algo === "tog" ? getFallbackPixie(result.run.id) : undefined;
  const notice = togFallbackNotice(result, fallbackPixie);
  const shown = notice && fallbackPixie ? fallbackPixie : result;
  const togPartner = result.run.algo === "pixie" ? getTogPartner(result.run.id) : undefined;
  const pixiePartnerId = result.run.algo === "tog" ? getPixiePartner(result.run.id) : undefined;
  const sessionId = getRunSession(result.run.id);
  const isBoth = Boolean(togPartner || pixiePartnerId);
  let togPartnerId: string | null = null;
  let togResult: RunResult | null = null;
  const togViews = result.run.algo === "tog" ? stepViewsOf(result) : [];
  let selected: number | null = shown.recommendations.length > 0 ? 1 : null;
  let claim: string | null = null;
  let feedbackBusy = false;
  let feedbackError: string | null = null;
  const date = result.run.started_at.slice(0, 10);
  cacheBridgeLabels(shown.recommendations.flatMap((r) => r.via));
  const titles = new Map<string, string>([
    ...shown.profile.seeds.map((s): [string, string] => [s.id, s.title]),
    ...shown.recommendations.map((r): [string, string] => [r.book.id, r.book.title]),
  ]);
  const seedTitle = (id: string) => titles.get(id) ?? id;
  const labelOf = (key: string) => (bridgeType(key) ? bridgeLabel(key) : titles.get(key) ?? bookView(key).title);
  const seedIds = shown.profile.seeds.map((s) => s.id);
  const recBooks = shown.recommendations.map((r) => r.book.id);
  const pathNodes = shown.recommendations.flatMap((r) => r.paths.flatMap((p) => p.nodes));
  const pathBooks = pathNodes.filter((k) => !bridgeType(k));
  const pathBridges = pathNodes.filter((k) => bridgeType(k) !== null);
  const stepBooks = togBooks(togViews);
  const stepBridges = togViews.flatMap((v) => [...v.chosen, ...v.pruned]).filter((k) => bridgeType(k) !== null);
  const graph = runGraph(main);
  const route = location.hash;
  const current = () => main.isConnected && location.hash === route;

  const graphState = (): GraphState => {
    const rec = shown.recommendations.find((r) => r.rank === selected) ?? null;
    return pathGraphState(rec, { seeds: seedIds, claim: rec ? claim : null, label: labelOf, exists: options.exists });
  };

  const feedbackHTML = (r: Recommendation) => {
    const key = r.book.id;
    const busy = feedbackBusy ? "disabled" : "";
    const markup: Record<FeedbackAction, string> = {
      like: `<button class="sb-btn sb-btn--sm" aria-pressed="false" data-like="${r.rank}" ${busy}><span class="sb-icon sb-icon--add-book"></span>I like it</button>`,
      "in-library": `<button class="sb-btn sb-btn--sm" aria-pressed="true" disabled><span class="sb-icon sb-icon--add-book"></span>In your library</button>`,
      exclude: `<button class="sb-btn sb-btn--sm sb-btn--quiet" data-exclude="${r.rank}" ${busy}><span class="sb-icon sb-icon--exclude-book"></span>Not for me</button>`,
      undo: `<span class="t-small t-muted">Not for me: it won't come back</span><button class="sb-btn sb-btn--sm sb-btn--quiet" data-undo="${r.rank}" ${busy}>Undo</button>`,
    };
    const actions = judgementActionsForRun(getRunSaveStatus(shown.run.id), { liked: state.liked.has(key), excluded: state.excluded.has(key) });
    if (!actions.length) return "";
    return `<span class="sb-rec__actions">${actions.map((action) => markup[action]).join("")}</span>`;
  };

  const sendFeedback = (rank: number, value: FeedbackValue) => {
    const rec = shown.recommendations.find((r) => r.rank === rank);
    if (!rec || feedbackBusy) return;
    feedbackBusy = true;
    feedbackError = null;
    void giveFeedback(`${shown.run.id}_${rec.rank}`, rec.book.id, value)
      .catch((error: unknown) => { feedbackError = `Your choice could not be saved: ${error instanceof Error ? error.message : String(error)}`; })
      .finally(() => { feedbackBusy = false; paintList(); });
    paintList();
  };

  const recHTML = (r: Recommendation) => {
    const isSel = selected === r.rank;
    const cover = { title: r.book.title, authors: r.book.authors, year: bookView(r.book.id).year, genre: r.book.genre };
    const why = listPhrase(r.seeds.map((s) => `<em>${esc(seedTitle(s.id))}</em>`));
    const claimsMarkup = r.claims
      .map((c) => {
        const path = r.paths.find((p) => p.id === c.path);
        return path ? `<button type="button" class="sb-note__ref" data-claim="${c.id}" aria-expanded="${claim === c.id}">${c.id.slice(1)}</button>${claimHTML(c, path, false)}` : "";
      })
      .join("");
    return `<li><article class="sb-rec" ${isSel ? 'aria-current="true"' : ""} data-rank="${r.rank}">
      <span class="sb-rec__rank">${r.rank}</span>${coverHTML(cover, "sm")}
      <button class="sb-rec__pick" data-pick="${r.rank}" aria-expanded="${isSel}">
        <span class="sb-rec__title">${esc(r.book.title)}</span>
        <span class="sb-rec__meta">${esc(r.book.authors.join(", "))} · ${GENRES[r.book.genre]?.label ?? GENRES.other.label}${r.book.languages.length ? ` · ${r.book.languages.map(langLabel).join(" · ")}` : ""}</span>
        <span class="sb-score" style="--v:${r.score}"><span class="sb-score__track"><span class="sb-score__fill"></span></span><span class="sb-score__value">${formatNum(r.score)}</span></span>
      </button>
      <p class="sb-note sb-rec__wide">${explanationHTML(r.explanation.text, isSel ? claim : null)}</p>
      ${isSel ? `<div class="sb-rec__more">
        ${r.book.blurb ? `<p class="t-small t-muted">${esc(r.book.blurb)}</p>` : ""}
        ${why ? `<span class="sb-rec__why">Because you picked ${why}</span>` : ""}
        ${claimsMarkup}
        <div class="g-between" style="align-items:center"><span class="sb-badge ${r.explanation.source === "llm" ? "sb-badge--llm" : "sb-badge--template"}">${r.explanation.source === "llm" ? "the bookseller's note · LLM" : "from the graph · template"}</span>${feedbackHTML(r)}</div>
        ${feedbackError ? `<span class="t-micro" role="alert">${esc(feedbackError)}</span>` : ""}
        ${r.explanation.fallback ? `<span class="t-micro t-faint">The bookseller's note didn't arrive: this one is built from the graph.</span>` : ""}
      </div>` : ""}
    </article></li>`;
  };

  const techHTML = () => {
    const trace = result.trace;
    const steps = trace.kind === "pixie"
      ? options.reopened
        ? "—"
        : `${trace.steps_total}${trace.early_stopped ? " (early stop)" : ""}`
      : String(trace.steps.length);
    const params = Object.entries(result.run.params).map(([k, v]) => `${k}=${v}`).join(" ");
    const llmCalls = `${result.run.llm.calls} ${result.run.llm.calls === 1 ? "call" : "calls"}`;
    const llmText = options.reopened
      ? "—"
      : result.run.algo === "tog"
        ? `${llmCalls}${result.run.llm.model ? ` · ${result.run.llm.model}` : ""}`
        : result.run.llm.used
          ? `${llmCalls} · notes only`
          : "none";
    const rows: [string, string][] = [["algo", result.run.algo], ["params", params], ["steps", steps], ["duration", `${Math.round(result.run.duration_ms)} ms`], ["LLM", llmText], ["catalogue", result.run.graph_version]];
    return `<details class="sb-tech"><summary class="sc">Technical details</summary><dl class="sb-tech__list">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl></details>`;
  };

  function render() {
    const recs = shown.recommendations;
    const isTog = result.run.algo === "tog";
    const badge = isBoth
      ? `<span class="sb-badge sb-badge--both"><span class="sb-icon sb-icon--16 sb-icon--pixie"></span><span class="sb-icon sb-icon--16 sb-icon--tog"></span>Both</span>`
      : isTog
        ? `<span class="sb-badge sb-badge--tog"><span class="sb-icon sb-icon--16 sb-icon--tog"></span>ToG</span>`
        : `<span class="sb-badge sb-badge--pixie"><span class="sb-icon sb-icon--16 sb-icon--pixie"></span>Pixie</span>`;
    const hasPixie = Boolean(pixiePartnerId && (getRun(pixiePartnerId) || getPendingRun(pixiePartnerId)));
    const pixieRun = result.run.algo === "pixie" ? result : pixiePartnerId ? getRun(pixiePartnerId) : undefined;
    const togRun = result.run.algo === "tog" ? result : togResult ?? (togPartnerId ? getRun(togPartnerId) : undefined);
    const compare = sessionId && pixieRun && togRun
      ? { sessionId, common: commonCount(pixieRun.recommendations, togRun.recommendations) }
      : null;
    const tabs = isBoth
      ? bothTabsHTML(result.run.algo, result.run.algo === "pixie" ? togPartnerId !== null : hasPixie, compare)
      : "";
    const belowGraph = runNotebookHTML(result.run.algo, togViews, labelOf, { memory: getTogMemory(result.run.id) });
    const listMeta = shown.run.algo === "tog"
      ? options.reopened
        ? `ToG · ${(shown.run.duration_ms / 1000).toFixed(1)} s`
        : `ToG · ${(shown.run.duration_ms / 1000).toFixed(1)} s · ${shown.run.llm.calls} LLM ${shown.run.llm.calls === 1 ? "call" : "calls"}`
      : `Pixie · ${formatNum(shown.run.duration_ms / 1000)} s · on this device`;
    const colophon = result.run.llm.used || isTog
      ? `Every note points to a real path in the graph — catalogue <span class="t-mono">${esc(result.run.graph_version)}</span>`
      : `Everything above runs on this device — catalogue <span class="t-mono">${esc(result.run.graph_version)}</span>`;
    const saveWarning = saveWarningText(getRunSaveStatus(shown.run.id));
    main.className = "sb-main";
    main.innerHTML = `
      <header class="sb-run-head">
        <div class="sb-run-head__top"><span class="sc sb-eyebrow">From my books · ${esc(date)}</span>${badge}</div>
        <div class="sb-seed-chips"><span class="t-small t-faint">Starting from</span>${result.profile.seeds.map((s) => `<span class="sb-seed-chip" style="--cover-bg:var(--g-other)"><span class="sb-seed-chip__swatch"></span><span class="serif">${esc(s.title)}</span><span class="t-micro t-mono t-faint">${formatNum(s.w)}</span></span>`).join("")}</div>
      </header>
      ${tabs}
      <div class="sb-run">
        ${graphPanelHTML(belowGraph)}
        <section class="sb-run__list" aria-labelledby="list-h">
          ${saveWarning ? `<div class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__body"><span class="sb-alert__title">${esc(saveWarning)}</span></span></div>` : ""}
          ${notice ? `<div class="sb-alert" role="status"><span class="sc sb-alert__tag">Fallback</span><span class="sb-alert__body"><span class="sb-alert__title">${esc(notice)}</span></span></div>` : ""}
          <div class="sb-list-head"><h2 id="list-h" class="t-h2">${recs.length === 1 ? "Here is one book for you." : recs.length ? `Here are ${COUNT_WORDS[recs.length] ?? recs.length} books for you.` : "I found no books for these starting books."}</h2><span class="t-micro t-faint">${listMeta}</span></div>
          <ol class="sb-recs">${recs.map(recHTML).join("")}</ol>
          ${techHTML()}
        </section>
      </div>
      <footer class="colophon"><span class="sc">Colophon</span><span>${colophon}</span></footer>`;
  }

  const paint = () => {
    const reopen = openDialogSelector(main);
    render();
    reopenDialog(main, reopen);
    graph.show(graphState());
  };

  const paintList = () => {
    if (!current()) return;
    const list = main.querySelector<HTMLElement>(".sb-recs");
    if (list) list.innerHTML = shown.recommendations.map(recHTML).join("");
  };

  main.onclick = (e) => {
    const t = e.target as HTMLElement;
    if (graph.zoom(t)) return;
    if (t.closest("a.sb-tab")) {
      graph.destroy();
      return;
    }
    const tab = t.closest<HTMLElement>("[data-tab]")?.dataset.tab;
    if (tab === "tog" && togPartnerId) {
      graph.destroy();
      location.hash = `#/run/${togPartnerId}?algo=both`;
      return;
    }
    if (tab === "pixie" && pixiePartnerId) {
      graph.destroy();
      location.hash = `#/run/${pixiePartnerId}?algo=both`;
      return;
    }
    if (openNotebookDialog(main, t)) return;
    const like = t.closest<HTMLElement>("[data-like]")?.dataset.like;
    if (like) {
      sendFeedback(Number(like), "like");
      return;
    }
    const exclude = t.closest<HTMLElement>("[data-exclude]")?.dataset.exclude;
    if (exclude) {
      sendFeedback(Number(exclude), "dislike");
      return;
    }
    const undo = t.closest<HTMLElement>("[data-undo]")?.dataset.undo;
    if (undo) {
      sendFeedback(Number(undo), "undo");
      return;
    }
    const claimBtn = t.closest<HTMLElement>("[data-claim]");
    if (claimBtn?.dataset.claim) {
      const ref = claimBtn.dataset.claim;
      const rankAttr = claimBtn.closest<HTMLElement>("[data-rank]")?.dataset.rank;
      const rank = rankAttr ? Number(rankAttr) : selected;
      if (rank !== null && rank !== selected) {
        selected = rank;
        claim = ref;
        graph.resetView();
      } else {
        claim = claim === ref ? null : ref;
      }
      paint();
      return;
    }
    const pick = t.closest<HTMLElement>("[data-pick]")?.dataset.pick;
    if (pick) {
      const n = Number(pick);
      selected = selected === n ? null : n;
      claim = null;
      graph.resetView();
      paint();
    }
  };
  main.onkeydown = null;
  if (togPartner) {
    void togPartner.then((p) => {
      togPartnerId = p.id;
      togResult = getRun(p.id) ?? null;
      if (current()) paint();
      if (!togResult) {
        void p.result.then((r) => {
          togResult = r;
          if (current()) paint();
        }, () => undefined);
      }
    }, () => undefined);
  }
  paint();
  if (!options.preloaded) {
    void Promise.allSettled([
      getBooks([...seedIds, ...recBooks, ...pathBooks, ...stepBooks]),
      getBridgeLabels([...pathBridges, ...stepBridges]),
    ]).then(() => {
      if (current()) paint();
    });
  }
}

function openDialogSelector(main: HTMLElement): string | null {
  const open = main.querySelector<HTMLDialogElement>("dialog[open]");
  if (!open) return null;
  if (open.hasAttribute("data-memory-dialog")) return "dialog[data-memory-dialog]";
  const step = open.getAttribute("data-step-dialog");
  return step ? `dialog[data-step-dialog="${step}"]` : null;
}

function reopenDialog(main: HTMLElement, selector: string | null) {
  if (!selector) return;
  main.querySelector<HTMLDialogElement>(selector)?.showModal();
}

function openNotebookDialog(main: HTMLElement, target: HTMLElement): boolean {
  if (target.closest("[data-memory-info]")) {
    main.querySelector<HTMLDialogElement>("dialog[data-memory-dialog]")?.showModal();
    return true;
  }
  const step = target.closest<HTMLElement>("[data-step-open]")?.dataset.stepOpen;
  if (step) {
    main.querySelector<HTMLDialogElement>(`dialog[data-step-dialog="${step}"]`)?.showModal();
    return true;
  }
  return false;
}

const graphPanelHTML = (belowGraph = "") => `<section class="sb-run__graph" aria-label="Graph of your books">
  <div class="sb-graph">
    <div class="sb-graph__canvas"></div>
    <div class="sb-graph__zoom"><button data-zoom="in" aria-label="Zoom in">+</button><button data-zoom="out" aria-label="Zoom out">−</button><button data-zoom="reset" aria-label="Reset view">⤢</button></div>
    <div class="sb-graph__key" aria-hidden="true"><span><span class="sb-kind sb-kind--author"></span>author</span><span><span class="sb-kind sb-kind--subject"></span>subject</span><span><span class="sb-kind sb-kind--list"></span>list</span></div>
  </div>
  ${belowGraph}
</section>`;

const pendingGraphHTML = (areaHTML: string, belowGraph = "") => `<section class="sb-run__graph" aria-label="Graph of your books">
  <div class="sb-graph">
    ${areaHTML}
  </div>
  ${belowGraph}
</section>`;

const prefersReducedMotion = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;

function runGraph(main: HTMLElement) {
  return createRunGraph({
    mountGraph,
    findCanvas: () => main.querySelector<HTMLElement>(".sb-graph__canvas"),
    onLeave: (leave) => {
      window.addEventListener("hashchange", leave);
      return () => window.removeEventListener("hashchange", leave);
    },
  });
}

function mountRunPending(main: HTMLElement, pending: PendingRun) {
  const seedIds = pending.input.seeds.map((s) => s.id);
  const togPartner = pending.algo === "pixie" ? getTogPartner(pending.id) : undefined;
  const pixiePartnerId = pending.algo === "tog" ? getPixiePartner(pending.id) : undefined;
  const isBoth = Boolean(togPartner || pixiePartnerId);
  let togPartnerId: string | null = null;
  const route = location.hash;
  let active = true;
  const current = () => active && location.hash === route;
  let failure: string | null = null;
  const seenBooks = new Set<string>(seedIds);
  const views = () => (pending.algo === "tog" ? getTogSteps(pending.id) : []);
  const fetchStepBooks = (list: TogStepView[]) => {
    const fresh = togBooks(list).filter((k) => !seenBooks.has(k));
    if (fresh.length === 0) return;
    for (const k of fresh) seenBooks.add(k);
    void getBooks(fresh).then(() => {
      if (current()) updateTogView();
    }, () => undefined);
  };
  const updateTogView = () => {
    const list = views();
    fetchStepBooks(list);
    const slot = main.querySelector<HTMLElement>(".sb-notebook-slot");
    if (!slot) return;
    const reopen = openDialogSelector(slot);
    slot.innerHTML = runNotebookHTML(pending.algo, list, nodeLabel, { memory: getTogMemory(pending.id) ?? "" });
    reopenDialog(slot, reopen);
  };
  const paint = () => {
    if (!current()) return;
    const list = views();
    if (pending.algo === "tog") fetchStepBooks(list);
    const hasPixie = Boolean(pixiePartnerId && (getRun(pixiePartnerId) || getPendingRun(pixiePartnerId)));
    const tabs = isBoth
      ? bothTabsHTML(pending.algo, pending.algo === "pixie" ? togPartnerId !== null : hasPixie)
      : "";
    const belowGraph = pending.algo === "tog" ? `<div class="sb-notebook-slot">${runNotebookHTML(pending.algo, list, nodeLabel, { memory: getTogMemory(pending.id) ?? "" })}</div>` : "";
    const loadingHTML = loadingAreaHTML({
      state: failure ? "failed" : "running",
      reducedMotion: prefersReducedMotion(),
      base: import.meta.env.BASE_URL,
    });
    const heading = failure
      ? "The run did not finish."
      : pending.algo === "tog"
        ? "The bookseller is reasoning over the graph…"
        : "Walking the graph from your books…";
    const reopen = openDialogSelector(main);
    main.className = "sb-main";
    main.innerHTML = `
      ${tabs}
      <div class="sb-run">
        ${pendingGraphHTML(loadingHTML, belowGraph)}
        <section class="sb-run__list" aria-live="polite">
          <h2 class="t-h2">${heading}</h2>
          ${failure ? `<p class="sb-alert sb-alert--error">${esc(failure)}</p>` : `<p class="t-small t-muted">${seedIds.map((id) => `<em>${esc(bookView(id).title)}</em>`).join(", ")}</p>`}
        </section>
      </div>`;
    reopenDialog(main, reopen);
  };
  const unsubscribe = pending.algo === "tog"
    ? onTogSteps((id) => {
        if (!current()) {
          unsubscribe?.();
          return;
        }
        if (id === pending.id) updateTogView();
      })
    : null;
  main.onclick = (e) => {
    const t = e.target as HTMLElement;
    if (openNotebookDialog(main, t)) return;
    const tab = t.closest<HTMLElement>("[data-tab]")?.dataset.tab;
    if (tab === "tog" && togPartnerId) {
      active = false;
      unsubscribe?.();
      location.hash = `#/run/${togPartnerId}?algo=both`;
      return;
    }
    if (tab === "pixie" && pixiePartnerId) {
      active = false;
      unsubscribe?.();
      location.hash = `#/run/${pixiePartnerId}?algo=both`;
    }
  };
  if (togPartner) {
    void togPartner.then((p) => {
      togPartnerId = p.id;
      paint();
    }, () => undefined);
  }
  paint();
  pending.result.then(
    (result) => {
      unsubscribe?.();
      if (!current()) return;
      active = false;
      mountRunResult(main, result);
    },
    (error: unknown) => {
      unsubscribe?.();
      failure = error instanceof Error ? error.message : String(error);
      paint();
    },
  );
}
