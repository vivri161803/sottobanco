import type { PrivacyState } from "../types";

export type NavKey = "new" | "library" | "history" | "profile" | "settings";

const NAV: [NavKey, string, string, string][] = [
  ["new", "New session", "#/new", "new-session"],
  ["library", "My library", "#/library", "stamp"],
  ["history", "History", "#/history", "replay"],
  ["profile", "Profile", "#/profile", "profile"],
  ["settings", "Settings", "#/settings", "settings"],
];

const PRIVACY: Record<PrivacyState, [string, string]> = {
  device: ["on-device", "Everything on device"],
  remote: ["outbound", "LLM on · OpenRouter"],
  "local-llm": ["on-device", "Local LLM · Ollama"],
};

export function sidebarHTML(active: NavKey, privacy: PrivacyState, catalogue = "ol-2025-2026-v1"): string {
  const [icon, label] = PRIVACY[privacy];
  return `<nav class="sb-sidebar" aria-label="Main">
    <a class="sb-brand" href="#/new"><span class="sb-icon sb-icon--logo" role="img" aria-label="Sottobanco logo"></span><span class="sb-brand__name">Sottobanco</span></a>
    <ul class="sb-nav">${NAV.map(([k, l, h, i]) => `<li><a href="${h}" ${k === active ? 'aria-current="page"' : ""}><span class="sb-icon sb-icon--${i}"></span>${l}</a></li>`).join("")}</ul>
    <a class="sb-privacy" data-state="${privacy}" href="#/settings"><span class="sb-privacy__state"><span class="sb-icon sb-icon--${icon}"></span>${label}</span><span class="sb-privacy__version">${catalogue}</span></a>
  </nav>`;
}
