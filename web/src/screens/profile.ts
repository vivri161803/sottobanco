// Profile: reading profile from evidence (removable), language/genre preferences, export, forget everything.
import { state } from "../app/state";
import { relateClient } from "../core/relateClient";
import { exportFile } from "../app/exportData";
import { forgetEverything } from "../app/forget";
import { catalogueStatus } from "../app/catalogue";
import { saveProfile } from "../app/userState";
import { PROFILE_SUBJECTS, PROFILE_AUTHORS } from "../data/history";
import { GENRES, languageOptions } from "../data/genres";
import type { GenreId } from "../types";
import { esc } from "../lib/explain";

export function mountProfile(main: HTMLElement) {
  let saveError: string | null = null;
  const save = () => {
    saveError = null;
    void saveProfile().catch((error: unknown) => {
      saveError = `Your choice could not be saved: ${error instanceof Error ? error.message : String(error)}`;
      render();
    });
  };
  function group(title: string, glyph: string, items: [string, number][], note: string) {
    const kept = items.filter(([l]) => !state.removedProfile.has(l)); const max = Math.max(...items.map(([, n]) => n));
    return `<div class="sb-summary__card"><h2 class="t-h3 g-inline"><span class="sb-kind ${glyph}"></span>${title}</h2>
      <ul class="sb-evidence">${kept.map(([l, n]) => `<li><span>${l}</span><span class="sb-dist__track"><span class="sb-dist__fill" style="--v:${n / max}"></span></span><span class="sb-dist__n">${n}</span><button class="sb-evidence__x" data-forget-item="${l}" aria-label="Remove ${l}">×</button></li>`).join("")}</ul>
      <span class="t-micro t-faint">${note}</span></div>`;
  }
  function render() {
    main.className = "sb-main sb-main--narrow";
    main.innerHTML = `
      <header class="sb-screen-head"><span class="sc sb-eyebrow">Profile</span><h1 class="t-h1">Your reading profile</h1><p class="t-muted" style="max-width:640px">Built from the books you liked, by counting what they share in the graph. Remove anything that doesn't sound like you: I'll stop leaning on it.</p></header>
      ${saveError ? `<p class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__text">${esc(saveError)}</span></p>` : ""}
      <section class="sb-two">${group("Subjects that keep coming back", "sb-kind--subject", PROFILE_SUBJECTS, "Counted over the books you liked and the books in your pool.")}${group("Authors you return to", "sb-kind--author", PROFILE_AUTHORS, "Removing an author doesn't exclude their books.")}</section>
      <section class="g-section"><h2 class="t-h2">Preferences</h2><div class="sb-two">
        <div class="g-col"><strong class="t-small">Languages</strong><div class="g-wrap">${languageOptions(state.languages).map((l) => `<button class="sb-chip sb-chip--lg" aria-pressed="${l.on}" data-lang="${esc(l.code)}">${esc(l.label)}</button>`).join("")}</div>
          <label class="g-check t-small t-muted"><input type="checkbox" ${state.languagesStrict ? "checked" : ""} data-strict> Only show books available in these languages</label></div>
        <div class="g-col"><strong class="t-small">Genres you enjoy <span class="t-faint" style="font-weight:400">· a preference, not a filter</span></strong><div class="g-wrap">${(Object.keys(GENRES) as GenreId[]).map((g) => `<button class="sb-chip" aria-pressed="${state.genres.includes(g)}" data-genre="${g}" style="--cover-bg:var(--g-${g})"><span class="sb-badge__swatch"></span> ${GENRES[g].label}</button>`).join("")}</div></div>
      </div></section>
      <section class="g-section sb-rule-top"><h2 class="t-h2">Your data</h2><p class="t-muted">Everything here lives in this browser: library, history, profile, the LLM key. Export it to keep a copy or move it to another computer.</p>
        <div class="g-wrap"><button class="sb-btn" data-action="export">Export my data (JSON)</button><button class="sb-btn sb-btn--danger" data-action="forget">Forget everything</button></div></section>
      <footer class="colophon"><span class="sc">Colophon</span><span>From ${state.pool.length} books in your library and ${state.liked.size} you liked — catalogue <span class="t-mono">${esc(catalogueStatus().version ?? "—")}</span></span></footer>
      <dialog class="sb-dialog" id="dlg-forget" aria-labelledby="dlg-forget-t"><form method="dialog" class="sb-dialog__body">
        <h2 id="dlg-forget-t" class="t-h2">Forget everything?</h2>
        <p>I'll delete from this device your library (${state.pool.length} books), the ${state.excluded.size} excluded books, your history, your reading profile and the LLM key.</p>
        <p class="t-small t-muted">This can't be undone. The catalogue stays: you won't need to download it again.</p>
        <div class="sb-field"><label class="sb-field__label" for="forget-confirm">Type «forget» to confirm</label><input id="forget-confirm" class="sb-input" autocomplete="off"></div>
        <div class="sb-dialog__actions"><button class="sb-btn" value="keep" autofocus>Keep everything</button><button class="sb-btn sb-btn--danger" value="forget" disabled data-forget-confirm>Forget everything</button></div>
      </form></dialog>`;
  }
  main.onclick = (e) => {
    const t = e.target as HTMLElement;
    const item = t.closest<HTMLElement>("[data-forget-item]")?.dataset.forgetItem; if (item) { state.removedProfile.add(item); return render(); }
    const lang = t.closest<HTMLElement>("[data-lang]")?.dataset.lang; if (lang) { state.languages = state.languages.includes(lang) ? state.languages.filter((x) => x !== lang) : [...state.languages, lang]; save(); return render(); }
    const g = t.closest<HTMLElement>("[data-genre]")?.dataset.genre as GenreId | undefined; if (g) { state.genres = state.genres.includes(g) ? state.genres.filter((x) => x !== g) : [...state.genres, g]; save(); return render(); }
    if (t.closest("[data-action='export']")) {
      saveError = null;
      void exportFile(relateClient())
        .then((file) => {
          const url = URL.createObjectURL(new Blob([file.text], { type: file.type }));
          const a = document.createElement("a"); a.href = url; a.download = file.name; a.click();
          setTimeout(() => URL.revokeObjectURL(url), 0);
        })
        .catch((error: unknown) => { saveError = `Your data could not be exported: ${error instanceof Error ? error.message : String(error)}`; render(); });
      return;
    }
    if (t.closest("[data-action='forget']")) {
      const dlg = main.querySelector<HTMLDialogElement>("#dlg-forget")!;
      dlg.onclose = () => {
        if (dlg.returnValue !== "forget") return;
        saveError = null;
        void forgetEverything(relateClient(), typeof localStorage === "undefined" ? null : localStorage)
          .then(() => { state.pool = []; state.removedProfile.clear(); location.hash = "#/onboarding"; })
          .catch((error: unknown) => { saveError = `Your data could not be deleted: ${error instanceof Error ? error.message : String(error)}`; render(); });
      };
      dlg.showModal();
    }
  };
  main.oninput = (e) => { const t = e.target as HTMLInputElement; if (t.id === "forget-confirm") main.querySelector<HTMLButtonElement>("[data-forget-confirm]")!.disabled = t.value.trim().toLowerCase() !== "forget"; };
  main.onchange = (e) => { if ((e.target as HTMLElement).hasAttribute("data-strict")) { state.languagesStrict = (e.target as HTMLInputElement).checked; save(); } };
  render();
}
