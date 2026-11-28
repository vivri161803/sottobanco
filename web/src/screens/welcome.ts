// First launch: download the catalogue snapshot, import it, build the search indexes. Also the unsupported-browser screen.
import { state } from "../app/state";
import { catalogueStatus, onCatalogueChange, retryCatalogue, startCatalogue } from "../app/catalogue";
import { esc } from "../lib/explain";
import { STORE_LOCKED_MESSAGE } from "../core/relateService";

export function catalogueErrorAlert(error: string): { title: string; text: string; retry: boolean } {
  if (error === STORE_LOCKED_MESSAGE) return { title: STORE_LOCKED_MESSAGE, text: "", retry: false };
  return { title: "The catalogue could not be set up.", text: `${error} Check your connection and try again.`, retry: true };
}

const PHASES = ["Downloading the catalogue", "Setting the catalogue up on your device", "Preparing search"];

export function isSupportedBrowser(): boolean {
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands ?? [];
  return brands.some((b) => /Chrom/.test(b.brand)) || /Chrome\//.test(navigator.userAgent);
}

export const PITCH = "Recent books picked for you. Pixie runs entirely on your device; ToG and LLM explanations are optional and send data only to the service you choose.";

const head = `<header class="sb-welcome__head">
  <span class="sb-icon sb-icon--64 sb-icon--logo" role="img" aria-label="Sottobanco logo"></span>
  <h1 class="t-display">Sottobanco</h1>
  <p class="t-note t-muted" style="font-size:1.375rem;line-height:1.875rem">${esc(PITCH)}</p>`;

export function mountUnsupported(main: HTMLElement) {
  main.className = "sb-welcome";
  main.innerHTML = `${head}</header>
    <section class="sb-welcome__card">
      <h2 class="t-h3">Sottobanco needs Chrome.</h2>
      <p class="t-muted">It keeps the whole catalogue and a graph database inside the browser, using features only Chrome has today. Nothing is wrong with your browser.</p>
      <p><a class="sb-btn" href="https://www.google.com/chrome/">Open in Chrome</a></p>
    </section>`;
}

export function mountWelcome(main: HTMLElement) {
  main.className = "sb-welcome";
  const mb = (bytes: number) => Math.max(1, Math.round(bytes / 1_000_000));
  const render = () => {
    const status = catalogueStatus();
    const current = status.current;
    const failed = status.error !== null;
    const done = status.ready;
    const values = [status.progress.download, status.progress.import, status.progress.index];
    const firstOpen = values.findIndex((v) => v < 100);
    const alert = failed ? catalogueErrorAlert(status.error ?? "") : null;
    const meta = current ? `${esc(current.version)} · ${mb(current.size_bytes)} MB · ${current.works.toLocaleString("en")} books` : status.version ? esc(status.version) : "";
    main.innerHTML = `${head}
      <p class="sb-welcome__lede">I'm downloading the catalogue once. After that Sottobanco works offline, and your library, profile and history never leave this device.</p></header>
      <section class="sb-welcome__card" aria-labelledby="dl">
        <div class="g-between"><h2 id="dl" class="sc">The catalogue</h2><span class="t-micro t-mono t-muted">${meta}</span></div>
        <ol class="sb-phases">${PHASES.map((label, i) => {
          const pct = done ? 100 : values[i]; const phase = pct >= 100 ? "done" : i === firstOpen ? "active" : "waiting";
          const shown = phase === "done" ? "done" : phase === "active" ? (i === 0 && current ? `${Math.round((pct / 100) * mb(current.size_bytes))} MB` : `${pct}%`) : "waiting";
          return `<li class="sb-phase" data-state="${failed && phase === "active" ? "error" : phase}"><span class="sb-phase__dot" aria-hidden="true"></span>
            <span class="sb-phase__body"><span class="sb-phase__label">${label}</span><span class="sb-phase__track" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></span></span>
            <span class="sb-phase__status">${shown}</span></li>`;
        }).join("")}</ol>
        ${alert ? `<div class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__body"><span class="sb-alert__title">${esc(alert.title)}</span>${alert.text ? `<span class="sb-alert__text">${esc(alert.text)}</span>` : ""}${alert.retry ? `<span><button class="sb-btn sb-btn--primary sb-btn--sm" data-action="retry"><span class="sb-icon sb-icon--replay"></span>Try again</button></span>` : ""}</span></div>`
          : done ? `<div class="sb-welcome__done" role="status"><span class="g-inline serif" style="font-size:1.125rem"><span class="sb-icon sb-icon--24 sb-icon--on-device"></span>All set. Everything you need is on this device.</span><a class="sb-btn sb-btn--primary sb-btn--lg" href="${state.onboarded ? "#/new" : "#/onboarding"}">Continue</a></div>`
          : `<p class="t-small t-faint" role="status">You can leave this tab open; it takes about a minute on a normal connection.</p>`}
      </section>
      <p class="t-small t-faint" style="text-align:center">Sottobanco works in Chrome.</p>`;
  };
  main.onclick = (e) => { if ((e.target as HTMLElement).closest("[data-action='retry']")) { void retryCatalogue(); render(); } };
  const stop = onCatalogueChange(() => { if (catalogueStatus().ready) state.catalogueReady = true; render(); });
  window.addEventListener("hashchange", stop, { once: true });
  void startCatalogue();
  render();
}
