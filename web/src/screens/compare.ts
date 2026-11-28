// Compare Pixie / ToG: one union list with both ranks, claim-kind distribution, both paths on the graph.
import { bookById, authorName, SESSION_A } from "../data/mock";
import { catalogueStatus } from "../app/catalogue";
import { PIXIE_A, TOG_A, SEEDS_A, RUN_A, type MockRec } from "../data/session-a";
import type { ClaimKind } from "../types";
import { coverHTML } from "../lib/cover";
import { esc, KIND_GLYPH } from "../lib/explain";
import { compareGraphSVG } from "../lib/graph-svg";

type Filter = "all" | "common" | "pixie" | "tog";
const KINDS: [ClaimKind, string][] = [["same_author", "same author"], ["shared_subject", "shared subject"], ["same_list", "same list"], ["indirect", "indirect"]];

export function mountCompare(main: HTMLElement) {
  const pRank = Object.fromEntries(PIXIE_A.map((r) => [r.book, r.rank]));
  const tRank = Object.fromEntries(TOG_A.map((r) => [r.book, r.rank]));
  const union = [...new Set([...PIXIE_A, ...TOG_A].map((r) => r.book))].sort((a, b) => {
    const ca = pRank[a] && tRank[a] ? 0 : 1, cb = pRank[b] && tRank[b] ? 0 : 1;
    return ca - cb || Math.min(pRank[a] ?? 99, tRank[a] ?? 99) - Math.min(pRank[b] ?? 99, tRank[b] ?? 99);
  });
  const common = union.filter((b) => pRank[b] && tRank[b]);
  const ui = { filter: "all" as Filter, sel: common[0] ?? union[0] };
  const match = (b: string, f: Filter) => f === "all" || (f === "common" && pRank[b] && tRank[b]) || (f === "pixie" && pRank[b] && !tRank[b]) || (f === "tog" && tRank[b] && !pRank[b]);

  const dist = (recs: MockRec[]) => {
    const n = Object.fromEntries(KINDS.map(([k]) => [k, 0])) as Record<ClaimKind, number>;
    recs.forEach((r) => r.claims.forEach((c) => n[c.kind]++));
    const tot = Object.values(n).reduce((a, b) => a + b, 0) || 1;
    return KINDS.map(([k, label]) => `<span class="sb-dist__label"><span class="sb-kind ${KIND_GLYPH[k]}"></span>${label}</span><span class="sb-dist__track"><span class="sb-dist__fill" style="--v:${n[k] / tot}"></span></span><span class="sb-dist__n">${n[k]}</span>`).join("");
  };

  function note() {
    const name = esc(bookById(ui.sel).title);
    if (pRank[ui.sel] && tRank[ui.sel]) return `Both found <em>${name}</em> (Pixie #${pRank[ui.sel]}, ToG #${tRank[ui.sel]}). Where the two strokes diverge, they reached it by different bridges.`;
    return pRank[ui.sel] ? `Only Pixie found <em>${name}</em> (#${pRank[ui.sel]}). ToG set its bridges aside.` : `Only ToG found <em>${name}</em> (#${tRank[ui.sel]}). Pixie's walk never warmed it up enough.`;
  }

  function render() {
    const counts: Record<Filter, number> = { all: union.length, common: common.length, pixie: union.filter((b) => match(b, "pixie")).length, tog: union.filter((b) => match(b, "tog")).length };
    main.className = "sb-main";
    main.innerHTML = `
      <header class="sb-run-head"><span class="sc sb-eyebrow">By mood · ${RUN_A.date} · same five starting books</span><h1 class="sb-quote">“${esc(SESSION_A.phrase)}”</h1></header>
      <div class="sb-tabs" role="tablist" aria-label="Results">
        <a class="sb-tab" role="tab" aria-selected="false" href="#/run/a?algo=both"><span class="sb-icon sb-icon--pixie"></span>Pixie</a>
        <a class="sb-tab" role="tab" aria-selected="false" href="#/run/a?algo=both&amp;tab=tog"><span class="sb-icon sb-icon--tog"></span>ToG</a>
        <span class="sb-tab" role="tab" aria-selected="true">Compare · ${common.length} in common</span>
      </div>
      <section class="sb-summary" aria-label="Summary">
        <div class="sb-summary__card"><span class="sb-summary__big">${common.length}<small> / ${union.length}</small></span><span class="t-muted">books both found. The other ${union.length - common.length} are where they disagree.</span></div>
        <div class="sb-summary__card"><strong class="g-inline t-small"><span class="sb-icon sb-icon--pixie"></span>Pixie · how its notes are built</strong><div class="sb-dist" style="--bar:var(--accent)">${dist(PIXIE_A)}</div></div>
        <div class="sb-summary__card"><strong class="g-inline t-small"><span class="sb-icon sb-icon--tog"></span>ToG · how its notes are built</strong><div class="sb-dist">${dist(TOG_A)}</div></div>
      </section>
      <div class="sb-run">
        <section class="sb-run__graph" aria-label="Graph">
          <div class="sb-graph"><div class="sb-graph__canvas">${compareGraphSVG(SEEDS_A.map((s) => s.id), PIXIE_A, TOG_A, union, ui.sel)}</div>
            <div class="sb-graph__key"><span><svg width="28" height="8" aria-hidden="true"><line x1="0" y1="4" x2="28" y2="4" stroke="#A3432B" stroke-width="3"/></svg>Pixie's path</span><span><svg width="28" height="8" aria-hidden="true"><line x1="0" y1="4" x2="28" y2="4" stroke="#2A211B" stroke-width="2.5" stroke-dasharray="7 4"/></svg>ToG's path</span></div></div>
          <p class="t-small t-muted">${note()}</p>
        </section>
        <section class="sb-run__list" aria-labelledby="union-h">
          <h2 id="union-h" class="t-h2">Both lists, side by side</h2>
          <div class="sb-filters" role="radiogroup" aria-label="Filter">${(["all", "common", "pixie", "tog"] as Filter[]).map((f) => `<button class="sb-chip" role="radio" aria-checked="${ui.filter === f}" data-filter="${f}">${{ all: "All", common: "In common", pixie: "Only Pixie", tog: "Only ToG" }[f]} <span class="sb-chip__n">${counts[f]}</span></button>`).join("")}</div>
          <ol class="sb-union">${union.filter((b) => match(b, ui.filter)).map((b) => {
            const both = pRank[b] && tRank[b]; const book = bookById(b);
            const badge = both ? `<span class="sb-badge sb-badge--both"><span class="sb-icon sb-icon--16 sb-icon--pixie"></span><span class="sb-icon sb-icon--16 sb-icon--tog"></span>both</span>`
              : pRank[b] ? `<span class="sb-badge sb-badge--pixie"><span class="sb-icon sb-icon--16 sb-icon--pixie"></span>Pixie</span>` : `<span class="sb-badge sb-badge--tog"><span class="sb-icon sb-icon--16 sb-icon--tog"></span>ToG</span>`;
            return `<li><button class="sb-union__row" aria-pressed="${ui.sel === b}" data-book="${b}">${coverHTML(book, "sm")}
              <span><span class="serif" style="font-size:1.0625rem;font-weight:500">${esc(book.title)}</span><br><span class="t-micro t-muted">${esc(book.authors.map(authorName).join(", "))}</span></span>${badge}
              <span class="sb-union__ranks">Pixie ${pRank[b] ? "#" + pRank[b] : "—"} · ToG ${tRank[b] ? "#" + tRank[b] : "—"}</span></button></li>`;
          }).join("")}</ol>
        </section>
      </div>
      <footer class="colophon"><span class="sc">Colophon</span><span>Pixie ${(RUN_A.pixie.durationMs / 1000).toFixed(2)} s on this device · ToG ${(RUN_A.tog.durationMs / 1000).toFixed(1)} s, ${RUN_A.tog.llmCalls} LLM calls — catalogue <span class="t-mono">${esc(catalogueStatus().version ?? "—")}</span></span></footer>`;
  }

  main.onclick = (e) => {
    const t = e.target as HTMLElement;
    const f = t.closest<HTMLElement>("[data-filter]")?.dataset.filter;
    if (f) { ui.filter = f as Filter; const first = union.find((b) => match(b, ui.filter)); if (first && !match(ui.sel, ui.filter)) ui.sel = first; return render(); }
    const b = t.closest<HTMLElement>("[data-book]")?.dataset.book;
    if (b) { ui.sel = b; render(); main.querySelector<HTMLElement>(`[data-book="${b}"]`)?.focus(); }
  };
  main.onkeydown = null;
  render();
}
