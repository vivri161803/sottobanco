import type { GenreId } from "../types";
import type { HistorySession } from "../core/userStore";
import { catalogueStatus } from "../app/catalogue";
import { demoButtonHTML, demoErrorHTML, loadDemoSessions } from "../app/demoSessions";
import { loadUser, userStore } from "../app/userState";
import { bookView, getBooks } from "../core/labels";
import { relateClient } from "../core/relateClient";
import { esc } from "../lib/explain";

const MONTH_FMT = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
const DAY_FMT = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

function formatSessionDate(iso: string): { month: string; day: string; time: string } {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return { month: "Unknown date", day: "—", time: "—" };
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  return { month: MONTH_FMT.format(date), day: DAY_FMT.format(date), time: `${hh}:${mm}` };
}

function algoHTML(algos: HistorySession["algos"]): string {
  const hasPixie = algos.includes("pixie");
  const hasTog = algos.includes("tog");
  const label = hasPixie && hasTog ? "Both" : hasPixie ? "Pixie" : hasTog ? "ToG" : "—";
  return `${hasPixie ? `<span class="sb-icon sb-icon--pixie"></span>` : ""}${hasTog ? `<span class="sb-icon sb-icon--tog"></span>` : ""}${label}`;
}

function runsHTML(session: HistorySession): string {
  const runs = session.runs;
  if (!runs || !runs.length) return algoHTML(session.algos);
  return runs
    .map((run) => {
      const icon = run.algo === "tog" ? "sb-icon--tog" : "sb-icon--pixie";
      const label = run.algo === "tog" ? "ToG" : "Pixie";
      return `<a class="g-inline" href="#/run/${esc(encodeURIComponent(run.id))}"><span class="sb-icon ${icon}"></span>${label}</a>`;
    })
    .join(" ");
}

function seedChipsHTML(
  seeds: HistorySession["seeds"],
  titleOf: (workKey: string) => string,
  genreOf: (workKey: string) => GenreId,
): string {
  return seeds
    .map(
      (seed) =>
        `<span class="sb-seed-chip" style="--cover-bg:var(--g-${genreOf(seed.work_key)})"><span class="sb-seed-chip__swatch" style="width:12px;height:18px"></span><span class="serif t-small">${esc(titleOf(seed.work_key))}</span></span>`,
    )
    .join("");
}

export function historyHTML(
  sessions: HistorySession[],
  titleOf: (workKey: string) => string,
  genreOf: (workKey: string) => GenreId = () => "other",
  loadingDemo = false,
): string {
  if (!sessions.length) {
    return `<div class="sb-empty"><span class="sb-icon sb-icon--64 sb-icon--replay sb-empty__glyph"></span><h2 class="t-h3">No sessions yet</h2><p class="t-muted">Every time you ask for a recommendation, you'll find it here with its graph to replay.</p><a href="#/new">Go to the counter</a>${demoButtonHTML(loadingDemo)}</div>`;
  }
  const groups = new Map<string, { session: HistorySession; day: string; time: string }[]>();
  for (const session of sessions) {
    const { month, day, time } = formatSessionDate(session.at);
    const list = groups.get(month) ?? [];
    list.push({ session, day, time });
    groups.set(month, list);
  }
  return [...groups.entries()]
    .map(
      ([month, entries]) =>
        `<section aria-label="${esc(month)}"><h2 class="sc t-faint" style="margin-bottom:8px">${esc(month)}</h2><ol class="sb-hist">${entries
          .map(({ session: s, day, time }) => {
            const mode = s.mode === "taste" ? "By mood" : "From my books";
            const query = s.query.trim();
            return `<li><div class="sb-hist__row">
              <span class="sb-hist__date"><span class="serif" style="font-size:1.375rem;font-weight:500">${esc(day)}</span><span class="t-micro t-faint">${esc(time)}</span></span>
              <span class="sb-hist__what"><span class="sc t-faint">${mode}</span>${query ? `<span class="serif" style="font-style:italic;font-size:1.1875rem">“${esc(query)}”</span>` : ""}<span class="sb-seed-chips">${seedChipsHTML(s.seeds, titleOf, genreOf)}</span></span>
              <span class="g-inline t-small">${runsHTML(s)}</span>
              <span class="g-inline t-small t-muted"><span class="sb-icon sb-icon--16 sb-icon--add-book"></span>${s.liked} liked</span>
            </div></li>`;
          })
          .join("")}</ol></section>`,
    )
    .join("");
}

export function mountHistory(main: HTMLElement, params: URLSearchParams) {
  const forceEmpty = Boolean(params.get("empty"));
  let sessions: HistorySession[] = [];
  let loading = !forceEmpty;
  let error: string | null = null;
  let loadingDemo = false;
  let demoError: string | null = null;

  function render() {
    const body = loading
      ? `<p class="t-muted" role="status">Loading your sessions…</p>`
      : error
        ? `<div class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__body"><span class="sb-alert__title">Your sessions could not be loaded.</span><span class="sb-alert__text">${esc(error)}</span><span><button type="button" class="sb-btn sb-btn--primary sb-btn--sm" data-action="retry"><span class="sb-icon sb-icon--replay"></span>Try again</button></span></span></div>`
        : historyHTML(sessions, (key) => bookView(key).title, (key) => bookView(key).genre, loadingDemo);
    const colophonCount = loading
      ? "Loading sessions"
      : error
        ? "History unavailable"
        : `${sessions.length} ${sessions.length === 1 ? "session" : "sessions"} on this device`;
    main.className = "sb-main sb-main--narrow";
    main.innerHTML = `
      <header class="sb-screen-head"><span class="sc sb-eyebrow">History</span><h1 class="t-h1">Your sessions</h1><p class="t-muted">Every session stays on this device, with its graph and the bookseller's notebook to replay.</p></header>
      ${demoError ? demoErrorHTML(demoError) : ""}
      ${loadingDemo ? `<p class="t-muted" role="status">Loading demo sessions…</p>` : ""}
      ${body}
      <footer class="colophon"><span class="sc">Colophon</span><span>${colophonCount} — catalogue <span class="t-mono">${esc(catalogueStatus().version ?? "—")}</span></span></footer>`;
  }

  async function load() {
    loading = true;
    error = null;
    render();
    try {
      const loaded = await userStore().history();
      if (!main.isConnected) return;
      const seedKeys = [...new Set(loaded.flatMap((s) => s.seeds.map((seed) => seed.work_key)))];
      if (seedKeys.length) {
        try {
          await getBooks(seedKeys);
        } catch {
          void 0;
        }
      }
      if (!main.isConnected) return;
      sessions = loaded;
      loading = false;
      render();
    } catch (err) {
      if (!main.isConnected) return;
      loading = false;
      error = err instanceof Error ? err.message : String(err);
      render();
    }
  }

  async function loadDemo() {
    if (loadingDemo) return;
    loadingDemo = true;
    demoError = null;
    render();
    try {
      const outcome = await loadDemoSessions(relateClient());
      if (!main.isConnected) return;
      if (!outcome.ok) {
        loadingDemo = false;
        demoError = outcome.message;
        render();
        return;
      }
      await loadUser();
      if (!main.isConnected) return;
      loadingDemo = false;
      await load();
    } catch (err) {
      if (!main.isConnected) return;
      loadingDemo = false;
      demoError = err instanceof Error ? err.message : String(err);
      render();
    }
  }

  main.onclick = (e) => {
    const target = e.target as HTMLElement;
    if (target.closest("[data-action='retry']")) void load();
    if (target.closest("[data-action='load-demo']")) void loadDemo();
  };

  if (forceEmpty) render();
  else void load();
}
