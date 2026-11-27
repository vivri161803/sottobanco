// App entry: hash router + shell. Routes: #/new, #/run/:id?algo=, #/compare/:id, and step-3 placeholders.
import { sidebarHTML, type NavKey } from "./shell";
import { state } from "./state";
import { mountCounter } from "../screens/counter";
import { mountRun } from "../screens/run";
import { mountCompare } from "../screens/compare";

const app = document.getElementById("app")!;

function placeholder(main: HTMLElement, title: string) {
  main.className = "sb-main sb-main--narrow";
  main.innerHTML = `<header class="sb-screen-head"><span class="sc sb-eyebrow">Sottobanco</span><h1 class="t-h1">${title}</h1></header>
    <div class="sb-empty"><span class="sb-empty__glyph" aria-hidden="true">¶</span><h2 class="t-h3">This page comes in step 3.</h2>
    <p class="t-muted">For now, start a new session or open the sample run.</p><span class="g-wrap"><a class="sb-btn sb-btn--primary" href="#/new">New session</a><a class="sb-btn" href="#/run/a?algo=both">Open the sample run</a></span></div>`;
}

function route() {
  const [path, query = ""] = (location.hash.slice(1) || "/new").split("?");
  const parts = path.split("/").filter(Boolean);
  const params = new URLSearchParams(query);
  const nav: NavKey = parts[0] === "run" || parts[0] === "compare" ? "history" : ((parts[0] as NavKey) ?? "new");
  app.innerHTML = sidebarHTML(nav, state.privacy) + `<main id="view" class="sb-main" tabindex="-1"></main>`;
  const main = document.getElementById("view")!;
  switch (parts[0]) {
    case "run": mountRun(main, params); break;
    case "compare": mountCompare(main); break;
    case "library": placeholder(main, "My library"); break;
    case "history": placeholder(main, "History"); break;
    case "profile": placeholder(main, "Profile"); break;
    case "settings": placeholder(main, "Settings"); break;
    default: mountCounter(main);
  }
  main.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

window.addEventListener("hashchange", route);
route();
