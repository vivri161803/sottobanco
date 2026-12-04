// App entry: hash router + shell.
// Routes: #/welcome, #/onboarding, #/unsupported (full-bleed); #/new, #/run/:id?algo=, #/compare/:id,
// #/library, #/history, #/profile, #/explore, #/settings, #/states (with the shell).
import { shellHTML, type NavKey } from "./shell";
import { state } from "./state";
import { routeFor } from "./startRoute";
import { catalogueStatus, startCatalogue } from "./catalogue";
import { loadUser } from "./userState";
import { mountWelcome, mountUnsupported, isSupportedBrowser } from "../screens/welcome";
import { mountOnboarding } from "../screens/onboarding";
import { mountCounter } from "../screens/counter";
import { mountRun } from "../screens/run";
import { mountCompare } from "../screens/compare";
import { mountLibrary } from "../screens/library";
import { mountHistory } from "../screens/history";
import { mountProfile } from "../screens/profile";
import { mountExplore } from "../screens/explore";
import { mountSettings } from "../screens/settings";
import { mountStates } from "../screens/states";

const app = document.getElementById("app")!;
const FULL_BLEED = new Set(["welcome", "onboarding", "unsupported"]);

function route() {
  const redirect = routeFor(location.hash, { supported: isSupportedBrowser(), onboarded: state.onboarded });
  if (redirect) { location.replace(redirect); return; }
  const raw = location.hash.slice(1);
  const [path, query = ""] = raw.split("?");
  const parts = path.split("/").filter(Boolean);
  const params = new URLSearchParams(query);
  const page = parts[0] ?? "new";

  if (FULL_BLEED.has(page)) {
    app.className = "sb-bleed";
    app.innerHTML = `<main id="view" tabindex="-1"></main>`;
    const main = document.getElementById("view")!;
    if (page === "welcome") mountWelcome(main);
    else if (page === "onboarding") mountOnboarding(main, params);
    else mountUnsupported(main);
  } else {
    const nav: NavKey = page === "run" || page === "compare" ? "history" : (["library", "history", "profile", "explore", "settings"].includes(page) ? page as NavKey : "new");
    const paint = () => { app.className = "sb-shell"; const keep = document.getElementById("view"); app.innerHTML = shellHTML(nav); if (keep) app.appendChild(keep); };
    app.className = "sb-shell";
    app.innerHTML = shellHTML(nav) + `<main id="view" class="sb-main" tabindex="-1"></main>`;
    const main = document.getElementById("view")!;
    switch (page) {
      case "run": mountRun(main, params, parts[1]); break;
      case "compare": mountCompare(main, parts[1] ? decodeURIComponent(parts[1]) : undefined); break;
      case "library": mountLibrary(main); break;
      case "history": mountHistory(main, params); break;
      case "profile": mountProfile(main); break;
      case "explore": mountExplore(main); break;
      case "settings": mountSettings(main, params, paint); break;
      case "states": mountStates(main); break;
      default: mountCounter(main);
    }
  }
  const main = document.getElementById("view")!;
  main.focus({ preventScroll: true });
  if (!params.has("section")) window.scrollTo(0, 0);
}

window.addEventListener("hashchange", route);
async function start() {
  await startCatalogue();
  if (!catalogueStatus().ready) return;
  try {
    await loadUser();
  } catch {
    state.onboarded = false;
  }
  if (state.onboarded && ["", "#/welcome", "#/onboarding"].includes(location.hash.split("?")[0])) location.replace("#/new");
  else route();
}

if (isSupportedBrowser()) void start();
route();
