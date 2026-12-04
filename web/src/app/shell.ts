import { state, privacyState } from "./state";
import { catalogueStatus } from "./catalogue";
import { esc } from "../lib/explain";

export type NavKey = "new" | "library" | "history" | "profile" | "explore" | "settings";

const NAV: [NavKey, string, string, string][] = [
  ["new", "New session", "#/new", "new-session"],
  ["library", "My library", "#/library", "stamp"],
  ["history", "History", "#/history", "replay"],
  ["profile", "Profile", "#/profile", "profile"],
  ["explore", "Explore the graph", "#/explore", "tog"],
  ["settings", "Settings", "#/settings", "settings"],
];

function privacyHTML(compact = false) {
  const p = privacyState();
  const name = { openrouter: "OpenRouter", ollama: "Ollama", "openai-compatible": "Custom endpoint", none: "" }[state.provider];
  const [icon, label] = p === "remote" ? ["outbound", `LLM on · ${name}`] : p === "local-llm" ? ["on-device", `Local LLM · ${name}`] : ["on-device", "Everything on device"];
  const version = catalogueStatus().version;
  return `<a class="sb-privacy ${compact ? "sb-privacy--compact" : ""}" data-state="${p}" href="#/settings?section=privacy" aria-label="Privacy: ${label}. Open privacy settings.">
    <span class="sb-privacy__state"><span class="sb-icon sb-icon--${icon}"></span><span>${label}</span></span>${compact || !version ? "" : `<span class="sb-privacy__version">${esc(version)}</span>`}</a>`;
}

/** Desktop: left sidebar. Phone (≤720 px): a top bar (logo + privacy) and a bottom tab bar. */
export function shellHTML(active: NavKey): string {
  const links = NAV.map(([k, l, h, i]) => `<li><a href="${h}" ${k === active ? 'aria-current="page"' : ""}><span class="sb-icon sb-icon--${i}"></span><span class="sb-nav__label">${l}</span></a></li>`).join("");
  return `<header class="sb-topbar"><a class="sb-brand" href="#/new"><span class="sb-icon sb-icon--logo" role="img" aria-label="Sottobanco"></span><span class="sb-brand__name">Sottobanco</span></a>${privacyHTML(true)}</header>
  <nav class="sb-sidebar" aria-label="Main">
    <a class="sb-brand" href="#/new"><span class="sb-icon sb-icon--logo" role="img" aria-label="Sottobanco logo"></span><span class="sb-brand__name">Sottobanco</span></a>
    <ul class="sb-nav">${links}</ul>
    ${privacyHTML()}
  </nav>`;
}
