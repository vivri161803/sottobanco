// Run and results: graph on the left (~55%), the ten books on the right, notebook under the graph for ToG.
import { state } from "../app/state";
import { catalogueStatus } from "../app/catalogue";
import { AUTHORS, bookById, authorName, SESSION_A } from "../data/mock";
import { GENRES, langLabel } from "../data/genres";
import { PIXIE_A, TOG_A, TOG_STEPS_A, RUN_A, SEEDS_A, type MockClaim, type MockRec } from "../data/session-a";
import { coverHTML } from "../lib/cover";
import { formatNum } from "../lib/weights";
import { esc, explanationHTML, claimHTML, type NodeNames } from "../lib/explain";
import { runGraphSVG } from "../lib/graph-svg";
import { getFallbackPixie, getPendingRun, getPixiePartner, getRun, getRunVisits, getTogPartner, getTogSteps, graphNeighborhood, onTogSteps, type PendingRun } from "../app/runController";
import { togNotebookHTML } from "./togNotebook";
import type { TogStepView } from "../app/togSteps";
import type { TogGraphState } from "../lib/graph-state";
import { togFallbackNotice } from "../lib/togNotice";
import { mountGraph, type CameraView, type GraphHandle } from "../lib/graph-sigma";
import { giveFeedback, restoreExcluded } from "../app/userState";
import { buildGraphState } from "../lib/graph-state";
import { replayDuration } from "../lib/graph-style";
import { finalReplayState, replayFrame, type ReplayHeat } from "../core/vizEvents";
import type { NeighborhoodEdge, NeighborhoodNode } from "../core/neighborhood";
import { bookView, bridgeLabel, cacheBridgeLabels, getBooks } from "../core/labels";
import { bridgeType } from "../core/snapshot";
import type { Claim, Path, Recommendation, RunResult } from "../types";

type Tab = "pixie" | "tog";
const KIND_GLYPH = { author: "sb-kind--author", subject: "sb-kind--subject", list: "sb-kind--list" } as const;

export function mountRun(main: HTMLElement, params: URLSearchParams, runId?: string) {
  const result = runId ? getRun(runId) : undefined;
  if (result) return mountRunResult(main, result);
  const pending = runId ? getPendingRun(runId) : undefined;
  if (pending) return mountRunResult(main, null, pending);
  const algo = (params.get("algo") ?? "both") as "pixie" | "tog" | "both";
  const ui = { tab: (algo === "tog" || (algo === "both" && params.get("tab") === "tog") ? "tog" : "pixie") as Tab, sel: 1 as number | null, claim: "c1" as string | null, openStep: 2 };
  const recsFor = (t: Tab): MockRec[] => (t === "pixie" ? PIXIE_A : TOG_A);

  function render() {
    const recs = recsFor(ui.tab);
    main.className = "sb-main";
    main.innerHTML = `
      <header class="sb-run-head">
        <div class="sb-run-head__top"><span class="sc sb-eyebrow">By mood · ${RUN_A.date}</span>${algoBadge()}</div>
        <h1 class="sb-quote">“${esc(SESSION_A.phrase)}”</h1>
        <div class="sb-seed-chips"><span class="t-small t-faint">Starting from</span>${SEEDS_A.map((s) => `<span class="sb-seed-chip" style="--cover-bg:var(--g-${bookById(s.id).genre})"><span class="sb-seed-chip__swatch"></span><span class="serif">${esc(bookById(s.id).title)}</span><span class="t-micro t-mono t-faint">${formatNum(s.w)}</span></span>`).join("")}</div>
      </header>
      ${tabsHTML()}
      <div class="sb-run">
        <details class="sb-run__graph sb-fold" aria-label="Graph" ${matchMedia("(max-width: 720px)").matches ? "" : "open"}>
          <summary class="sb-fold__summary"><span class="g-inline">${ui.tab === "pixie" ? '<span class="sb-icon sb-icon--pixie"></span>' : '<span class="sb-icon sb-icon--tog"></span>'}Graph${ui.tab === "tog" ? " and notebook" : ""}</span><span class="t-micro t-faint">tap to show</span></summary>
          <div class="sb-graph">
            <div class="sb-graph__canvas">${runGraphSVG({ algo: ui.tab, seeds: SEEDS_A.map((s) => s.id), recs, selected: ui.sel, claim: ui.claim,
              chosen: TOG_STEPS_A.flatMap((st) => st.chosen.map((c) => c.id)), pruned: ["subject:isole", "subject:cucina"] })}</div>
            <div class="sb-graph__zoom"><button aria-label="Zoom in">+</button><button aria-label="Zoom out">−</button><button aria-label="Reset view">⤢</button></div>
            <div class="sb-graph__key" aria-hidden="true"><span><svg width="12" height="12"><circle cx="6" cy="6" r="4.5" fill="#FBF8F1" stroke="#A3432B" stroke-width="2"/></svg>your book</span><span><span class="sb-kind sb-kind--author"></span>author</span><span><span class="sb-kind sb-kind--subject"></span>subject</span><span><span class="sb-kind sb-kind--list"></span>list</span></div>
          </div>
          ${ui.tab === "pixie" ? replayHTML() : notebookHTML()}
        </details>
        <section class="sb-run__list" aria-labelledby="list-h">
          <div class="sb-list-head"><h2 id="list-h" class="t-h2">Here are ten books for you.</h2><span class="t-micro t-faint">${ui.tab === "pixie" ? `Pixie · ${formatNum(RUN_A.pixie.durationMs / 1000)} s · on this device` : `ToG · ${(RUN_A.tog.durationMs / 1000).toFixed(1)} s · ${RUN_A.tog.llmCalls} LLM calls`}</span></div>
          <ol class="sb-recs">${recs.map(recHTML).join("")}</ol>
          ${techHTML()}
        </section>
      </div>
      <footer class="colophon"><span class="sc">Colophon</span><span>Every note points to a real path in the graph — catalogue <span class="t-mono">${esc(catalogueStatus().version ?? "—")}</span></span></footer>`;
  }

  const algoBadge = () => algo === "both"
    ? `<span class="sb-badge sb-badge--both"><span class="sb-icon sb-icon--16 sb-icon--pixie"></span><span class="sb-icon sb-icon--16 sb-icon--tog"></span>Both</span>`
    : `<span class="sb-badge sb-badge--${algo}"><span class="sb-icon sb-icon--16 sb-icon--${algo}"></span>${algo === "pixie" ? "Pixie" : "ToG"}</span>`;

  function tabsHTML() {
    if (algo !== "both") return "";
    const common = PIXIE_A.filter((p) => TOG_A.some((t) => t.book === p.book)).length;
    return `<div class="sb-tabs" role="tablist" aria-label="Results">
      <button class="sb-tab" role="tab" aria-selected="${ui.tab === "pixie"}" data-tab="pixie"><span class="sb-icon sb-icon--pixie"></span>Pixie</button>
      <button class="sb-tab" role="tab" aria-selected="${ui.tab === "tog"}" data-tab="tog"><span class="sb-icon sb-icon--tog"></span>ToG</button>
      <a class="sb-tab" role="tab" aria-selected="false" href="#/compare/a">Compare · ${common} in common</a>
    </div>`;
  }

  const replayHTML = () => `
    <div class="sb-replay" style="--p:1"><span class="g-inline t-faint"><span class="sb-icon sb-icon--pixie"></span><span class="sc">Pixie replay</span></span>
      <span class="sb-replay__track" role="progressbar" aria-label="Replay progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="100"><span class="sb-replay__fill"></span></span>
      <span class="sb-replay__time">4 s / 4 s</span><button class="sb-btn sb-btn--sm sb-btn--quiet" data-action="replay"><span class="sb-icon sb-icon--replay"></span>Replay</button></div>
    <p class="t-micro t-faint">The walk took ${formatNum(RUN_A.pixie.durationMs / 1000)} s over ${RUN_A.pixie.steps.toLocaleString("en")} steps; it's replayed slowly so you can watch the nodes warm up from your books.</p>`;

  function notebookHTML() {
    return `<div class="sb-notebook"><h2 class="t-h3 g-inline"><span class="sb-icon sb-icon--24 sb-icon--tog"></span>The bookseller's notebook</h2>
      ${TOG_STEPS_A.map((st) => { const open = ui.openStep === st.i; return `
        <div class="sb-step ${open ? "sb-step--active" : ""}">
          <button class="sb-step__head" aria-expanded="${open}" data-step="${st.i}"><span class="sb-step__title"><span class="sc">Step ${st.i} of 2</span><span class="sb-step__name">${st.title}</span></span><span class="sb-step__sum">${st.chosen.length} bridges · ${st.seconds} s${open ? "" : " · reopen"}</span></button>
          ${open ? `<div class="sb-step__body"><span class="sc t-faint">Chosen bridges</span>
            <div class="sb-bridges">${st.chosen.map((b) => `<span class="sb-kind ${KIND_GLYPH[b.kind]}"></span><span><strong>${esc(b.label)}</strong> — <em>${esc(b.why)}</em></span><span class="sb-bridges__score">${formatNum(b.score)}</span>`).join("")}</div>
            <div class="sb-pruned"><span class="sc">Set aside</span>${st.pruned.map((p) => `<s>${esc(p.label)} ${formatNum(p.score)}</s>`).join("")}</div>
            <span class="t-small t-muted">${st.entered} books entered the pool.</span>
            <details class="sb-cypher"><summary>Cypher query run</summary><pre>${esc(st.cypher)}</pre></details></div>` : ""}
        </div>`; }).join("")}
      <p class="t-micro t-faint">Reopening a step takes the graph back to that moment. ${RUN_A.tog.llmCalls} LLM calls · ${(RUN_A.tog.durationMs / 1000).toFixed(1)} s.</p></div>`;
  }

  function recHTML(r: MockRec) {
    const b = bookById(r.book); const isSel = ui.sel === r.rank; const liked = state.liked.has(r.book);
    if (state.excluded.has(r.book)) return `<li><article class="sb-rec" data-rank="${r.rank}" style="opacity:.7"><span class="sb-rec__rank">${r.rank}</span>${coverHTML(b, "sm")}
      <div class="sb-rec__main"><span class="sb-rec__title"><s>${esc(b.title)}</s></span><span class="t-small t-muted">Not for you: I won't suggest it again.</span></div>
      <div class="sb-rec__foot"><button class="sb-link-btn" data-undo-exclude="${r.book}">Undo</button></div></article></li>`;
    const why = [...new Set(r.claims.map((c) => bookById(c.seed).title))].map((t) => `<em>${esc(t)}</em>`).join(" and ");
    return `<li><article class="sb-rec" ${isSel ? 'aria-current="true"' : ""} data-rank="${r.rank}">
      <span class="sb-rec__rank">${r.rank}</span>${coverHTML(b, "sm")}
      <button class="sb-rec__pick" data-pick="${r.rank}" aria-expanded="${isSel}">
        <span class="sb-rec__title">${esc(b.title)}</span>
        <span class="sb-rec__meta">${esc(b.authors.map(authorName).join(", "))} · ${GENRES[b.genre].label} · ${b.languages.map(langLabel).join(" · ")}</span>
        <span class="sb-score" style="--v:${r.score}"><span class="sb-score__track"><span class="sb-score__fill"></span></span><span class="sb-score__value">${formatNum(r.score)}</span></span>
      </button>
      <p class="sb-note sb-rec__wide">${explanationHTML(r.explanation.text, isSel ? ui.claim : null)}</p>
      ${isSel ? `<div class="sb-rec__more">
        <p class="t-small t-muted">${esc(b.blurb)}</p>
        <span class="sb-rec__why">Because you picked ${why}</span>
        ${r.claims.map((c) => {
          const [claim, path] = mockClaimToPath(c, r.book);
          return claimHTML(claim, path, ui.claim !== c.id, MOCK_NAMES);
        }).join("")}
        <div class="g-between" style="align-items:center">
          <span class="sb-badge ${r.explanation.source === "llm" ? "sb-badge--llm" : "sb-badge--template"}">${r.explanation.source === "llm" ? "the bookseller's note · LLM" : "from the graph · template"}</span>
          <span class="sb-rec__actions">
            <button class="sb-btn sb-btn--sm" aria-pressed="${liked}" data-like="${r.book}"><span class="sb-icon sb-icon--add-book"></span>${liked ? "In your library" : "I like it"}</button>
            <button class="sb-btn sb-btn--sm sb-btn--quiet" data-exclude="${r.book}"><span class="sb-icon sb-icon--exclude-book"></span>Not for me</button>
          </span>
        </div>
        ${r.explanation.fallback ? `<span class="t-micro t-faint">The bookseller's note didn't match the graph: this one is built from the graph.</span>` : ""}
      </div>` : ""}
    </article></li>`;
  }

  function techHTML() {
    const version = catalogueStatus().version ?? "—";
    const rows = ui.tab === "pixie"
      ? [["algo", "pixie"], ["params", RUN_A.pixie.params], ["steps", `${RUN_A.pixie.steps} (early stop)`], ["duration", `${RUN_A.pixie.durationMs} ms`], ["LLM", `${RUN_A.pixie.llmCalls} call · notes only`], ["catalogue", version]]
      : [["algo", "tog"], ["params", RUN_A.tog.params], ["model", RUN_A.tog.model], ["LLM", `${RUN_A.tog.llmCalls} calls`], ["duration", `${RUN_A.tog.durationMs} ms`], ["catalogue", version]];
    return `<details class="sb-tech"><summary class="sc">Technical details</summary><dl class="sb-tech__list">${rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl></details>`;
  }

  main.onclick = (e) => {
    const t = e.target as HTMLElement;
    const tab = t.closest<HTMLElement>("[data-tab]")?.dataset.tab;
    if (tab) { ui.tab = tab as Tab; ui.sel = 1; ui.claim = "c1"; return render(); }
    const pick = t.closest<HTMLElement>("[data-pick]")?.dataset.pick;
    if (pick) { const n = Number(pick); ui.sel = ui.sel === n ? null : n; ui.claim = "c1"; return render(); }
    const ref = t.closest<HTMLElement>(".sb-note__ref");
    if (ref) { const rank = Number(ref.closest<HTMLElement>("[data-rank]")!.dataset.rank); const id = ref.dataset.claim!;
      if (ui.sel === rank && ui.claim === id) ui.claim = null; else { ui.sel = rank; ui.claim = id; } return render(); }
    const step = t.closest<HTMLElement>("[data-step]")?.dataset.step;
    if (step) { ui.openStep = ui.openStep === Number(step) ? 0 : Number(step); return render(); }
    const like = t.closest<HTMLElement>("[data-like]")?.dataset.like;
    if (like) { state.liked.has(like) ? state.liked.delete(like) : state.liked.add(like); return render(); }
    const ex = t.closest<HTMLElement>("[data-exclude]")?.dataset.exclude;
    if (ex) { state.excluded.add(ex); state.liked.delete(ex); return render(); }
    const undo = t.closest<HTMLElement>("[data-undo-exclude]")?.dataset.undoExclude;
    if (undo) { state.excluded.delete(undo); return render(); }
  };
  // Keyboard: up/down on a result moves the selection and lights its paths.
  main.onkeydown = (e) => {
    if (!["ArrowDown", "ArrowUp"].includes(e.key) || !(e.target as HTMLElement).closest("[data-pick]")) return;
    e.preventDefault();
    const n = Math.min(10, Math.max(1, (ui.sel ?? 1) + (e.key === "ArrowDown" ? 1 : -1)));
    ui.sel = n; ui.claim = "c1"; render();
    main.querySelector<HTMLElement>(`[data-pick="${n}"]`)?.focus();
  };
  render();
}

const COUNT_WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

const listPhrase = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`);

function mockBridgeLabels(): Map<string, string> {
  const labels = new Map<string, string>();
  for (const rec of [...PIXIE_A, ...TOG_A]) {
    for (const c of rec.claims) {
      labels.set(c.via, c.viaLabel);
      if (c.kind === "indirect" && c.through) {
        const authorId = bookById(c.through).authors[0];
        labels.set(`author:${authorId}`, AUTHORS[authorId] ?? authorId);
      }
    }
  }
  return labels;
}

const MOCK_BRIDGES = mockBridgeLabels();
const MOCK_NAMES: NodeNames = {
  book: (key) => bookById(key)?.title ?? key,
  bridge: (key) => MOCK_BRIDGES.get(key) ?? key,
};

function mockClaimToPath(c: MockClaim, bookId: string): [Claim, Path] {
  const nodes = c.kind === "indirect" && c.through
    ? [c.seed, `author:${bookById(c.through).authors[0]}`, c.through, c.via, bookId]
    : [c.seed, c.via, bookId];
  return [
    { id: c.id, kind: c.kind, seed: c.seed, via: c.via, path: c.id, hint: c.hint },
    { id: c.id, seed: c.seed, nodes, weight: 1 },
  ];
}

type NeighborhoodData = { nodes: NeighborhoodNode[]; edges: NeighborhoodEdge[] };
type ReplayPhase = "idle" | "playing" | "final";

function togGraphState(views: TogStepView[], upTo?: number): TogGraphState | null {
  const shown = upTo === undefined ? views : views.filter((v) => v.i <= upTo);
  if (shown.length === 0) return null;
  const last = shown[shown.length - 1];
  const chosen = new Set(shown.flatMap((v) => [...v.frontier, ...v.chosen]));
  const pruned = new Set(shown.flatMap((v) => v.pruned).filter((k) => !chosen.has(k)));
  return { frontier: last.frontier, chosen: [...chosen], pruned: [...pruned] };
}

function togBooks(views: TogStepView[]): string[] {
  const chosen = views.flatMap((v) => [...v.frontier, ...v.books]);
  const pruned = views.flatMap((v) => v.pruned);
  return [...new Set([...chosen, ...pruned])].filter((k) => !bridgeType(k));
}

function togBridges(views: TogStepView[]): string[] {
  const chosen = views.flatMap((v) => v.bridges);
  const pruned = views.flatMap((v) => v.pruned);
  return [...new Set([...chosen, ...pruned])].filter((k) => bridgeType(k) !== null);
}

function stepViewsOf(result: RunResult): TogStepView[] {
  const live = getTogSteps(result.run.id);
  if (live.length > 0) return live.map((v) => (v.pending ? { ...v, pending: false } : v));
  if (result.trace.kind !== "tog") return [];
  let prevFrontier = result.profile.seeds.map((s) => s.id);
  return result.trace.steps.map((st) => {
    const bridges = st.chosen.filter((k) => bridgeType(k) !== null);
    const books = st.chosen.filter((k) => !bridgeType(k));
    const view: TogStepView = { ...st, frontier: prevFrontier, bridges, books };
    if (books.length > 0) prevFrontier = books;
    return view;
  });
}

const nodeLabel = (key: string) => (bridgeType(key) ? bridgeLabel(key) : bookView(key).title);

function bothTabsHTML(active: "pixie" | "tog", otherReady: boolean): string {
  return `<div class="sb-tabs" role="tablist" aria-label="Algorithm">
    <button class="sb-tab" role="tab" aria-selected="${active === "pixie"}" data-tab="pixie"${active !== "pixie" && !otherReady ? " disabled" : ""}><span class="sb-icon sb-icon--pixie"></span>Pixie</button>
    <button class="sb-tab" role="tab" aria-selected="${active === "tog"}" data-tab="tog"${active !== "tog" && !otherReady ? " disabled" : ""}><span class="sb-icon sb-icon--tog"></span>ToG${active === "pixie" && !otherReady ? " · after Pixie" : ""}</button>
  </div>`;
}

const FINAL_HOLD_MS = 800;

function mountRunResult(
  main: HTMLElement,
  initial: RunResult | null,
  pending?: PendingRun,
  opts?: { initialGraph?: Promise<NeighborhoodData>; autoReplay?: boolean },
) {
  if (!initial && pending) {
    mountRunPending(main, pending);
    return;
  }
  const result = initial!;
  const fallbackPixie = result.run.algo === "tog" ? getFallbackPixie(result.run.id) : undefined;
  const notice = togFallbackNotice(result, fallbackPixie);
  const shown = notice && fallbackPixie ? fallbackPixie : result;
  const togPartner = result.run.algo === "pixie" ? getTogPartner(result.run.id) : undefined;
  const pixiePartnerId = result.run.algo === "tog" ? getPixiePartner(result.run.id) : undefined;
  const isBoth = Boolean(togPartner || pixiePartnerId);
  let togPartnerId: string | null = null;
  const togViews = result.run.algo === "tog" ? stepViewsOf(result) : [];
  let selected: number | null = shown.recommendations.length > 0 ? 1 : null;
  let openStep: number | null = null;
  let claim: string | null = null;
  let feedbackBusy = false;
  let feedbackError: string | null = null;
  let phase: ReplayPhase = "idle";
  let replayProgress = 1;
  let currentHeat: ReplayHeat | null = null;
  let rafId: number | null = null;
  let holdTimer: number | null = null;
  let replayToken = 0;
  const date = result.run.started_at.slice(0, 10);
  const seedTitle = (id: string) => shown.profile.seeds.find((s) => s.id === id)?.title ?? id;
  cacheBridgeLabels(shown.recommendations.flatMap((r) => r.via));
  const seedIds = shown.profile.seeds.map((s) => s.id);
  const batches = shown.run.algo === "pixie" ? getRunVisits(shown.run.id) : [];
  const visitCounts = new Map<string, number>();
  for (const b of batches) {
    for (const k of b.keys) {
      if (!bridgeType(k)) visitCounts.set(k, (visitCounts.get(k) ?? 0) + 1);
    }
  }
  const seedSet = new Set(seedIds);
  const visitedBooks = [...visitCounts.entries()]
    .filter(([k]) => !seedSet.has(k))
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .map(([k]) => k);
  const pathNodes = shown.recommendations.flatMap((r) => r.paths.flatMap((p) => p.nodes));
  const recBooks = shown.recommendations.map((r) => r.book.id);
  const pathBooks = pathNodes.filter((k) => !bridgeType(k));
  const stepBooks = togBooks(togViews);
  const extra = [...new Set([...recBooks, ...pathBooks, ...visitedBooks, ...stepBooks])];
  const topBooks = [...new Set([...recBooks, ...visitedBooks.slice(0, 20)])];
  const pathBridges = [...new Set([...pathNodes.filter((k) => bridgeType(k)), ...togBridges(togViews)])];
  const graph = runGraph(main);
  const route = location.hash;
  const current = () => location.hash === route;

  let expandedPromise: Promise<boolean> | null = null;
  const loadExpanded = () => {
    if (!expandedPromise) {
      const request = graph.load(graphNeighborhood(seedIds, extra, pathBridges)).then(
        () => true,
        (error: unknown) => {
          if (expandedPromise === request) expandedPromise = null;
          console.warn("Could not load expanded neighborhood:", error);
          return false;
        },
      );
      expandedPromise = request;
    }
    return expandedPromise;
  };

  const stopTimers = () => {
    replayToken++;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (holdTimer !== null) {
      window.clearTimeout(holdTimer);
      holdTimer = null;
    }
  };

  const graphOpts = () => {
    if (phase !== "idle" && currentHeat) {
      return { seeds: seedIds, rec: null, claim: null, replay: currentHeat };
    }
    if (result.run.algo === "tog" && togViews.length > 0 && (openStep !== null || selected === null)) {
      return { seeds: seedIds, rec: null, claim: null, tog: togGraphState(togViews, openStep ?? undefined) };
    }
    const rec = shown.recommendations.find((r) => r.rank === selected) ?? null;
    return { seeds: seedIds, rec, claim: rec ? claim : null };
  };

  const replayBarHTML = () => {
    if (shown.run.algo !== "pixie" || shown.trace.kind !== "pixie" || batches.length === 0) return "";
    const duration = replayDuration();
    const totalSec = duration / 1000;
    const progress = phase === "playing" ? replayProgress : 1;
    const pct = Math.round(progress * 100);
    const timeText = duration === 0 ? "0 s / 0 s" : `${(totalSec * progress).toFixed(1)} s / ${totalSec} s`;
    const btn = phase === "playing"
      ? `<button class="sb-btn sb-btn--sm sb-btn--quiet" data-action="skip-replay">Skip</button>`
      : `<button class="sb-btn sb-btn--sm sb-btn--quiet" data-action="replay"><span class="sb-icon sb-icon--replay"></span>Replay</button>`;
    const steps = shown.trace.steps_total;
    return `
      <div class="sb-replay" style="--p:${progress}">
        <span class="g-inline t-faint"><span class="sb-icon sb-icon--pixie"></span><span class="sc">Pixie replay</span></span>
        <span class="sb-replay__track" role="progressbar" aria-label="Replay progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span class="sb-replay__fill"></span></span>
        <span class="sb-replay__time">${timeText}</span>
        ${btn}
      </div>
      <p class="t-micro t-faint">The walk took ${formatNum(shown.run.duration_ms / 1000)} s over ${steps.toLocaleString("en")} steps; it's replayed slowly so you can watch the nodes warm up from your books.</p>`;
  };

  const updateReplayBar = (progress: number, durationMs: number) => {
    replayProgress = progress;
    const bar = main.querySelector<HTMLElement>(".sb-replay");
    if (!bar) return;
    bar.style.setProperty("--p", String(progress));
    const track = bar.querySelector<HTMLElement>(".sb-replay__track");
    if (track) track.setAttribute("aria-valuenow", String(Math.round(progress * 100)));
    const time = bar.querySelector<HTMLElement>(".sb-replay__time");
    if (time) {
      const totalSec = durationMs / 1000;
      time.textContent = durationMs === 0 ? "0 s / 0 s" : `${(totalSec * progress).toFixed(1)} s / ${totalSec} s`;
    }
  };

  const feedbackHTML = (r: Recommendation) => {
    const key = r.book.id;
    const busy = feedbackBusy ? "disabled" : "";
    if (state.excluded.has(key)) {
      return `<span class="sb-rec__actions"><span class="t-small t-muted">Not for me: it won't come back</span><button class="sb-link-btn" data-undo-exclude="${esc(key)}" ${busy}>Undo</button></span>`;
    }
    const liked = state.liked.has(key);
    return `<span class="sb-rec__actions">
      <button class="sb-btn sb-btn--sm" aria-pressed="${liked}" data-like="${r.rank}" ${liked ? "disabled" : busy}><span class="sb-icon sb-icon--add-book"></span>${liked ? "In your library" : "I like it"}</button>
      <button class="sb-btn sb-btn--sm sb-btn--quiet" data-exclude="${r.rank}" ${busy}><span class="sb-icon sb-icon--exclude-book"></span>Not for me</button>
    </span>`;
  };

  const sendFeedback = (rank: number, value: "like" | "dislike") => {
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
      ? `${trace.steps_total}${trace.early_stopped ? " (early stop)" : ""}`
      : String(trace.steps.length);
    const params = Object.entries(result.run.params).map(([k, v]) => `${k}=${v}`).join(" ");
    const llmCalls = `${result.run.llm.calls} ${result.run.llm.calls === 1 ? "call" : "calls"}`;
    const llmText = result.run.algo === "tog"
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
    const tabs = isBoth
      ? bothTabsHTML(result.run.algo, result.run.algo === "pixie" ? togPartnerId !== null : hasPixie)
      : "";
    const belowGraph = `${replayBarHTML()}${isTog ? togNotebookHTML(togViews, nodeLabel, openStep ?? undefined) : ""}`;
    const listMeta = shown.run.algo === "tog"
      ? `ToG · ${(shown.run.duration_ms / 1000).toFixed(1)} s · ${shown.run.llm.calls} LLM ${shown.run.llm.calls === 1 ? "call" : "calls"}`
      : `Pixie · ${formatNum(shown.run.duration_ms / 1000)} s · on this device`;
    const colophon = result.run.llm.used || isTog
      ? `Every note points to a real path in the graph — catalogue <span class="t-mono">${esc(result.run.graph_version)}</span>`
      : `Everything above runs on this device — catalogue <span class="t-mono">${esc(result.run.graph_version)}</span>`;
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
          ${notice ? `<div class="sb-alert" role="status"><span class="sc sb-alert__tag">Fallback</span><span class="sb-alert__body"><span class="sb-alert__title">${esc(notice)}</span></span></div>` : ""}
          <div class="sb-list-head"><h2 id="list-h" class="t-h2">${recs.length === 1 ? "Here is one book for you." : recs.length ? `Here are ${COUNT_WORDS[recs.length] ?? recs.length} books for you.` : "I found no books for these starting books."}</h2><span class="t-micro t-faint">${listMeta}</span></div>
          <ol class="sb-recs">${recs.map(recHTML).join("")}</ol>
          ${techHTML()}
        </section>
      </div>
      <footer class="colophon"><span class="sc">Colophon</span><span>${colophon}</span></footer>`;
  }

  const paint = () => {
    render();
    graph.show(graphOpts());
  };

  const paintList = () => {
    if (!current()) return;
    const list = main.querySelector<HTMLElement>(".sb-recs");
    if (list) list.innerHTML = shown.recommendations.map(recHTML).join("");
  };

  const finishReplay = async (token: number) => {
    await loadExpanded();
    if (!current() || token !== replayToken) return;
    phase = "final";
    replayProgress = 1;
    currentHeat = finalReplayState(batches, topBooks);
    paint();
    holdTimer = window.setTimeout(() => {
      holdTimer = null;
      if (!current() || token !== replayToken) return;
      phase = "idle";
      currentHeat = null;
      paint();
    }, FINAL_HOLD_MS);
  };

  const startReplay = (initialSource?: Promise<NeighborhoodData>) => {
    stopTimers();
    const token = replayToken;
    const duration = replayDuration();
    if (duration === 0) {
      phase = "final";
      replayProgress = 1;
      currentHeat = finalReplayState(batches, topBooks);
      paint();
      void loadExpanded().then((ok) => {
        if (!ok || !current() || token !== replayToken) return;
        graph.refresh(graphOpts());
      });
      return;
    }
    phase = "playing";
    replayProgress = 0;
    currentHeat = replayFrame(batches, 0, duration);
    paint();
    const begin = () => {
      if (!current() || token !== replayToken) return;
      graph.refresh(graphOpts());
      const startedAt = performance.now();
      const tick = (now: number) => {
        if (!current() || token !== replayToken) {
          if (!current()) graph.destroy();
          return;
        }
        const elapsed = Math.max(0, now - startedAt);
        const progress = Math.min(1, elapsed / duration);
        currentHeat = replayFrame(batches, elapsed, duration);
        graph.refresh(graphOpts());
        updateReplayBar(progress, duration);
        if (elapsed < duration) {
          rafId = requestAnimationFrame(tick);
          return;
        }
        rafId = null;
        void finishReplay(token);
      };
      rafId = requestAnimationFrame(tick);
    };
    if (initialSource) {
      void graph.load(initialSource).then(begin, begin);
    } else {
      begin();
    }
  };

  const exitReplayToPath = () => {
    stopTimers();
    const token = replayToken;
    phase = "idle";
    currentHeat = null;
    paint();
    void loadExpanded().then((ok) => {
      if (!ok || !current() || token !== replayToken) return;
      graph.refresh(graphOpts());
    });
  };

  main.onclick = (e) => {
    const t = e.target as HTMLElement;
    if (graph.zoom(t)) return;
    const tab = t.closest<HTMLElement>("[data-tab]")?.dataset.tab;
    if (tab === "tog" && togPartnerId) {
      stopTimers();
      graph.destroy();
      location.hash = `#/run/${togPartnerId}?algo=both`;
      return;
    }
    if (tab === "pixie" && pixiePartnerId) {
      stopTimers();
      graph.destroy();
      location.hash = `#/run/${pixiePartnerId}?algo=both`;
      return;
    }
    const step = t.closest<HTMLElement>("[data-step]")?.dataset.step;
    if (step) {
      const n = Number(step);
      openStep = openStep === n ? null : n;
      if (openStep !== null) {
        selected = null;
        claim = null;
      }
      exitReplayToPath();
      return;
    }
    const action = t.closest<HTMLElement>("[data-action]")?.dataset.action;
    if (action === "replay" && batches.length > 0) {
      startReplay();
      return;
    }
    if (action === "skip-replay") {
      exitReplayToPath();
      return;
    }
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
    const undo = t.closest<HTMLElement>("[data-undo-exclude]")?.dataset.undoExclude;
    if (undo && !feedbackBusy) {
      feedbackBusy = true;
      feedbackError = null;
      void restoreExcluded(undo)
        .catch((error: unknown) => { feedbackError = `Your choice could not be undone: ${error instanceof Error ? error.message : String(error)}`; })
        .finally(() => { feedbackBusy = false; paintList(); });
      paintList();
      return;
    }
    const ref = t.closest<HTMLElement>("[data-claim]")?.dataset.claim;
    if (ref) {
      openStep = null;
      claim = claim === ref ? null : ref;
      exitReplayToPath();
      return;
    }
    const pick = t.closest<HTMLElement>("[data-pick]")?.dataset.pick;
    if (pick) {
      const n = Number(pick);
      openStep = null;
      selected = selected === n ? null : n;
      claim = null;
      exitReplayToPath();
    }
  };
  main.onkeydown = null;
  if (togPartner) {
    void togPartner.then((p) => {
      togPartnerId = p.id;
      if (!current()) return;
      if (phase === "playing") {
        const btn = main.querySelector<HTMLButtonElement>('[data-tab="tog"]');
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = `<span class="sb-icon sb-icon--tog"></span>ToG`;
        }
      } else {
        paint();
      }
    }, () => undefined);
  }
  if (opts?.autoReplay && batches.length > 0) {
    startReplay(opts.initialGraph);
  } else {
    paint();
    void loadExpanded().then((ok) => { if (ok && current()) paint(); });
  }
  void getBooks([...seedIds, ...recBooks, ...pathBooks, ...stepBooks]).then(() => {
    if (current() && phase !== "playing") paint();
  });
}

const graphPanelHTML = (replayBar = "") => `<section class="sb-run__graph" aria-label="Graph of your books">
  <div class="sb-graph">
    <div class="sb-graph__canvas"></div>
    <div class="sb-graph__zoom"><button data-zoom="in" aria-label="Zoom in">+</button><button data-zoom="out" aria-label="Zoom out">−</button><button data-zoom="reset" aria-label="Reset view">⤢</button></div>
    <div class="sb-graph__key" aria-hidden="true"><span><span class="sb-kind sb-kind--author"></span>author</span><span><span class="sb-kind sb-kind--subject"></span>subject</span><span><span class="sb-kind sb-kind--list"></span>list</span></div>
  </div>
  ${replayBar}
</section>`;

function runGraph(main: HTMLElement) {
  let data: NeighborhoodData = { nodes: [], edges: [] };
  let keys = new Set<string>();
  let handle: GraphHandle | null = null;
  let view: CameraView | null = null;
  let canvasEl: HTMLElement | null = null;
  const set = (next: NeighborhoodData) => {
    data = next;
    keys = new Set(data.nodes.map((n) => n.key));
    cacheBridgeLabels(data.nodes.filter((n) => n.type !== "book").map((n) => ({ id: n.key, label: n.label })));
  };
  return {
    set,
    has(key: string): boolean {
      return keys.has(key);
    },
    async load(source: Promise<NeighborhoodData>) {
      set(await source);
    },
    show(opts: Parameters<typeof buildGraphState>[1]) {
      if (handle) {
        view = handle.view() ?? view;
        handle.destroy();
      }
      handle = null;
      canvasEl = null;
      const canvas = main.querySelector<HTMLElement>(".sb-graph__canvas");
      if (!canvas || data.nodes.length === 0) return;
      canvasEl = canvas;
      handle = mountGraph(canvas, { mode: "run" });
      handle.update(buildGraphState(data, opts));
      if (view) handle.restore(view);
    },
    refresh(opts: Parameters<typeof buildGraphState>[1]) {
      const canvas = main.querySelector<HTMLElement>(".sb-graph__canvas");
      if (!canvas || data.nodes.length === 0) return;
      if (!handle || canvasEl !== canvas) {
        this.show(opts);
        return;
      }
      handle.update(buildGraphState(data, opts));
    },
    destroy() {
      handle?.destroy();
      handle = null;
      canvasEl = null;
    },
    zoom(target: HTMLElement): boolean {
      const which = target.closest<HTMLElement>("[data-zoom]")?.dataset.zoom;
      if (!which || !handle) return false;
      if (which === "in") handle.zoomIn();
      else if (which === "out") handle.zoomOut();
      else handle.reset();
      return true;
    },
  };
}

function mountRunPending(main: HTMLElement, pending: PendingRun) {
  const seedIds = pending.input.seeds.map((s) => s.id);
  const togPartner = pending.algo === "pixie" ? getTogPartner(pending.id) : undefined;
  const pixiePartnerId = pending.algo === "tog" ? getPixiePartner(pending.id) : undefined;
  const isBoth = Boolean(togPartner || pixiePartnerId);
  let togPartnerId: string | null = null;
  const graph = runGraph(main);
  const route = location.hash;
  let active = true;
  const current = () => active && location.hash === route;
  let failure: string | null = null;
  const seenBooks = new Set<string>(seedIds);
  const requestedNodes = new Set<string>();
  let graphLoaded = false;
  let expandSeq = 0;
  const views = () => (pending.algo === "tog" ? getTogSteps(pending.id) : []);
  const graphOpts = () => ({
    seeds: seedIds,
    rec: null,
    claim: null,
    tog: pending.algo === "tog" ? togGraphState(views()) : null,
  });
  const fetchStepBooks = (list: TogStepView[]) => {
    const fresh = togBooks(list).filter((k) => !seenBooks.has(k));
    if (fresh.length === 0) return;
    for (const k of fresh) seenBooks.add(k);
    void getBooks(fresh).then(() => {
      if (current()) updateTogView();
    }, () => undefined);
  };
  const syncGraphNodes = (list: TogStepView[]) => {
    if (!graphLoaded || !current()) return;
    const books = togBooks(list);
    const bridges = togBridges(list);
    const missing = [...books, ...bridges].some((k) => !graph.has(k) && !requestedNodes.has(k));
    if (!missing) return;
    for (const k of books) requestedNodes.add(k);
    for (const k of bridges) requestedNodes.add(k);
    const seq = ++expandSeq;
    void graphNeighborhood(seedIds, books, bridges).then(
      (nb) => {
        if (seq !== expandSeq || !current()) return;
        graph.set(nb);
        const slot = main.querySelector<HTMLElement>(".sb-notebook-slot");
        if (slot) slot.innerHTML = togNotebookHTML(views(), nodeLabel);
        graph.refresh(graphOpts());
      },
      () => undefined,
    );
  };
  const updateTogView = () => {
    const list = views();
    fetchStepBooks(list);
    syncGraphNodes(list);
    const slot = main.querySelector<HTMLElement>(".sb-notebook-slot");
    if (slot) slot.innerHTML = togNotebookHTML(list, nodeLabel);
    graph.refresh(graphOpts());
  };
  const paint = () => {
    if (!current()) return;
    const list = views();
    if (pending.algo === "tog") fetchStepBooks(list);
    const hasPixie = Boolean(pixiePartnerId && (getRun(pixiePartnerId) || getPendingRun(pixiePartnerId)));
    const tabs = isBoth
      ? bothTabsHTML(pending.algo, pending.algo === "pixie" ? togPartnerId !== null : hasPixie)
      : "";
    const belowGraph = pending.algo === "tog" ? `<div class="sb-notebook-slot">${togNotebookHTML(list, nodeLabel)}</div>` : "";
    const heading = failure
      ? "The run did not finish."
      : pending.algo === "tog"
        ? "The bookseller is reasoning over the graph…"
        : "Walking the graph from your books…";
    main.className = "sb-main";
    main.innerHTML = `
      ${tabs}
      <div class="sb-run">
        ${graphPanelHTML(belowGraph)}
        <section class="sb-run__list" aria-live="polite">
          <h2 class="t-h2">${heading}</h2>
          ${failure ? `<p class="sb-alert sb-alert--error">${esc(failure)}</p>` : `<p class="t-small t-muted">${seedIds.map((id) => `<em>${esc(bookView(id).title)}</em>`).join(", ")}</p>`}
        </section>
      </div>`;
    graph.show(graphOpts());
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
    if (graph.zoom(t)) return;
    const tab = t.closest<HTMLElement>("[data-tab]")?.dataset.tab;
    if (tab === "tog" && togPartnerId) {
      active = false;
      unsubscribe?.();
      graph.destroy();
      location.hash = `#/run/${togPartnerId}?algo=both`;
      return;
    }
    if (tab === "pixie" && pixiePartnerId) {
      active = false;
      unsubscribe?.();
      graph.destroy();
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
  void graph.load(pending.graph).then(
    () => {
      graphLoaded = true;
      paint();
      if (pending.algo === "tog") syncGraphNodes(views());
    },
    () => {
      graphLoaded = true;
      if (pending.algo === "tog") syncGraphNodes(views());
    },
  );
  pending.result.then(
    (result) => {
      unsubscribe?.();
      if (!current()) return;
      active = false;
      graph.destroy();
      mountRunResult(main, result, undefined, { initialGraph: pending.graph, autoReplay: true });
    },
    (error: unknown) => {
      unsubscribe?.();
      failure = error instanceof Error ? error.message : String(error);
      paint();
    },
  );
}
