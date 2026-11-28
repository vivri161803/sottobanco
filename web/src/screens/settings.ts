// Settings: reading, language model (provider, endpoint, key, model, test), what leaves the device, catalogue.
import { state, type Provider } from "../app/state";
import { langName } from "../data/genres";
import { esc } from "../lib/explain";
import { seedWeights, formatNum, MIN_SEEDS, MAX_SEEDS } from "../lib/weights";
import { catalogueStatus, onCatalogueChange } from "../app/catalogue";

const PROVIDERS: [Exclude<Provider, "none">, string, string, string, string, string][] = [
  ["openrouter", "outbound", "OpenRouter", "Your key, a hosted model. Fast; titles and paths leave this device.", "https://openrouter.ai/api/v1", "openai/gpt-4.1-mini"],
  ["ollama", "on-device", "Ollama", "A model running on this computer. Nothing leaves.", "http://localhost:11434/v1", "qwen2.5:7b-instruct"],
  ["webllm", "on-device", "WebLLM", "A small model inside the browser. Slowest; nothing leaves.", "webllm://local", "Llama-3.2-3B-Instruct-q4f16"],
];

export function persistenceText(persisted: boolean | null): string {
  if (persisted === true) return "Chrome keeps Sottobanco's data on this device, even when space runs low.";
  if (persisted === false) return "Chrome has not made storage persistent: it may clear Sottobanco's data if the disk fills up.";
  return "Checking whether Chrome keeps Sottobanco's data…";
}

export function mountSettings(main: HTMLElement, params: URLSearchParams, rerenderShell: () => void) {
  let test: "idle" | "ok" | "fail" = "idle"; let cat: 0 | 1 | 2 = 0;

  function render() {
    const cur = PROVIDERS.find((p) => p[0] === state.provider);
    const remote = state.provider === "openrouter"; const none = state.provider === "none";
    const to = remote ? "OpenRouter" : "This device";
    const rows: [string, string, string][] = [
      ["Pixie, notes from the graph", "Nothing", "—"],
      ["The bookseller's notes on Pixie", "Titles, authors, short descriptions of the 10 books, your starting books, the claims", none ? "— (no model)" : to],
      ["ToG", "Your sentence, titles of your starting books, paths, candidates with short descriptions", none ? "— (no model)" : to],
      ["The bookseller's memory", "A summary of past sessions", none ? "— (no model)" : to],
      ["Search by mood", "Nothing", "—"],
    ];
    const w = seedWeights(state.seedsPerSession);
    main.className = "sb-main sb-main--narrow";
    main.innerHTML = `
      <header class="sb-screen-head"><span class="sc sb-eyebrow">Settings</span><h1 class="t-h1">How Sottobanco works for you</h1>
        <nav class="g-wrap t-small" aria-label="Sections" style="gap:18px"><a href="#/settings?section=reading">Reading</a><a href="#/settings?section=llm">Language model</a><a href="#/settings?section=privacy">Privacy</a><a href="#/settings?section=catalogue">Catalogue</a></nav></header>

      <section id="reading" class="g-section sb-rule-top"><h2 class="t-h2">Reading</h2>
        <div class="sb-kv"><strong class="t-small">Starting books per session</strong>
          <span class="g-inline"><button class="sb-btn sb-btn--sm" data-seeds="-1" aria-label="Fewer" ${state.seedsPerSession <= MIN_SEEDS ? "disabled" : ""}>−</button><span class="serif" style="font-size:1.5rem;min-width:28px;text-align:center" aria-live="polite">${state.seedsPerSession}</span><button class="sb-btn sb-btn--sm" data-seeds="1" aria-label="More" ${state.seedsPerSession >= MAX_SEEDS ? "disabled" : ""}>+</button><span class="t-small t-faint">between 3 and 10 · weights ${w.map((x) => formatNum(x)).join(" · ")}</span></span>
          <strong class="t-small">Languages</strong><span class="t-small t-muted">${state.languages.map((c) => esc(langName(c))).join(", ") || "none"} · ${state.languagesStrict ? "only these" : "prefer these"} · <a href="#/profile">change in Profile</a></span>
          <strong class="t-small">Genres</strong><span class="t-small t-muted">${state.genres.length} chosen · <a href="#/profile">change in Profile</a></span></div>
      </section>

      <section id="llm" class="g-section sb-rule-top"><h2 class="t-h2 g-inline"><span class="sb-icon sb-icon--24 sb-icon--tog"></span>Language model</h2>
        <div class="sb-choice sb-choice--3" role="radiogroup" aria-label="Provider">${PROVIDERS.map(([id, icon, name, desc]) => `
          <button class="sb-choice__opt" role="radio" aria-checked="${state.provider === id}" data-provider="${id}"><span class="sb-choice__title g-inline"><span class="sb-icon sb-icon--${icon}"></span>${name}</span><span class="t-small t-muted">${desc}</span></button>`).join("")}</div>
        ${none ? `<p class="t-muted">No model is set up: Pixie and the notes from the graph work as usual. <button class="sb-link-btn" data-provider="openrouter">Set one up</button></p>` : `
        <div class="sb-three">
          <div class="sb-field"><label class="sb-field__label" for="ep">Endpoint</label><input id="ep" class="sb-input t-mono" value="${cur![4]}"></div>
          ${remote ? `<div class="sb-field"><label class="sb-field__label" for="key">Key · saved only in this browser</label><input id="key" class="sb-input t-mono" type="password" value="sk-or-v1-example"></div>` : "<span></span>"}
          <div class="sb-field"><label class="sb-field__label" for="model">Model</label><select id="model" class="sb-input"><option>${cur![5]}</option></select></div>
        </div>
        <div class="g-wrap"><button class="sb-btn" data-action="test">Test connection</button>
          ${test === "ok" ? `<span role="status" class="g-inline t-small"><span class="sb-kind sb-kind--subject" style="background:var(--node-subject)"></span>Connected · ${cur![5]} · ${remote ? "420 ms" : "1.9 s"}</span>` : ""}
          ${test === "fail" ? `<span role="alert" class="t-small" style="color:var(--accent-strong)">${remote ? "That key isn't valid. Nothing was sent apart from the check itself." : `Nothing is answering on ${cur![4]}. Start it, then test again.`}</span>` : ""}
          <button class="sb-link-btn" style="color:var(--ink-2)" data-provider="none">Turn the model off</button></div>`}
      </section>

      <section id="privacy" class="g-section sb-rule-top"><h2 class="t-h2 g-inline"><span class="sb-icon sb-icon--24 sb-icon--${remote ? "outbound" : "on-device"}"></span>What leaves this device</h2>
        <p class="t-small t-muted">${remote ? "With OpenRouter, some features send text out of this device. Pixie and the search never do." : "Nothing leaves this device."}</p>
        <div style="overflow-x:auto"><table class="sb-table"><thead><tr><th scope="col">Feature</th><th scope="col">What leaves</th><th scope="col">To</th></tr></thead>
        <tbody>${rows.map(([f, what, t]) => `<tr><td>${f}</td><td class="t-muted">${what}</td><td ${t === "OpenRouter" ? 'style="color:var(--accent-strong);font-weight:500"' : ""}>${t}</td></tr>`).join("")}</tbody></table></div>
      </section>

      <section id="catalogue" class="g-section sb-rule-top"><h2 class="t-h2">Catalogue</h2>
        <dl class="sb-facts"><div><dt>Version</dt><dd class="t-mono">ol-2025-2026-v1</dd></div><div><dt>Built</dt><dd>28 November 2026</dd></div><div><dt>Books</dt><dd>41,206</dd></div><div><dt>Nodes · edges</dt><dd>68,930 · 312,447</dd></div></dl>
        <div class="g-wrap"><button class="sb-btn" data-action="catalogue" ${cat === 2 ? "disabled" : ""}>${["Check for updates", "Update to ol-2025-2026-v2", "Updating…"][cat]}</button>
          <span role="status" class="t-small t-muted">${["You have the latest catalogue · checked today, 09:12.", "A new catalogue is available: ol-2025-2026-v2 · 39 MB.", "Setting up ol-2025-2026-v2 on your device."][cat]}</span>
          ${cat === 2 ? `<span class="sb-replay__track" style="width:200px;flex:none;--p:.58" role="progressbar" aria-label="Update progress" aria-valuenow="58" aria-valuemin="0" aria-valuemax="100"><span class="sb-replay__fill"></span></span>` : ""}</div>
        <p class="t-small t-muted" role="status" data-persistence>${persistenceText(catalogueStatus().persisted)}</p>
        <p class="t-small t-faint">Updating the catalogue never touches your library or your history.</p>
      </section>
      <footer class="colophon"><span class="sc">Colophon</span><span>Sottobanco 0.1 · Chrome · catalogue <span class="t-mono">ol-2025-2026-v1</span></span></footer>`;
    const section = params.get("section"); if (section) main.querySelector(`#${section}`)?.scrollIntoView({ block: "start" });
  }
  main.onclick = (e) => {
    const t = e.target as HTMLElement;
    const seeds = t.closest<HTMLElement>("[data-seeds]")?.dataset.seeds;
    if (seeds) { state.seedsPerSession = Math.min(MAX_SEEDS, Math.max(MIN_SEEDS, state.seedsPerSession + Number(seeds))); params.delete("section"); return render(); }
    const p = t.closest<HTMLElement>("[data-provider]")?.dataset.provider as Provider | undefined;
    if (p) { state.provider = p; test = "idle"; params.delete("section"); rerenderShell(); return render(); }
    if (t.closest("[data-action='test']")) { test = test === "ok" ? "fail" : "ok"; params.delete("section"); return render(); }
    if (t.closest("[data-action='catalogue']")) { cat = ((cat + 1) % 3) as 0 | 1 | 2; params.delete("section"); render(); if (cat === 2) setTimeout(() => { cat = 0; render(); }, 2500); }
  };
  const stop = onCatalogueChange(() => {
    const line = main.querySelector<HTMLElement>("[data-persistence]");
    if (line) line.textContent = persistenceText(catalogueStatus().persisted);
  });
  window.addEventListener("hashchange", stop, { once: true });
  render();
}
