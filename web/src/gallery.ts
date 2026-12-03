// Component gallery (gallery.html): mounts covers and marks and wires the sample interactions.
// The functions here are meant to move into the real screens almost unchanged.

import { BOOKS, bookById, authorName, SESSION_A } from "./gallery/mock";
import { GENRES } from "./data/genres";
import { IMPRINTS } from "./data/imprints";
import { coverHTML, imprintFor, type CoverScheme } from "./lib/cover";
import { seedWeights, formatNum, MIN_SEEDS } from "./lib/weights";
import { nodeLook, edgeLook, C, type GraphMode, type NodeState, type EdgeKind } from "./lib/graph-style";
import type { Book, GenreId, NodeKind } from "./types";

const coverBook = (b: Book) => ({ ...b, authors: b.authors.map(authorName) });

const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];
const render = (key: string, html: string) => { const el = $(`[data-render="${key}"]`); if (el) el.innerHTML = html; };
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const icon = (name: string, size = "") => `<span class="sb-icon ${size} sb-icon--${name}"></span>`;

/* ---------- Icons and imprints ---------- */
const ICONS: [string, string, string][] = [
  ["pixie", "Pixie", "Random walk: Pixie option, badge, replay bar, graph tab."],
  ["tog", "ToG", "Bridges chosen and pruned: ToG option, badge, notebook, loading."],
  ["on-device", "On this device", "Privacy: everything on device, local LLM, “stays on this device” notes."],
  ["outbound", "Leaves the device", "Privacy: LLM on · OpenRouter, the first-call dialog."],
  ["replay", "Replay", "Replay the walk, try again, History in the sidebar."],
  ["add-book", "Add to library", "«I like it», «Use as a starting book», Add a book."],
  ["exclude-book", "Not for me", "«Not for me», the Excluded shelf, Restore."],
  ["stamp", "Ex libris", "My library in the sidebar, the library empty state."],
  ["new-session", "New session", "New session in the sidebar and the mobile bar."],
  ["profile", "Reader", "Profile in the sidebar: your reading profile."],
  ["settings", "Settings", "Settings in the sidebar: reading, LLM, privacy, catalogue."],
];
render("icons", ICONS.map(([n, name, use]) => `<div class="g-mark">${icon(n, "sb-icon--48")}<div class="g-stack" style="gap:6px"><strong class="t-small">${name}</strong><code class="t-micro t-muted">${n}.svg</code><span class="t-micro t-muted">${use}</span>
  <span class="g-mark__sizes">${icon(n, "sb-icon--24")}${icon(n)}${icon(n, "sb-icon--16")}<span style="color:var(--accent);display:flex">${icon(n)}</span></span></div></div>`).join(""));
render("imprints", IMPRINTS.map((name, i) => `<div class="g-imprint"><div class="g-imprint__tile"><span class="sb-icon sb-icon--48 sb-imprint--${i}"></span></div><span class="sc">${name}</span></div>`).join(""));

/* ---------- Covers ---------- */
const SCHEMES: [CoverScheme, string, string, string][] = [
  ["a", "OL1013W", "A · Classic", "Centred, short rule, imprint mark at the foot."],
  ["b", "OL1004W", "B · Flag", "Large title along a vertical rule."],
  ["c", "OL1011W", "C · Band", "Paper band near the foot."],
  ["d", "OL1022W", "D · Frame", "Hairline frame, italic title."],
];
render("schemes", SCHEMES.map(([s, id, name, desc]) =>
  `<figure class="g-figure">${coverHTML(coverBook(bookById(id)), "lg", s)}<figcaption><span class="sc">${name}</span><br><span class="g-cap">${desc} Imprint: ${imprintFor(bookById(id).title).name}.</span></figcaption></figure>`).join(""));

render("sizes", (["lg", "md", "sm"] as const).map((size) =>
  `<figure class="g-figure">${coverHTML(coverBook(bookById("OL1001W")), size)}<figcaption class="g-cap t-mono">${size}</figcaption></figure>`).join(""));

const oneOfEach = (Object.keys(GENRES) as GenreId[]).map((g) => BOOKS.find((b) => b.genre === g)!);
render("genres", oneOfEach.map((b) =>
  `<figure class="g-figure">${coverHTML(coverBook(b), "md")}<figcaption class="g-cap"><strong>${GENRES[b.genre].label}</strong><br>${esc(b.title)}</figcaption></figure>`).join(""));

/* ---------- Compact list ---------- */
const compactNotes: Record<string, [string, "llm" | "template", boolean?]> = {
  OL1005W: ["By the author of <cite>The Quiet Orbit</cite>, and another loneliness that eases letter by letter", "llm"],
  OL1018W: ["Because you picked <cite>Nordljus</cite>: shares the subject islands with <cite>Nordljus</cite>", "template", true],
  OL1023W: ["It is in the list Grief and renewal together with <cite>La stanza delle arance</cite>", "template"],
};
render("compact", SESSION_A.pixie.slice(1, 4).map((id, i) => {
  const b = bookById(id); const [note, src, fallback] = compactNotes[id];
  const score = [0.91, 0.84, 0.77][i];
  return `<li><article class="sb-rec" tabindex="0" aria-selected="${i === 0}" aria-labelledby="r-${id}">
    <span class="sb-rec__rank">${i + 2}</span>${coverHTML(coverBook(b), "sm")}
    <div class="sb-rec__main"><h3 class="sb-rec__title" id="r-${id}">${esc(b.title)}</h3>
      <span class="sb-rec__meta">${b.authors.map(authorName).join(", ")} · ${GENRES[b.genre].label}</span>
      <div class="sb-score" style="--v:${score}"><span class="sb-score__track"><span class="sb-score__fill"></span></span><span class="sb-score__value">${formatNum(score)}</span></div></div>
    <p class="sb-note sb-rec__wide">${note}<button class="sb-note__ref" aria-expanded="false" aria-label="Note 1">1</button>.</p>
    <div class="sb-rec__foot"><span class="sb-badge ${src === "llm" ? "sb-badge--llm" : "sb-badge--template"}">${src === "llm" ? "the bookseller's · LLM" : "from the graph · template"}</span>
      ${fallback ? `<span class="t-micro t-faint">The bookseller's note didn't match the graph: here is the one built from the graph.</span>` : ""}</div>
  </article></li>`;
}).join(""));

// Keyboard navigation in the list: up/down arrows move the selection (and the lit paths).
$("[data-render='compact']")?.addEventListener("keydown", (e) => {
  const items = $$<HTMLElement>(".sb-rec", e.currentTarget as HTMLElement);
  const i = items.indexOf(document.activeElement as HTMLElement);
  if (i < 0 || !["ArrowDown", "ArrowUp"].includes(e.key)) return;
  e.preventDefault();
  const next = items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length];
  items.forEach((el) => el.setAttribute("aria-selected", String(el === next)));
  next.focus();
});

/* ---------- data-cover placeholders ---------- */
$$("[data-cover]").forEach((el) => { el.outerHTML = coverHTML(coverBook(bookById(el.dataset.cover!)), (el.dataset.size as "sm" | "md" | "lg") ?? "md"); });

/* ---------- Margin note ---------- */
document.addEventListener("click", (e) => {
  const ref = (e.target as HTMLElement).closest<HTMLButtonElement>(".sb-note__ref[aria-controls]");
  if (!ref) return;
  const card = ref.closest(".sb-rec")!;
  const open = ref.getAttribute("aria-expanded") !== "true";
  $$<HTMLButtonElement>(".sb-note__ref[aria-controls]", card).forEach((r) => {
    const on = r === ref && open;
    r.setAttribute("aria-expanded", String(on));
    document.getElementById(r.getAttribute("aria-controls")!)!.hidden = !on;
  });
  setGraphMode(open ? "path" : "rest"); // in the product: light up path ref.dataset.path
});

/* ---------- I like it / Not for me, with undo ---------- */
const toast = $(".sb-toast")!;
const like = $<HTMLButtonElement>("[data-action='like']")!;
const likeLabel = $("[data-label]", like)!;
const showToast = (text: string) => { $("[data-toast-text]", toast)!.textContent = text; toast.hidden = false; };
const setLiked = (on: boolean) => { like.setAttribute("aria-pressed", String(on)); likeLabel.textContent = on ? "In your library" : "I like it"; };
like.addEventListener("click", () => {
  const on = like.getAttribute("aria-pressed") !== "true";
  setLiked(on);
  on ? showToast("Added to your library.") : (toast.hidden = true);
});
$("[data-action='dislike']")!.addEventListener("click", () => showToast("I won't suggest it again."));
$("[data-action='undo']")!.addEventListener("click", () => { toast.hidden = true; setLiked(false); });

/* ---------- Starting books ---------- */
let seeds = [...SESSION_A.seeds];
function renderSeeds() {
  const w = seedWeights(seeds.length);
  render("weights-label", `${seeds.length} books · weights ${w.map((x) => formatNum(x)).join(" · ")}`);
  render("seeds", seeds.map((id, i) => {
    const b = bookById(id);
    return `<div class="sb-seed"><div class="sb-seed__head">${coverHTML(coverBook(b), "md")}<span class="sb-seed__pos">${i + 1}</span></div>
      <span class="sb-seed__title">${esc(b.title)}</span><span class="sb-seed__author">${b.authors.map(authorName).join(", ")}</span>
      <div class="sb-score sb-score--accent" style="--v:${w[i] / w[0]}"><span class="sb-score__track"><span class="sb-score__fill"></span></span><span class="sb-score__value">${formatNum(w[i])}</span></div>
      <button class="sb-btn sb-btn--sm sb-btn--quiet" data-remove="${id}" aria-label="Remove ${esc(b.title)}">Remove</button></div>`;
  }).join(""));
  $("[data-seed-warning]")!.hidden = seeds.length >= MIN_SEEDS;
}
document.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  const rm = t.closest<HTMLElement>("[data-remove]");
  if (rm) { seeds = seeds.filter((s) => s !== rm.dataset.remove); renderSeeds(); }
  if (t.closest("[data-action='reset-seeds']")) { seeds = [...SESSION_A.seeds]; renderSeeds(); }
});
renderSeeds();

const ow = seedWeights(5);
render("seed-rows", SESSION_A.seeds.map((id, i) => {
  const b = bookById(id);
  return `<li class="sb-seed-row" ${i === 2 ? 'data-dragging="true"' : ""}>
    <button class="sb-seed-row__handle" aria-label="Drag to reorder ${esc(b.title)}"><svg width="10" height="16" aria-hidden="true"><g fill="currentColor"><circle cx="2" cy="2" r="1.5"/><circle cx="8" cy="2" r="1.5"/><circle cx="2" cy="8" r="1.5"/><circle cx="8" cy="8" r="1.5"/><circle cx="2" cy="14" r="1.5"/><circle cx="8" cy="14" r="1.5"/></g></svg></button>
    <span class="serif" style="color:var(--accent);font-size:18px">${i + 1}</span>${coverHTML(coverBook(b), "sm")}
    <span><span class="serif" style="font-weight:500">${esc(b.title)}</span><br><span class="t-micro t-muted">${b.authors.map(authorName).join(", ")}</span></span>
    <span class="sb-seed-row__w">${formatNum(ow[i])}</span></li>`;
}).join(""));

/* ---------- Algorithm picker ---------- */
let hasKey = true;
const algoOpts = $$<HTMLButtonElement>(".sb-algo__opt");
function syncAlgo(pick?: HTMLButtonElement) {
  algoOpts.forEach((o) => {
    const disabled = o.hasAttribute("data-needs-key") && !hasKey;
    o.setAttribute("aria-disabled", String(disabled));
    $(".sb-algo__cta", o)?.toggleAttribute("hidden", !disabled);
  });
  const current = pick ?? algoOpts.find((o) => o.getAttribute("aria-checked") === "true");
  const valid = current && current.getAttribute("aria-disabled") !== "true" ? current : algoOpts[0];
  algoOpts.forEach((o) => o.setAttribute("aria-checked", String(o === valid)));
}
algoOpts.forEach((o) => o.addEventListener("click", () => { if (o.getAttribute("aria-disabled") !== "true") syncAlgo(o); }));
$("[data-action='toggle-key']")!.addEventListener("change", (e) => { hasKey = (e.target as HTMLInputElement).checked; syncAlgo(); });
syncAlgo();

/* ---------- Search by title or author ---------- */
const search = $<HTMLInputElement>("#search")!;
function renderResults() {
  const q = search.value.trim().toLowerCase();
  const hits = q ? BOOKS.filter((b) => b.title.toLowerCase().includes(q) || b.authors.some((a) => authorName(a).toLowerCase().includes(q))).slice(0, 5) : [];
  const mark = (s: string) => { const i = s.toLowerCase().indexOf(q); return i < 0 ? esc(s) : `${esc(s.slice(0, i))}<mark>${esc(s.slice(i, i + q.length))}</mark>${esc(s.slice(i + q.length))}`; };
  const list = $("#search-results")!;
  if (q && !hits.length) {
    list.outerHTML = `<div id="search-results" class="sb-results__empty" data-render="results"><span class="t-note">Nothing matches «${esc(search.value)}».</span><span class="t-small t-muted">The catalogue covers books published in 2025 and 2026. Try the author's surname.</span></div>`;
    search.setAttribute("aria-expanded", "false");
    return;
  }
  if (list.tagName !== "UL") list.outerHTML = `<ul id="search-results" class="sb-results" role="listbox" data-render="results"></ul>`;
  $("#search-results")!.innerHTML = hits.map((b, i) =>
    `<li class="sb-results__opt" role="option" aria-selected="${i === 0}" id="opt-${b.id}"><span style="width:20px;height:30px;background:var(--g-${b.genre});flex:none"></span>
     <span><span class="sb-results__title">${mark(b.title)}</span><br><span class="sb-results__meta">${b.authors.map(authorName).join(", ")} · ${b.year}</span></span></li>`).join("");
  search.setAttribute("aria-expanded", String(hits.length > 0));
}
search.addEventListener("input", renderResults);
renderResults();

/* ---------- Sample graph (SVG) styled with graph-style.ts ---------- */
type GNode = { id: string; kind: NodeKind; x: number; y: number; label: string; seed?: boolean; rank?: number; heat: number; tog?: NodeState["tog"] };
const G: GNode[] = [
  { id: "S1", kind: "book", seed: true, x: 150, y: 150, label: "Nordljus", heat: 1 },
  { id: "S2", kind: "book", seed: true, x: 150, y: 340, label: "La stanza delle arance", heat: 1 },
  { id: "S3", kind: "book", seed: true, x: 390, y: 70, label: "The Quiet Orbit", heat: 1 },
  { id: "A1", kind: "author", x: 580, y: 70, label: "Elias Thorne", heat: .6, tog: "chosen" },
  { id: "J1", kind: "subject", x: 340, y: 210, label: "correspondence", heat: .9, tog: "chosen" },
  { id: "J2", kind: "subject", x: 480, y: 200, label: "loneliness", heat: .8, tog: "pruned" },
  { id: "J3", kind: "subject", x: 250, y: 290, label: "islands", heat: .5, tog: "pruned" },
  { id: "L1", kind: "list", x: 320, y: 380, label: "Books that keep you company", heat: .7, tog: "chosen" },
  { id: "L2", kind: "list", x: 470, y: 420, label: "Grief and renewal", heat: .5, tog: "pruned" },
  { id: "R1", kind: "book", x: 590, y: 290, label: "A Year Without Mail", rank: 1, heat: .95, tog: "frontier" },
  { id: "R2", kind: "book", x: 690, y: 150, label: "Letters to a Distant Station", rank: 2, heat: .85, tog: "frontier" },
  { id: "R3", kind: "book", x: 690, y: 330, label: "Il guardiano del faro spento", rank: 3, heat: .7, tog: "pruned" },
  { id: "R4", kind: "book", x: 620, y: 430, label: "Elegia per una casa", rank: 4, heat: .6, tog: "pruned" },
];
const GE: [string, string, EdgeKind][] = [["S1", "J1", "has_subject"], ["S1", "J2", "has_subject"], ["S1", "J3", "has_subject"], ["S1", "L1", "in_list"], ["S1", "L2", "in_list"], ["S2", "L1", "in_list"], ["S2", "L2", "in_list"], ["S2", "J1", "has_subject"], ["S3", "A1", "written_by"], ["S3", "J2", "has_subject"], ["A1", "R2", "written_by"], ["J1", "R2", "has_subject"], ["J1", "R1", "has_subject"], ["J2", "R1", "has_subject"], ["L1", "R1", "in_list"], ["J2", "R3", "has_subject"], ["J3", "R3", "has_subject"], ["L2", "R4", "in_list"], ["J3", "R4", "has_subject"]];
const PATH = ["S1", "J1", "R1"];
const MODES: [GraphMode, string, string][] = [["rest", "At rest", ""], ["pixie", "Pixie · heat", "pixie"], ["tog", "ToG · bridges and frontier", "tog"], ["path", "Active path", ""]];
const PX = 1.4; // sigma size units to SVG px

function setGraphMode(mode: GraphMode) {
  const byId = Object.fromEntries(G.map((n) => [n.id, n]));
  const prunedIds = G.filter((n) => n.tog === "pruned").map((n) => n.id);
  const edges = GE.map(([a, b, kind]) => {
    const A = byId[a], B = byId[b];
    const l = edgeLook(mode, { kind, heat: Math.min(A.heat, B.heat), onPath: PATH.includes(a) && PATH.includes(b), pruned: prunedIds.includes(a) || prunedIds.includes(b), chosen: A.tog === "chosen" || B.tog === "chosen" });
    return `<line x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}" stroke="${l.color}" stroke-width="${l.size}" opacity="${l.opacity}" ${l.dashed ? 'stroke-dasharray="4 3"' : ""}/>`;
  }).join("");
  const nodes = G.map((n) => {
    const l = nodeLook(mode, { kind: n.kind, isSeed: n.seed, rank: n.rank, heat: n.heat, tog: n.tog, onPath: PATH.includes(n.id), isBridge: n.id === "J1" });
    const r = l.size * PX, sw = Math.max(1, l.borderSize * r);
    const dash = l.shape === "dashedRing" ? 'stroke-dasharray="3 2"' : "";
    const shape = l.shape === "square"
      ? `<rect x="${n.x - r}" y="${n.y - r}" width="${2 * r}" height="${2 * r}" fill="${l.color}" stroke="${l.borderColor}" stroke-width="${sw}" opacity="${l.opacity}"/>`
      : `<circle cx="${n.x}" cy="${n.y}" r="${r}" fill="${l.color}" stroke="${l.borderSize ? l.borderColor : "none"}" stroke-width="${sw}" ${dash} opacity="${l.opacity}"/>`;
    const name = n.seed || n.kind !== "book" ? `<text x="${n.x}" y="${n.y + r + 15}" text-anchor="middle" font-family="${n.seed ? "Newsreader, serif" : "IBM Plex Sans, sans-serif"}" font-size="${n.seed ? 14 : 11}" fill="${n.seed ? C.accent : C.ink2}" opacity="${l.opacity}">${esc(n.label)}</text>` : "";
    const rank = n.rank ? `<text x="${n.x + 10}" y="${n.y - 8}" font-family="Newsreader, serif" font-size="16" font-weight="600" fill="${C.accent}" opacity="${l.opacity}">${n.rank}</text>` : "";
    return shape + name + rank;
  }).join("");
  render("graph", `<svg viewBox="0 0 760 480" width="100%" height="100%" role="img" aria-label="Sample graph: ${MODES.find((m) => m[0] === mode)![1]}">${edges}${nodes}</svg>`);
  render("graph-tabs", MODES.map(([m, label, ic]) => `<button role="tab" aria-selected="${m === mode}" data-graph-mode="${m}" class="g-inline">${ic ? icon(ic) : ""}${label}</button>`).join(""));
}
document.addEventListener("click", (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>("[data-graph-mode]"); if (t) setGraphMode(t.dataset.graphMode as GraphMode); });
setGraphMode("path");

/* ---------- Dialogs ---------- */
const dlgPrivacy = $<HTMLDialogElement>("#dlg-privacy")!;
const dlgForget = $<HTMLDialogElement>("#dlg-forget")!;
$$("[data-action='open-privacy']").forEach((b) => b.addEventListener("click", () => dlgPrivacy.showModal()));
$("[data-action='open-forget']")!.addEventListener("click", () => dlgForget.showModal());
$<HTMLInputElement>("#forget-confirm")!.addEventListener("input", (e) => {
  $<HTMLButtonElement>("[data-forget-confirm]")!.disabled = (e.target as HTMLInputElement).value.trim().toLowerCase() !== "forget";
});
