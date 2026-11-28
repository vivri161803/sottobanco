// History: past sessions by month; opening one goes back to its run with replay and notebook.
import { HISTORY } from "../data/history";
import { catalogueStatus } from "../app/catalogue";
import { bookById } from "../data/mock";
import { esc } from "../lib/explain";

export function mountHistory(main: HTMLElement, params: URLSearchParams) {
  const sessions = params.get("empty") ? [] : HISTORY;
  const months = [...new Set(sessions.map((s) => s.month))];
  main.className = "sb-main sb-main--narrow";
  main.innerHTML = `
    <header class="sb-screen-head"><span class="sc sb-eyebrow">History</span><h1 class="t-h1">Your sessions</h1><p class="t-muted">Every session stays on this device, with its graph and the bookseller's notebook to replay.</p></header>
    ${sessions.length ? months.map((m) => `<section aria-label="${m}"><h2 class="sc t-faint" style="margin-bottom:8px">${m}</h2><ol class="sb-hist">${sessions.filter((s) => s.month === m).map((s) => `
      <li><a class="sb-hist__row" href="${s.href}">
        <span class="sb-hist__date"><span class="serif" style="font-size:1.375rem;font-weight:500">${s.day}</span><span class="t-micro t-faint">${s.time}</span></span>
        <span class="sb-hist__what"><span class="sc t-faint">${s.mode === "mood" ? "By mood" : "From my books"}</span>${s.phrase ? `<span class="serif" style="font-style:italic;font-size:1.1875rem">“${esc(s.phrase)}”</span>` : ""}
          <span class="sb-seed-chips">${s.seeds.map((id) => `<span class="sb-seed-chip" style="--cover-bg:var(--g-${bookById(id).genre})"><span class="sb-seed-chip__swatch" style="width:12px;height:18px"></span><span class="serif t-small">${esc(bookById(id).title)}</span></span>`).join("")}</span></span>
        <span class="g-inline t-small">${s.algo !== "tog" ? `<span class="sb-icon sb-icon--pixie"></span>` : ""}${s.algo !== "pixie" ? `<span class="sb-icon sb-icon--tog"></span>` : ""}${{ both: "Both", pixie: "Pixie", tog: "ToG" }[s.algo]}</span>
        <span class="g-inline t-small t-muted"><span class="sb-icon sb-icon--16 sb-icon--add-book"></span>${s.liked} liked</span>
        <span aria-hidden="true" class="serif" style="color:var(--accent);font-size:1.25rem">›</span>
      </a></li>`).join("")}</ol></section>`).join("")
    : `<div class="sb-empty"><span class="sb-icon sb-icon--64 sb-icon--replay sb-empty__glyph"></span><h2 class="t-h3">No sessions yet</h2><p class="t-muted">Every time you ask for a recommendation, you'll find it here with its graph to replay.</p><a href="#/new">Go to the counter</a></div>`}
    <footer class="colophon"><span class="sc">Colophon</span><span>${sessions.length} sessions on this device — catalogue <span class="t-mono">${esc(catalogueStatus().version ?? "—")}</span></span></footer>`;
  main.onclick = null;
}
