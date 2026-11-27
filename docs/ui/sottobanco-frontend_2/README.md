# Sottobanco: starter frontend (steps 1–3)

HTML/CSS/TypeScript base (Vite, no framework) to adapt while coding. Step 1 holds tokens, components, marks and mock data; step 2 adds the app shell and the three main screens (counter, run, compare); step 3 adds first launch, onboarding, library, history, profile, settings, the states page and the phone layout. The whole interface is in English.

```bash
npm install
npm run dev        # app at http://localhost:5173, gallery at /gallery.html
npm run build      # typecheck + build
```

## Layout

| File | Contents |
| --- | --- |
| `src/styles/tokens.css` | Palette (paper, ink, accent, node types, 12 genres), type scale, spacing, grid, radii, motion. WCAG ratios in comments. |
| `src/styles/base.css` | Reset, base typography, visible focus, `[hidden]`, `prefers-reduced-motion`, colophon. |
| `src/styles/icons.css` | `.sb-icon` + `.sb-icon--{name}` and `.sb-imprint--{0..7}`: SVGs used as CSS masks, so they take `currentColor`. Sizes `--16`, `--24`, `--48`, `--64` (default 20). |
| `src/styles/components.css` | `.sb-*` components: buttons, cover, badges, recommendation card, margin note, toast, seed card, algorithm picker, search, privacy indicator, technical details, notebook step, graph, legend, replay, dialog, empty states, skeletons, notices. |
| `src/styles/app.css` | Shell (sidebar + main) and the layouts of the counter, run and compare screens. |
| `src/styles/gallery.css` | Gallery page only; don't carry it into the app. |
| `index.html`, `src/app/` | The app: `main.ts` (hash router), `shell.ts` (sidebar, privacy indicator), `state.ts` (in-memory state for the prototype). |
| `src/screens/` | `welcome.ts` (first launch, download phases, network error, unsupported browser), `onboarding.ts` (4 steps), `counter.ts` (by mood / from my books, algorithm, first-call privacy dialog), `run.ts` (graph, notebook, ten results with margin notes), `compare.ts` (union list, filters, claim-kind bars, both paths), `library.ts`, `history.ts`, `profile.ts` (evidence, preferences, export, forget everything), `settings.ts` (reading, model, what leaves the device, catalogue), `states.ts`. |
| `src/data/history.ts` | Past sessions and the reading-profile evidence. |
| `src/lib/explain.ts` | Explanation text → markup (`*Title*`, `[c1]` note marks) and claim paths written out. |
| `src/lib/graph-svg.ts` | Placeholder SVG graph for run and compare, with the highlighting rules; swap for sigma.js. |
| `src/data/session-a.ts` | Session A results: Pixie and ToG top 10 (4 in common), claims, explanations, ToG notebook. |
| `gallery.html`, `src/gallery.ts` | The component gallery. |
| `src/assets/icons/` | Logo and interface icons (traced from the supplied PNGs). |
| `src/assets/imprints/` | Eight invented publisher marks for the covers. |
| `src/lib/cover.ts` | `coverHTML(book, size, scheme?)`: layout from `djb2(title) mod 4`, imprint from `(djb2(title) >> 3) mod 8`. |
| `src/lib/weights.ts` | Starting-book weights, `w = (n − i + 1) / Σ` (5 → 0.33 · 0.27 · 0.20 · 0.13 · 0.07). |
| `src/lib/graph-style.ts` | `nodeLook` / `edgeLook` for the four graph states (rest, Pixie, ToG, path), for sigma.js `nodeReducer` / `edgeReducer`. |
| `src/types.ts` | Types for the run JSON contract. |
| `src/data/mock.ts` | 40 invented books (titles keep their original language), authors, 12 subjects, 5 lists, sessions A and B, library. |
| `src/data/imprints.ts` | Names of the invented imprints. |
| `src/main.ts` | Gallery wiring (margin note, like with undo, weights, picker, search, sample SVG graph, dialogs). |

## Routes

| Hash | Screen |
| --- | --- |
| (none) | Redirects to `#/welcome` on first launch, `#/unsupported` outside Chrome, else `#/new` |
| `#/welcome` | First launch (`?fail=1` shows the network error) |
| `#/onboarding` | Onboarding (`?step=1..4`) |
| `#/unsupported` | Browser not supported |
| `#/new` | New session (the counter) |
| `#/run/a?algo=both` | Run and results for session A (`algo` = `pixie`, `tog` or `both`; `&tab=tog` opens the ToG tab) |
| `#/compare/a` | Compare Pixie and ToG |
| `#/library`, `#/history` (`?empty=1`), `#/profile`, `#/settings` (`?section=llm`…) | The other screens |
| `#/states` | Every screen in its non-happy states |

Demo path: first launch → onboarding → New session → Recommend → privacy dialog → Continue → run (click a superscript to light one path) → ToG tab → Compare → I like it → Profile. With `prefers-reduced-motion` the download and the replay jump straight to the end.

Phone (≤720 px): the sidebar becomes a bottom bar, logo and privacy move to a top bar, and the run's graph folds above the list.

## Icon map

| Icon | Used for |
| --- | --- |
| `pixie` | Pixie option, badge, replay bar, graph tab |
| `tog` | ToG option, badge, notebook, "the bookseller is thinking" |
| `on-device` | Privacy: everything on device, local LLM, "stays on this device" |
| `outbound` | Privacy: LLM on · OpenRouter, first-call dialog |
| `replay` | Replay, Try again, History in the sidebar |
| `add-book` | I like it, Use as a starting book, Add a book |
| `exclude-book` | Not for me, Excluded shelf |
| `stamp` | My library in the sidebar (ex libris), empty library |
| `new-session` | New session in the sidebar |
| `profile` | Profile in the sidebar |
| `settings` | Settings in the sidebar |
| `logo` | Logotype and favicon |

## Conventions

- States use ARIA attributes where they exist (`aria-checked`, `aria-pressed`, `aria-expanded`, `aria-selected`, `aria-disabled`), otherwise `data-state`.
- Colour is never the only signal: node types have a shape and a label; icons always come with a visible label or an `aria-label`.
- Covers are `aria-hidden`: the real title always sits next to them.
- `.sb-graph__canvas` is where sigma.js mounts. Rings, squares and dashed circles need custom node programs (e.g. `@sigma/node-border`).
- Fonts come from Google Fonts for the prototype only: self-host them before release, since the app promises nothing leaves the device.
