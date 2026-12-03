import { catalogueStatus } from "../app/catalogue";
import { getRun } from "../app/runController";
import { userStore } from "../app/userState";
import { bookView, bridgeLabel, getBooks, getBridgeLabels } from "../core/labels";
import { bridgeType } from "../core/snapshot";
import type { CompareRec, CompareSession } from "../core/userStore";
import { coverHTML } from "../lib/cover";
import { esc, KIND_GLYPH } from "../lib/explain";
import { compareGraphState, compareSummary, type CompareSummary } from "../lib/graph-compare";
import { mountGraph, type GraphHandle } from "../lib/graph-sigma";
import type { ClaimKind } from "../types";

type Filter = "all" | "common" | "pixie" | "tog";

const KINDS: readonly [ClaimKind, string][] = [
  ["same_author", "same author"],
  ["shared_subject", "shared subject"],
  ["same_list", "same list"],
  ["indirect", "indirect"],
];

const FILTER_LABELS: Record<Filter, string> = {
  all: "All",
  common: "In common",
  pixie: "Only Pixie",
  tog: "Only ToG",
};

const COUNT_WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function distHTML(counts: Record<ClaimKind, number>): string {
  const tot = Object.values(counts).reduce((a, b) => a + b, 0) || 1;
  return KINDS.map(
    ([k, label]) =>
      `<span class="sb-dist__label"><span class="sb-kind ${KIND_GLYPH[k]}"></span>${label}</span><span class="sb-dist__track"><span class="sb-dist__fill" style="--v:${counts[k] / tot}"></span></span><span class="sb-dist__n">${counts[k]}</span>`,
  ).join("");
}

function colophonHTML(session: CompareSession | null): string {
  const version =
    session?.runs.pixie?.graphVersion ??
    session?.runs.tog?.graphVersion ??
    catalogueStatus().version ??
    "—";
  if (!session) {
    return `Catalogue <span class="t-mono">${esc(version)}</span>`;
  }
  const parts: string[] = [];
  const pixieMs = session.runs.pixie?.durationMs;
  const togMs = session.runs.tog?.durationMs;
  const togId = session.runs.tog?.id;
  const togLlmCalls = session.runs.tog?.llmCalls ?? (togId ? getRun(togId)?.run.llm.calls : undefined);
  if (pixieMs !== undefined) {
    parts.push(`Pixie ${(pixieMs / 1000).toFixed(2)} s on this device`);
  }
  if (togMs !== undefined) {
    const llmPart =
      togLlmCalls !== undefined ? `, ${togLlmCalls} LLM ${togLlmCalls === 1 ? "call" : "calls"}` : "";
    parts.push(`ToG ${(togMs / 1000).toFixed(1)} s${llmPart}`);
  } else if (togLlmCalls !== undefined) {
    parts.push(`ToG ${togLlmCalls} LLM ${togLlmCalls === 1 ? "call" : "calls"}`);
  }
  if (!parts.length) {
    return `Catalogue <span class="t-mono">${esc(version)}</span>`;
  }
  return `${parts.join(" · ")} — catalogue <span class="t-mono">${esc(version)}</span>`;
}

function tabsHTML(session: CompareSession, commonCount: number): string {
  const pixieId = session.runs.pixie?.id;
  const togId = session.runs.tog?.id;
  const pixieTab =
    pixieId && getRun(pixieId)
      ? `<a class="sb-tab" role="tab" aria-selected="false" href="#/run/${encodeURIComponent(pixieId)}?algo=both"><span class="sb-icon sb-icon--pixie"></span>Pixie</a>`
      : `<button class="sb-tab" role="tab" aria-selected="false" disabled><span class="sb-icon sb-icon--pixie"></span>Pixie</button>`;
  const togTab =
    togId && getRun(togId)
      ? `<a class="sb-tab" role="tab" aria-selected="false" href="#/run/${encodeURIComponent(togId)}?algo=both"><span class="sb-icon sb-icon--tog"></span>ToG</a>`
      : `<button class="sb-tab" role="tab" aria-selected="false" disabled><span class="sb-icon sb-icon--tog"></span>ToG</button>`;
  return `<div class="sb-tabs" role="tablist" aria-label="Results">
    ${pixieTab}
    ${togTab}
    <span class="sb-tab" role="tab" aria-selected="true">Compare · ${commonCount} in common</span>
  </div>`;
}

export function mountCompare(main: HTMLElement, sessionId?: string) {
  const route = location.hash;
  let graph: GraphHandle | null = null;
  let session: CompareSession | null = null;
  let summary: CompareSummary | null = null;
  let pixieByKey = new Map<string, CompareRec>();
  let togByKey = new Map<string, CompareRec>();
  let union: string[] = [];
  let loading = Boolean(sessionId);
  let notFound = !sessionId;
  let error: string | null = null;
  const ui: { filter: Filter; sel: string | null } = { filter: "all", sel: null };

  const current = () => main.isConnected && location.hash === route;

  const destroyGraph = () => {
    graph?.destroy();
    graph = null;
  };

  const onHashChange = () => {
    if (!current()) {
      destroyGraph();
      window.removeEventListener("hashchange", onHashChange);
    }
  };
  window.addEventListener("hashchange", onHashChange);

  const titleOf = (key: string): string => {
    const view = bookView(key);
    if (view.title !== key) return view.title;
    return pixieByKey.get(key)?.title ?? togByKey.get(key)?.title ?? key;
  };

  const labelOf = (key: string): string => (bridgeType(key) ? bridgeLabel(key) : titleOf(key));

  const listFor = (filter: Filter): string[] => {
    if (!summary) return [];
    if (filter === "common") return summary.common;
    if (filter === "pixie") return summary.onlyPixie;
    if (filter === "tog") return summary.onlyTog;
    return union;
  };

  function noteHTML(): string {
    if (!ui.sel) return "No recommendations to compare in this session.";
    const p = pixieByKey.get(ui.sel);
    const t = togByKey.get(ui.sel);
    const name = esc(titleOf(ui.sel));
    if (p && t) {
      return `Both found <em>${name}</em> (Pixie #${p.rank}, ToG #${t.rank}). Where the two strokes diverge, they reached it by different bridges.`;
    }
    if (p) {
      return `Only Pixie found <em>${name}</em> (#${p.rank}). ToG set its bridges aside.`;
    }
    if (t) {
      return `Only ToG found <em>${name}</em> (#${t.rank}). Pixie's walk never warmed it up enough.`;
    }
    return "";
  }

  function unionItemsHTML(): string {
    return listFor(ui.filter)
      .map((key) => {
        const p = pixieByKey.get(key);
        const t = togByKey.get(key);
        const view = bookView(key);
        const title = titleOf(key);
        const cover = { title, authors: view.authors, year: view.year, genre: view.genre };
        const badge =
          p && t
            ? `<span class="sb-badge sb-badge--both"><span class="sb-icon sb-icon--16 sb-icon--pixie"></span><span class="sb-icon sb-icon--16 sb-icon--tog"></span>both</span>`
            : p
              ? `<span class="sb-badge sb-badge--pixie"><span class="sb-icon sb-icon--16 sb-icon--pixie"></span>Pixie</span>`
              : `<span class="sb-badge sb-badge--tog"><span class="sb-icon sb-icon--16 sb-icon--tog"></span>ToG</span>`;
        const authors = view.authors.length ? esc(view.authors.join(", ")) : "";
        return `<li><button class="sb-union__row" aria-pressed="${ui.sel === key}" data-book="${esc(key)}">${coverHTML(cover, "sm")}
          <span><span class="serif" style="font-size:1.0625rem;font-weight:500">${esc(title)}</span>${authors ? `<br><span class="t-micro t-muted">${authors}</span>` : ""}</span>${badge}
          <span class="sb-union__ranks">Pixie ${p ? `#${p.rank}` : "—"} · ToG ${t ? `#${t.rank}` : "—"}</span></button></li>`;
      })
      .join("");
  }

  function updateGraph(resetCamera: boolean): void {
    if (!session) return;
    const canvas = main.querySelector<HTMLElement>(".sb-graph__canvas");
    if (!canvas) return;
    const state = compareGraphState(
      ui.sel ? pixieByKey.get(ui.sel) ?? null : null,
      ui.sel ? togByKey.get(ui.sel) ?? null : null,
      { seeds: session.seeds, label: labelOf },
    );
    if (!graph) graph = mountGraph(canvas, { mode: "compare" });
    graph.update(state);
    if (resetCamera) graph.reset();
  }

  function refreshInteractive(resetCamera: boolean): void {
    for (const chip of main.querySelectorAll<HTMLElement>("[data-filter]")) {
      chip.setAttribute("aria-checked", String(chip.dataset.filter === ui.filter));
    }
    const list = main.querySelector<HTMLElement>(".sb-union");
    if (list) list.innerHTML = unionItemsHTML();
    const note = main.querySelector<HTMLElement>("[data-role='compare-note']");
    if (note) note.innerHTML = noteHTML();
    updateGraph(resetCamera);
  }

  function renderStatus(eyebrow: string, heading: string, body: string): void {
    destroyGraph();
    main.className = "sb-main sb-main--narrow";
    main.innerHTML = `
      <header class="sb-screen-head"><span class="sc sb-eyebrow">${eyebrow}</span><h1 class="t-h1">${heading}</h1></header>
      ${body}
      <footer class="colophon"><span class="sc">Colophon</span><span>${colophonHTML(null)}</span></footer>`;
  }

  function render(): void {
    if (loading) {
      renderStatus("Compare", "Pixie and ToG", `<p class="t-muted" role="status">Loading comparison…</p>`);
      return;
    }
    if (error) {
      renderStatus(
        "Compare",
        "Pixie and ToG",
        `<div class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__body"><span class="sb-alert__title">The comparison could not be loaded.</span><span class="sb-alert__text">${esc(error)}</span><span><button type="button" class="sb-btn sb-btn--primary sb-btn--sm" data-action="retry"><span class="sb-icon sb-icon--replay"></span>Try again</button></span></span></div>`,
      );
      return;
    }
    if (notFound || !session || !summary) {
      renderStatus(
        "Compare",
        "Session not found",
        `<div class="sb-empty"><h2 class="t-h3">Session not found</h2><p class="t-muted">This session is not stored on this device.</p><a href="#/history">Go to your sessions</a></div>`,
      );
      return;
    }

    destroyGraph();
    const counts: Record<Filter, number> = {
      all: union.length,
      common: summary.common.length,
      pixie: summary.onlyPixie.length,
      tog: summary.onlyTog.length,
    };
    const modeLabel = session.mode === "taste" ? "By mood" : "From my books";
    const date = session.at ? session.at.slice(0, 10) : "";
    const seedCount = session.seeds.length;
    const seedPhrase =
      seedCount === 1
        ? "same starting book"
        : seedCount > 1
          ? `same ${COUNT_WORDS[seedCount] ?? seedCount} starting books`
          : "";
    const eyebrow = [modeLabel, date, seedPhrase].filter(Boolean).join(" · ");
    const query = session.query.trim();
    const headBody = query
      ? `<h1 class="sb-quote">“${esc(query)}”</h1>`
      : session.seeds.length
        ? `<div class="sb-seed-chips"><span class="t-small t-faint">Starting from</span>${session.seeds
            .map((id) => {
              const b = bookView(id);
              return `<span class="sb-seed-chip" style="--cover-bg:var(--g-${b.genre})"><span class="sb-seed-chip__swatch"></span><span class="serif">${esc(b.title)}</span></span>`;
            })
            .join("")}</div>`
        : `<h1 class="t-h1">Pixie and ToG</h1>`;

    main.className = "sb-main";
    main.innerHTML = `
      <header class="sb-run-head"><span class="sc sb-eyebrow">${esc(eyebrow)}</span>${headBody}</header>
      ${tabsHTML(session, summary.common.length)}
      <section class="sb-summary" aria-label="Summary">
        <div class="sb-summary__card"><span class="sb-summary__big">${summary.common.length}<small> / ${union.length}</small></span><span class="t-muted">books both found. The other ${union.length - summary.common.length} are where they disagree.</span></div>
        <div class="sb-summary__card"><strong class="g-inline t-small"><span class="sb-icon sb-icon--pixie"></span>Pixie · how its notes are built</strong><div class="sb-dist" style="--bar:var(--accent)">${distHTML(summary.kinds.pixie)}</div></div>
        <div class="sb-summary__card"><strong class="g-inline t-small"><span class="sb-icon sb-icon--tog"></span>ToG · how its notes are built</strong><div class="sb-dist">${distHTML(summary.kinds.tog)}</div></div>
      </section>
      <div class="sb-run">
        <section class="sb-run__graph" aria-label="Graph">
          <div class="sb-graph">
            <div class="sb-graph__canvas"></div>
            <div class="sb-graph__zoom"><button data-zoom="in" aria-label="Zoom in">+</button><button data-zoom="out" aria-label="Zoom out">−</button><button data-zoom="reset" aria-label="Reset view">⤢</button></div>
            <div class="sb-graph__key"><span><svg width="28" height="8" aria-hidden="true"><line x1="0" y1="4" x2="28" y2="4" stroke="#A3432B" stroke-width="3"/></svg>Pixie's path</span><span><svg width="28" height="8" aria-hidden="true"><line x1="0" y1="4" x2="28" y2="4" stroke="#A3432B" stroke-width="1.8" stroke-opacity="0.55"/></svg>ToG's path</span></div>
          </div>
          <p class="t-small t-muted" data-role="compare-note">${noteHTML()}</p>
        </section>
        <section class="sb-run__list" aria-labelledby="union-h">
          <h2 id="union-h" class="t-h2">Both lists, side by side</h2>
          <div class="sb-filters" role="radiogroup" aria-label="Filter">${(["all", "common", "pixie", "tog"] as Filter[])
            .map(
              (f) =>
                `<button class="sb-chip" role="radio" aria-checked="${ui.filter === f}" data-filter="${f}">${FILTER_LABELS[f]} <span class="sb-chip__n">${counts[f]}</span></button>`,
            )
            .join("")}</div>
          <ol class="sb-union">${unionItemsHTML()}</ol>
        </section>
      </div>
      <footer class="colophon"><span class="sc">Colophon</span><span>${colophonHTML(session)}</span></footer>`;
    updateGraph(false);
  }

  async function load(): Promise<void> {
    if (!sessionId) {
      notFound = true;
      loading = false;
      render();
      return;
    }
    loading = true;
    notFound = false;
    error = null;
    render();
    try {
      const loaded = await userStore().compareSession(sessionId);
      if (!current()) return;
      if (!loaded) {
        session = null;
        summary = null;
        notFound = true;
        loading = false;
        render();
        return;
      }
      const allRecs = [...loaded.pixie, ...loaded.tog];
      const pathNodes = allRecs.flatMap((r) => r.paths.flatMap((p) => p.nodes));
      const bookKeys = [
        ...new Set([
          ...loaded.seeds,
          ...allRecs.map((r) => r.workKey),
          ...pathNodes.filter((k) => !bridgeType(k)),
        ]),
      ];
      const bridgeKeys = [...new Set(pathNodes.filter((k) => bridgeType(k) !== null))];
      await Promise.allSettled([
        bookKeys.length ? getBooks(bookKeys) : Promise.resolve(),
        bridgeKeys.length ? getBridgeLabels(bridgeKeys) : Promise.resolve(),
      ]);
      if (!current()) return;
      session = loaded;
      summary = compareSummary(loaded);
      pixieByKey = new Map(loaded.pixie.map((r) => [r.workKey, r]));
      togByKey = new Map(loaded.tog.map((r) => [r.workKey, r]));
      const exclusive = [...summary.onlyPixie, ...summary.onlyTog].sort((a, b) => {
        const ra = pixieByKey.get(a)?.rank ?? togByKey.get(a)?.rank ?? Number.POSITIVE_INFINITY;
        const rb = pixieByKey.get(b)?.rank ?? togByKey.get(b)?.rank ?? Number.POSITIVE_INFINITY;
        return ra - rb || compareStrings(a, b);
      });
      union = [...summary.common, ...exclusive];
      ui.filter = "all";
      ui.sel = summary.common[0] ?? union[0] ?? null;
      loading = false;
      render();
    } catch (err) {
      if (!current()) return;
      loading = false;
      error = err instanceof Error ? err.message : String(err);
      render();
    }
  }

  main.onclick = (e) => {
    const t = e.target as HTMLElement;
    if (t.closest("[data-action='retry']")) {
      void load();
      return;
    }
    const zoom = t.closest<HTMLElement>("[data-zoom]")?.dataset.zoom;
    if (zoom && graph) {
      if (zoom === "in") graph.zoomIn();
      else if (zoom === "out") graph.zoomOut();
      else graph.reset();
      return;
    }
    if (t.closest("a.sb-tab")) {
      destroyGraph();
      return;
    }
    const f = t.closest<HTMLElement>("[data-filter]")?.dataset.filter as Filter | undefined;
    if (f) {
      ui.filter = f;
      const visible = listFor(ui.filter);
      const changedBook = Boolean(visible.length && (!ui.sel || !visible.includes(ui.sel)));
      if (changedBook) ui.sel = visible[0];
      refreshInteractive(changedBook);
      return;
    }
    const b = t.closest<HTMLElement>("[data-book]")?.dataset.book;
    if (b) {
      const changedBook = ui.sel !== b;
      ui.sel = b;
      refreshInteractive(changedBook);
      main.querySelector<HTMLElement>(`[data-book="${CSS.escape(b)}"]`)?.focus();
    }
  };
  main.onkeydown = null;

  if (sessionId) void load();
  else render();
}
