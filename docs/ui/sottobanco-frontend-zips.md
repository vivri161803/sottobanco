# Sottobanco — i tre zip del frontend (guida per l'agente di codice)

**Regola principale:** i tre zip sono *cumulativi*. Ognuno contiene il precedente più qualcosa. **Integra solo `sottobanco-frontend-step3.zip`.** Step 1 e 2 servono solo a ricostruire la storia. Stack: Vite + TypeScript, nessun framework, interfaccia in inglese. Avvio: `npm install && npm run dev`. App in `/`, galleria dei componenti in `/gallery.html`.

## Cosa aggiunge ogni zip

| Zip | Contenuto nuovo |
| --- | --- |
| `step1` | Fondamenta: `styles/tokens.css` (palette, tipografia, spaziature, generi), `base.css`, `components.css` (classi `.sb-*`), `icons.css` + `assets/` (logo, icone, 8 marchi editoriali in SVG usati come maschere CSS), `lib/cover.ts` (copertine tipografiche deterministiche), `lib/weights.ts`, `lib/graph-style.ts`, `types.ts` (contratto JSON del run), `data/mock.ts` (40 libri finti), galleria. |
| `step2` | App vera: `index.html`, `app/main.ts` (router a hash), `app/shell.ts` (barra laterale e indicatore privacy), `app/state.ts`. Schermate `counter`, `run`, `compare`. `lib/explain.ts` (note con richiami `[c1]`), `lib/graph-svg.ts` (grafo SVG provvisorio), `data/session-a.ts` (risultati Pixie/ToG, taccuino). La galleria passa in `gallery.html`. |
| `step3` | Schermate `welcome` (primo avvio, errore, browser non supportato), `onboarding`, `library`, `history`, `profile`, `settings`, `states` (`#/states`). `data/history.ts`. Layout da telefono (≤720 px: barra inferiore, top bar con la privacy, grafo richiudibile). |

## Cosa tenere così com'è

- **Fondamenta:** `styles/`, `assets/`, `lib/cover.ts`, `lib/weights.ts`, `lib/explain.ts`, `lib/graph-style.ts`. Sono il design system: non riscriverli, estendili.
- **Markup delle schermate** in `screens/*.ts`: classi, attributi ARIA (`aria-current`, `aria-pressed`, `aria-expanded`…) e testi inglesi sono definitivi. Sostituisci i dati, non la struttura.
- **`types.ts`:** combacia con il `RunResult` della pipeline. Se cambia il contratto, aggiornalo qui per primo.

## Cosa sostituire durante la codifica

| Provvisorio | Da sostituire con |
| --- | --- |
| `data/mock.ts`, `session-a.ts`, `history.ts` | Catalogo dallo snapshot (grafo in browser), output di Pixie/ToG, `runWriter` |
| `app/state.ts` (solo in memoria) | IndexedDB/OPFS: libreria, storico, profilo, impostazioni, chiave LLM |
| `lib/graph-svg.ts` | sigma.js montato in `.sb-graph__canvas`. Le regole di stile (cosa si accende, sbiadisce, viene scelto o potato) stanno in `graph-style.ts` → `nodeReducer`/`edgeReducer`. Servono programmi nodo per anello, quadrato e cerchio tratteggiato. |
| Timer finti in `welcome.ts` e nel replay | Avanzamento reale di download, import e indici; replay del trace di Pixie (3–5 s) |
| Test di connessione e stato del catalogo in `settings.ts` | Chiamata reale al client OpenAI-compatibile; controllo della versione dello snapshot |
| Font da Google Fonts (`base.css`) | Font ospitati in locale: l'app promette che nulla esce dal dispositivo |

## Convenzioni da rispettare

- Stati via ARIA o `data-state`, mai solo con classi.
- Ogni icona ha un'etichetta visibile o un `aria-label`; le copertine sono `aria-hidden`.
- Il colore non è mai l'unico segnale.
- `prefers-reduced-motion` porta subito allo stato finale.
- Le spiegazioni passano sempre da `explanationHTML()` e `claimHTML()`: ogni richiamo deve puntare a una `claim` con il suo `path`.
- Il primo invio all'LLM passa sempre dal dialog privacy del banco (`state.llmConsented`).
- Riferimento visivo: il canvas «Sottobanco — prototipo» (pagine 1–3). Mappa delle rotte e delle icone: `README.md` nello zip.
