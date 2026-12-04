// Profile: reading profile from liked recommendations' evidence (hideable), language/genre preferences, export, import, forget everything.
import { state } from "../app/state";
import { relateClient } from "../core/relateClient";
import type { ProfileEvidenceItem } from "../core/userStore";
import { exportFile } from "../app/exportData";
import { importFile } from "../app/importData";
import { demoButtonHTML, demoErrorHTML, loadDemoSessions } from "../app/demoSessions";
import { forgetEverything } from "../app/forget";
import { catalogueStatus } from "../app/catalogue";
import { loadUser, saveProfile, userStore } from "../app/userState";
import { GENRES, languageOptions } from "../data/genres";
import type { GenreId } from "../types";
import { esc } from "../lib/explain";

export function mountProfile(main: HTMLElement) {
  let saveError: string | null = null;
  let importNote: string | null = null;
  let importing = false;
  let demoError: string | null = null;
  let loadingDemo = false;
  let loadError: string | null = null;
  let loading = true;
  let evidence: ProfileEvidenceItem[] = [];
  const save = () => {
    saveError = null;
    void saveProfile().catch((error: unknown) => {
      if (!main.isConnected) return;
      saveError = `Your choice could not be saved: ${error instanceof Error ? error.message : String(error)}`;
      render();
    });
  };
  async function loadProfile(showLoading = true) {
    if (showLoading) loading = true;
    loadError = null;
    render();
    try {
      const items = await userStore().profileEvidence();
      if (!main.isConnected) return;
      evidence = items;
      loading = false;
      render();
    } catch (error: unknown) {
      if (!main.isConnected) return;
      loading = false;
      loadError = error instanceof Error ? error.message : String(error);
      render();
    }
  }
  function group(title: string, glyph: string, items: ProfileEvidenceItem[], note: string, empty: string) {
    const sorted = [...items].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
    const max = Math.max(1, ...sorted.map((item) => item.count));
    const body = sorted.length
      ? `<ul class="sb-evidence">${sorted.map((item) => `<li><span>${esc(item.label)}</span><span class="sb-dist__track"><span class="sb-dist__fill" style="--v:${item.count / max}"></span></span><span class="sb-dist__n">${item.count}</span><button type="button" class="sb-evidence__x" data-forget-item="${esc(item.key)}" aria-label="Hide ${esc(item.label)}">×</button></li>`).join("")}</ul>`
      : `<p class="t-small t-muted">${empty}</p>`;
    return `<div class="sb-summary__card"><h2 class="t-h3 g-inline"><span class="sb-kind ${glyph}"></span>${title}</h2>${body}<span class="t-micro t-faint">${note}</span></div>`;
  }
  function evidenceSection() {
    if (loading) return `<p class="t-muted" role="status">Loading your reading profile…</p>`;
    if (loadError) {
      return `<div class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__body"><span class="sb-alert__title">Your reading profile could not be loaded.</span><span class="sb-alert__text">${esc(loadError)}</span><span><button type="button" class="sb-btn sb-btn--primary sb-btn--sm" data-action="retry-profile"><span class="sb-icon sb-icon--replay"></span>Try again</button></span></span></div>`;
    }
    const subjects = evidence.filter((item) => item.type === "Subject");
    const authors = evidence.filter((item) => item.type === "Author");
    if (!subjects.length && !authors.length) {
      return `<div class="sb-empty"><h2 class="t-h3">No reading profile yet</h2><p class="t-muted">Like a recommendation to see which subjects and authors keep coming back in its graph evidence.</p><a href="#/new">Go to the counter</a></div>`;
    }
    return `<section class="sb-two">${group("Subjects that keep coming back", "sb-kind--subject", subjects, "Counted over the recommendations you liked. Hiding a subject doesn't change the algorithms.", "No recurring subjects to show.")}${group("Authors you return to", "sb-kind--author", authors, "Counted over the recommendations you liked. Hiding an author doesn't exclude their books or change the algorithms.", "No recurring authors to show.")}</section>`;
  }
  function render() {
    main.className = "sb-main sb-main--narrow";
    main.innerHTML = `
      <header class="sb-screen-head"><span class="sc sb-eyebrow">Profile</span><h1 class="t-h1">Your reading profile</h1><p class="t-muted" style="max-width:640px">Built from the recommendations you liked, by counting the subjects and authors in their graph evidence. Hide anything you'd rather not see here; it doesn't change the algorithms.</p></header>
      ${saveError ? `<p class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__text">${esc(saveError)}</span></p>` : ""}
      ${evidenceSection()}
      <section class="g-section"><h2 class="t-h2">Preferences</h2><div class="sb-two">
        <div class="g-col"><strong class="t-small">Languages</strong><div class="g-wrap">${languageOptions(state.languages).map((l) => `<button class="sb-chip sb-chip--lg" aria-pressed="${l.on}" data-lang="${esc(l.code)}">${esc(l.label)}</button>`).join("")}</div>
          <label class="g-check t-small t-muted"><input type="checkbox" ${state.languagesStrict ? "checked" : ""} data-strict> Only show books available in these languages</label></div>
        <div class="g-col"><strong class="t-small">Genres you enjoy <span class="t-faint" style="font-weight:400">· a preference, not a filter</span></strong><div class="g-wrap">${(Object.keys(GENRES) as GenreId[]).map((g) => `<button class="sb-chip" aria-pressed="${state.genres.includes(g)}" data-genre="${g}" style="--cover-bg:var(--g-${g})"><span class="sb-badge__swatch"></span> ${GENRES[g].label}</button>`).join("")}</div></div>
      </div></section>
      <section class="g-section sb-rule-top"><h2 class="t-h2">Your data</h2><p class="t-muted">Everything here lives in this browser: library, history, profile, the LLM key. Export it to keep a copy or move it to another computer, and import an export to bring its sessions here.</p>
        <div class="g-wrap"><button class="sb-btn" data-action="export">Export my data (JSON)</button><button class="sb-btn" data-action="import" ${importing ? "disabled" : ""}>${importing ? "Importing…" : "Import my data"}</button><input type="file" accept="application/json,.json" data-import-file hidden><button class="sb-btn sb-btn--danger" data-action="forget">Forget everything</button></div>${demoButtonHTML(loadingDemo)}${demoError ? demoErrorHTML(demoError) : ""}${importNote ? `<p class="t-small" role="status">${esc(importNote)}</p>` : ""}</section>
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
    if (t.closest("[data-action='retry-profile']")) { void loadProfile(true); return; }
    const item = t.closest<HTMLElement>("[data-forget-item]")?.dataset.forgetItem;
    if (item) {
      saveError = null;
      void userStore()
        .hideFromProfile(item)
        .then(() => loadProfile(false))
        .catch((error: unknown) => {
          if (!main.isConnected) return;
          saveError = `This item could not be hidden: ${error instanceof Error ? error.message : String(error)}`;
          render();
        });
      return;
    }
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
    if (t.closest("[data-action='import']")) {
      main.querySelector<HTMLInputElement>("[data-import-file]")?.click();
      return;
    }
    if (t.closest("[data-action='load-demo']")) {
      if (loadingDemo) return;
      saveError = null;
      demoError = null;
      importNote = null;
      loadingDemo = true;
      render();
      void loadDemoSessions(relateClient())
        .then(async (outcome) => {
          if (outcome.ok) await loadUser();
          if (!main.isConnected) return;
          loadingDemo = false;
          if (outcome.ok) {
            importNote = outcome.message;
            await loadProfile(false);
          } else {
            demoError = outcome.message;
            render();
          }
        })
        .catch((error: unknown) => {
          if (!main.isConnected) return;
          loadingDemo = false;
          demoError = error instanceof Error ? error.message : String(error);
          render();
        });
      return;
    }
    if (t.closest("[data-action='forget']")) {
      const dlg = main.querySelector<HTMLDialogElement>("#dlg-forget")!;
      dlg.onclose = () => {
        if (dlg.returnValue !== "forget") return;
        saveError = null;
        void forgetEverything(relateClient(), typeof localStorage === "undefined" ? null : localStorage)
          .then(() => { state.pool = []; location.hash = "#/onboarding"; })
          .catch((error: unknown) => { saveError = `Your data could not be deleted: ${error instanceof Error ? error.message : String(error)}`; render(); });
      };
      dlg.showModal();
    }
  };
  main.oninput = (e) => { const t = e.target as HTMLInputElement; if (t.id === "forget-confirm") main.querySelector<HTMLButtonElement>("[data-forget-confirm]")!.disabled = t.value.trim().toLowerCase() !== "forget"; };
  main.onchange = (e) => {
    const input = e.target as HTMLInputElement;
    if (input.hasAttribute("data-import-file")) {
      const file = input.files?.[0];
      input.value = "";
      if (!file) return;
      saveError = null;
      demoError = null;
      importNote = null;
      importing = true;
      render();
      void file
        .text()
        .then((text) => importFile(relateClient(), text))
        .then(async (outcome) => {
          if (outcome.ok) await loadUser();
          if (!main.isConnected) return;
          importing = false;
          if (outcome.ok) importNote = outcome.message;
          else saveError = outcome.message;
          await loadProfile(false);
        })
        .catch((error: unknown) => {
          if (!main.isConnected) return;
          importing = false;
          saveError = `Your data could not be imported: ${error instanceof Error ? error.message : String(error)}`;
          render();
        });
      return;
    }
    if ((e.target as HTMLElement).hasAttribute("data-strict")) { state.languagesStrict = (e.target as HTMLInputElement).checked; save(); } };
  void loadProfile(true);
}
