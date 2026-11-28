// Settings: reading, language model (provider, endpoint, key, model, test), what leaves the device, catalogue.
import { state, privacyState, setLlmSettings, type Provider } from "../app/state";
import { endpointOf, testConnection, type LlmSettings } from "../core/llm";
import { langName } from "../data/genres";
import { esc } from "../lib/explain";
import { seedWeights, formatNum, MIN_SEEDS, MAX_SEEDS } from "../lib/weights";
import { catalogueFacts, catalogueStatus, checkCatalogueUpdate, onCatalogueChange } from "../app/catalogue";

export const PROVIDERS: [Exclude<Provider, "none">, string, string, string, string][] = [
  ["openrouter", "outbound", "OpenRouter", "Your key, a hosted model. Fast; titles and paths leave this device.", "openai/gpt-4.1-mini"],
  ["ollama", "on-device", "Ollama", "A model running on this computer. Nothing leaves.", "qwen2.5:7b-instruct"],
  ["openai-compatible", "outbound", "Custom endpoint", "Any OpenAI-compatible service at the URL you give. On this computer, nothing leaves.", ""],
  ["webllm", "on-device", "WebLLM", "A small model inside the browser. Slowest; nothing leaves.", "Llama-3.2-3B-Instruct-q4f16"],
];

export function persistenceText(persisted: boolean | null): string {
  if (persisted === true) return "Chrome keeps Sottobanco's data on this device, even when space runs low.";
  if (persisted === false) return "Chrome has not made storage persistent: it may clear Sottobanco's data if the disk fills up.";
  return "Checking whether Chrome keeps Sottobanco's data…";
}

const remembered = new Map<Provider, LlmSettings>();

function switchProvider(next: Provider): LlmSettings {
  const current = state.llm;
  if (current.provider !== "none") remembered.set(current.provider, current);
  if (next === "none") return { ...current, provider: "none" };
  const back = remembered.get(next);
  if (back) return { ...back, provider: next };
  const lastReal = [...remembered.keys()].pop();
  if (current.provider === "none" && lastReal === next) return { ...current, provider: next };
  return { provider: next, baseUrl: "", model: PROVIDERS.find((x) => x[0] === next)?.[4] ?? "", apiKey: "" };
}

export function mountSettings(main: HTMLElement, params: URLSearchParams, rerenderShell: () => void) {
  let test: { state: "idle" | "testing" } | { state: "ok"; model: string; ms: number } | { state: "fail"; error: string } = { state: "idle" };
  let checking = false;
  let catNote = "";
  let active = true;

  function render() {
    const cur = PROVIDERS.find((p) => p[0] === state.provider);
    const remote = privacyState() === "remote"; const none = state.provider === "none";
    const to = remote ? (cur?.[2] ?? "The model service") : "This device";
    const llm = state.llm;
    const needsKey = state.provider === "openrouter" || state.provider === "openai-compatible";
    const placeholder = state.provider === "openai-compatible" ? "https://…/v1" : endpointOf({ provider: state.provider, baseUrl: "" });
    const rows: [string, string, string][] = [
      ["Pixie, notes from the graph", "Nothing", "—"],
      ["The bookseller's notes on Pixie", "Titles, authors, short descriptions of the 10 books, your starting books, the claims", none ? "— (no model)" : to],
      ["ToG", "Your sentence, titles of your starting books, paths, candidates with short descriptions", none ? "— (no model)" : to],
      ["The bookseller's memory", "A summary of past sessions", none ? "— (no model)" : to],
      ["Search by mood", "Nothing", "—"],
    ];
    const w = seedWeights(state.seedsPerSession);
    const st = catalogueStatus();
    const facts = catalogueFacts(st.current, st.version);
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
        <div class="sb-choice sb-choice--4" role="radiogroup" aria-label="Provider">${PROVIDERS.map(([id, icon, name, desc]) => `
          <button class="sb-choice__opt" role="radio" aria-checked="${state.provider === id}" data-provider="${id}"><span class="sb-choice__title g-inline"><span class="sb-icon sb-icon--${icon}"></span>${name}</span><span class="t-small t-muted">${desc}</span></button>`).join("")}</div>
        ${none ? `<p class="t-muted">No model is set up: Pixie and the notes from the graph work as usual. <button class="sb-link-btn" data-provider="openrouter">Set one up</button></p>` : `
        <div class="sb-three">
          <div class="sb-field"><label class="sb-field__label" for="ep">Endpoint</label><input id="ep" class="sb-input t-mono" data-llm-field="baseUrl" value="${esc(llm.baseUrl)}" placeholder="${esc(placeholder)}" autocomplete="off"></div>
          ${needsKey ? `<div class="sb-field"><label class="sb-field__label" for="key">Key · saved only in this browser</label><input id="key" class="sb-input t-mono" type="password" data-llm-field="apiKey" value="${esc(llm.apiKey)}" autocomplete="off"></div>` : "<span></span>"}
          <div class="sb-field"><label class="sb-field__label" for="model">Model</label><input id="model" class="sb-input t-mono" data-llm-field="model" value="${esc(llm.model)}" placeholder="${esc(cur?.[4] ?? "")}" autocomplete="off"></div>
        </div>
        <div class="g-wrap">${state.provider === "webllm" ? `<span class="t-small t-muted">WebLLM runs inside the browser; it arrives in a later version.</span>` : `<button class="sb-btn" data-action="test" ${test.state === "testing" ? "disabled" : ""}>${test.state === "testing" ? "Testing…" : "Test connection"}</button>`}
          ${test.state === "ok" ? `<span role="status" class="g-inline t-small"><span class="sb-kind sb-kind--subject" style="background:var(--node-subject)"></span>Connected · ${esc(test.model || "default model")} · ${test.ms} ms</span>` : ""}
          ${test.state === "fail" ? `<span role="alert" class="t-small" style="color:var(--accent-strong)">${esc(test.error)}</span>` : ""}
          <button class="sb-link-btn" style="color:var(--ink-2)" data-provider="none">Turn the model off</button></div>`}
      </section>

      <section id="privacy" class="g-section sb-rule-top"><h2 class="t-h2 g-inline"><span class="sb-icon sb-icon--24 sb-icon--${remote ? "outbound" : "on-device"}"></span>What leaves this device</h2>
        <p class="t-small t-muted">${remote ? `With ${esc(to)}, some features send text out of this device. Pixie and the search never do.` : "Nothing leaves this device."}</p>
        <div style="overflow-x:auto"><table class="sb-table"><thead><tr><th scope="col">Feature</th><th scope="col">What leaves</th><th scope="col">To</th></tr></thead>
        <tbody>${rows.map(([f, what, t]) => `<tr><td>${f}</td><td class="t-muted">${what}</td><td ${remote && t === to ? 'style="color:var(--accent-strong);font-weight:500"' : ""}>${esc(t)}</td></tr>`).join("")}</tbody></table></div>
      </section>

      <section id="catalogue" class="g-section sb-rule-top"><h2 class="t-h2">Catalogue</h2>
        <dl class="sb-facts"><div><dt>Version</dt><dd class="t-mono">${esc(facts?.version ?? "—")}</dd></div><div><dt>Built</dt><dd>${esc(facts?.built ?? "—")}</dd></div><div><dt>Books</dt><dd>${esc(facts?.books ?? "—")}</dd></div><div><dt>Nodes · edges</dt><dd>${esc(facts?.nodesEdges ?? "—")}</dd></div></dl>
        <div class="g-wrap"><button class="sb-btn" data-action="catalogue" ${checking ? "disabled" : ""}>${checking ? "Checking…" : "Check for updates"}</button>
          <span role="status" class="t-small t-muted">${esc(catNote)}</span></div>
        <p class="t-small t-muted" role="status" data-persistence>${persistenceText(st.persisted)}</p>
        <p class="t-small t-faint">Updating the catalogue never touches your library or your history.</p>
      </section>
      <footer class="colophon"><span class="sc">Colophon</span><span>Sottobanco 0.1 · Chrome · catalogue <span class="t-mono">${esc(facts?.version ?? "—")}</span></span></footer>`;
    const section = params.get("section"); if (section) main.querySelector(`#${section}`)?.scrollIntoView({ block: "start" });
  }
  main.onclick = (e) => {
    const t = e.target as HTMLElement;
    const seeds = t.closest<HTMLElement>("[data-seeds]")?.dataset.seeds;
    if (seeds) { state.seedsPerSession = Math.min(MAX_SEEDS, Math.max(MIN_SEEDS, state.seedsPerSession + Number(seeds))); params.delete("section"); return render(); }
    const p = t.closest<HTMLElement>("[data-provider]")?.dataset.provider as Provider | undefined;
    if (p) {
      if (p !== state.provider) setLlmSettings(switchProvider(p));
      test = { state: "idle" }; params.delete("section"); rerenderShell(); return render();
    }
    if (t.closest("[data-action='test']")) {
      params.delete("section");
      test = { state: "testing" };
      render();
      const tested = state.llm;
      void testConnection(tested, (input, init) => fetch(input, init)).then((result) => {
        if (!active || state.llm !== tested) return;
        test = result.ok ? { state: "ok", model: result.model, ms: result.ms } : { state: "fail", error: result.error };
        render();
      });
      return;
    }
    if (t.closest("[data-action='catalogue']")) {
      params.delete("section");
      if (checking) return;
      checking = true;
      catNote = "";
      render();
      void checkCatalogueUpdate().then((fetched) => {
        if (!active) return;
        checking = false;
        if (!fetched) catNote = "Could not check for updates.";
        else if (fetched.version === catalogueStatus().version) catNote = "You have the latest catalogue.";
        else catNote = `A new catalogue is available: ${fetched.version}. Updating arrives in a later version.`;
        render();
      });
    }
  };
  main.oninput = (e) => {
    const field = (e.target as HTMLElement).dataset?.llmField as "baseUrl" | "model" | "apiKey" | undefined;
    if (!field) return;
    setLlmSettings({ ...state.llm, [field]: (e.target as HTMLInputElement).value.trim() });
    test = { state: "idle" };
    if (field === "baseUrl") rerenderShell();
  };
  main.onchange = (e) => {
    if ((e.target as HTMLElement).dataset?.llmField !== "baseUrl") return;
    params.delete("section");
    render();
  };
  const stop = onCatalogueChange(() => {
    const line = main.querySelector<HTMLElement>("[data-persistence]");
    if (line) line.textContent = persistenceText(catalogueStatus().persisted);
  });
  window.addEventListener("hashchange", () => { active = false; stop(); }, { once: true });
  render();
}
