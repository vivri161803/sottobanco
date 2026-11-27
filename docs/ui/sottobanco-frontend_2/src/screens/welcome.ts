// First launch: download the catalogue snapshot, import it, build the search indexes. Also the unsupported-browser screen.
import { state } from "../app/state";

const PHASES = ["Downloading the catalogue", "Setting the catalogue up on your device", "Preparing search"];
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function isSupportedBrowser(): boolean {
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands ?? [];
  return brands.some((b) => /Chrom/.test(b.brand)) || /Chrome\//.test(navigator.userAgent);
}

const head = `<header class="sb-welcome__head">
  <span class="sb-icon sb-icon--64 sb-icon--logo" role="img" aria-label="Sottobanco logo"></span>
  <h1 class="t-display">Sottobanco</h1>
  <p class="t-note t-muted" style="font-size:1.375rem;line-height:1.875rem">The best books for you from the last two years, without anyone knowing what you read.</p>`;

export function mountUnsupported(main: HTMLElement) {
  main.className = "sb-welcome";
  main.innerHTML = `${head}</header>
    <section class="sb-welcome__card">
      <h2 class="t-h3">Sottobanco needs Chrome.</h2>
      <p class="t-muted">It keeps the whole catalogue and a graph database inside the browser, using features only Chrome has today. Nothing is wrong with your browser.</p>
      <p><a class="sb-btn" href="https://www.google.com/chrome/">Open in Chrome</a></p>
    </section>`;
}

export function mountWelcome(main: HTMLElement, opts: { fail?: boolean } = {}) {
  let t = reduced() ? 300 : 0; let timer = 0; let failed = false;
  main.className = "sb-welcome";
  const render = () => {
    const done = t >= 300;
    main.innerHTML = `${head}
      <p class="sb-welcome__lede">I'm downloading the catalogue once. After that Sottobanco works offline, and your library, profile and history never leave this device.</p></header>
      <section class="sb-welcome__card" aria-labelledby="dl">
        <div class="g-between"><h2 id="dl" class="sc">The catalogue</h2><span class="t-micro t-mono t-muted">ol-2025-2026-v1 · 38 MB · 41,206 books</span></div>
        <ol class="sb-phases">${PHASES.map((label, i) => {
          const pct = Math.max(0, Math.min(100, t - i * 100)); const state = pct >= 100 ? "done" : pct > 0 ? "active" : "waiting";
          const status = state === "done" ? "done" : state === "active" ? (i === 0 ? `${Math.round(pct * 0.38)} MB` : `${pct}%`) : "waiting";
          return `<li class="sb-phase" data-state="${failed && state === "active" ? "error" : state}"><span class="sb-phase__dot" aria-hidden="true"></span>
            <span class="sb-phase__body"><span class="sb-phase__label">${label}</span><span class="sb-phase__track" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></span></span>
            <span class="sb-phase__status">${status}</span></li>`;
        }).join("")}</ol>
        ${failed ? `<div class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__body"><span class="sb-alert__title">The download stopped at ${Math.round(t * 0.38)} MB.</span><span class="sb-alert__text">Check your connection. I'll pick up from where it stopped, not from the start.</span><span><button class="sb-btn sb-btn--primary sb-btn--sm" data-action="retry"><span class="sb-icon sb-icon--replay"></span>Try again</button></span></span></div>`
          : done ? `<div class="sb-welcome__done" role="status"><span class="g-inline serif" style="font-size:1.125rem"><span class="sb-icon sb-icon--24 sb-icon--on-device"></span>All set. Everything you need is on this device.</span><a class="sb-btn sb-btn--primary sb-btn--lg" href="#/onboarding">Continue</a></div>`
          : `<p class="t-small t-faint" role="status">You can leave this tab open; it takes about a minute on a normal connection.</p>`}
      </section>
      <p class="t-small t-faint" style="text-align:center">Sottobanco works in Chrome.</p>`;
  };
  const tick = () => {
    t = Math.min(300, t + 2);
    if (opts.fail && t >= 42 && !failed) { failed = true; clearInterval(timer); }
    if (t >= 300) { clearInterval(timer); state.catalogueReady = true; }
    render();
  };
  main.onclick = (e) => { if ((e.target as HTMLElement).closest("[data-action='retry']")) { failed = false; opts.fail = false; timer = window.setInterval(tick, 60); render(); } };
  render();
  if (t < 300) timer = window.setInterval(tick, 60); else state.catalogueReady = true;
  window.addEventListener("hashchange", () => clearInterval(timer), { once: true });
}
