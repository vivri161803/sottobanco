# Ticket — Relate Hackathon: book recommender su grafo (Sottobanco)

Design doc: docs/designs/relate-hackaton.md (commit e2ada5f)
Criteri approvati: sì (2026-11-27; T53–T56 e Q4: 2026-12-03; T57–T61: patch prima del deploy chieste dall'autore il 2026-12-03, approvate dall'autore il 2026-12-04; T62: chiesto e approvato dall'autore il 2026-12-04; T63–T66 e T68: approvati dall'autore il 2026-12-04; T69–T70: approvati dall'autore il 2026-12-04)
Comando test: `cd web && npm test && npm run build && cd ../build && uv run pytest`
Branch: feat/relate-hackaton

Stati: `todo` · `in-corso` · `attesa-umano` · `fatto` · `bloccato`

Note di lettura:

- Le sezioni del doc sono citate per titolo; le decisioni implementative come D1…D39.
- "Caso di Test" rimanda a una riga della tabella in Piano di lavoro › Test.
- I ticket marcati _taglio_ sono le voci della Regola di taglio: si saltano per primi se il tempo stringe.
- I ticket marcati _manuale_ hanno criteri che verifica l'autore (Chrome reale, dump reali, giudizio a mano): `implement` li porta in `attesa-umano` quando la parte automatica è finita.

---

## T0 · Setup del progetto [fatto]

Tipo: setup
Fonte: Struttura del repo; Test; D1, D3, D37
Dipende da: —
Codice esistente toccato: nessuno (il prototipo si copia da `docs/ui/sottobanco-frontend-step3.zip`)
Esecutore: claude
Obiettivo: Il repo ha le due metà pronte a ricevere codice: l'app del prototipo in `web/` e il progetto Python in `build/`, ciascuna con il suo framework di test, più il pacchetto WASM di Relate installato.
Accettazione:

- T0-A1 — Dato il repo appena clonato, quando si installa e si avvia l'app in `web/`, allora si apre il prototipo dello zip step3 con i suoi dati finti, uguale all'originale.
- T0-A2 — Dato `web/`, quando si lancia la build, allora passano il controllo dei tipi della pagina, quello separato dei worker e la build di Vite; i test (vitest) girano e passano anche se sono zero.
- T0-A3 — Dato `build/`, quando si lanciano i test Python, allora pytest gira con esito positivo; il `.gitignore` esclude dump, output, ambienti e dipendenze come da Struttura del repo.
- T0-A4 — Dato il pacchetto WASM di Relate installato, quando si apre `relate-check.html` in Chrome, allora la pagina apre uno store di prova in OPFS ed esegue una query semplice, mostrando "pass" o "fail".
  Fuori scope: le verifiche complete di D10 (T2); font locali (T25); qualsiasi dato reale.
  Registro:
  - base: f7d3a9f
  - test congelati: 0b03c01 — build/tests/test_setup.py (T0-A3). T0-A2 verificato dai comandi `npm test` (vitest, zero test) e `npm run build` (typecheck pagina + worker, Vite).
  - T0-A1 e T0-A4 verificati da Claude in Chromium headless (Playwright): il prototipo si apre con i dati finti; `relate-check.html` dà "pass" su apertura di `opfs://relate-check` e query semplice.
  - Pacchetto WASM: `@relate/relate-wasm` 1.3.0 (da scrivere in D3 con lo spike T2). Non richiede isolamento cross-origin secondo la documentazione; caricato con `init({module_or_path})` e il `.wasm` come asset di Vite.
  - Ambiente: installato `uv` (dall'utente) e Python 3.12 via uv. Dipendenze pesanti di D3 (scikit-learn, sentence-transformers, sigma, transformers.js, web-llm, copy-ort) rimandate ai ticket che le usano.
  - esecutore: claude
  - review: 1 IMPORTANTE (worker di relate-check senza gestione errori) corretto in fix(T0); verifica OK da entrambi i revisori.
  - MINORE: tsconfig.worker.json riformattato su più righe; `return` dentro `finally` nel worker di check (voluto, segnala "fail" se il rilascio dello store fallisce).
  - sha finale: a899d61

## T1 · Tracer bullet: dai dump al primo consiglio di Pixie [fatto]

Tipo: tracer bullet
Fonte: Architettura; Il grafo › Sorgente, Perimetro, Schema, Build e consegna; Fondamenta comuni › Interfaccia degli algoritmi, Post-filtro comune, Contratto di output; Pixie › Walk di un seed q; D2, D7, D11, D26, D27, D34
Dipende da: T0
Codice esistente toccato: `web/src/types.ts`, `web/src/app/main.ts`, `web/src/app/state.ts`, `web/src/screens/welcome.ts`, `web/src/screens/onboarding.ts`, `web/src/screens/counter.ts`, `web/src/screens/run.ts`, `web/vite.config.ts`
Esecutore: claude
Obiettivo: Il percorso intero funziona per la prima volta con dati veri, anche se minimale: la build trasforma i dump di prova in uno snapshot, il browser lo importa in Relate, l'utente cerca tre libri, lancia Pixie e vede raccomandazioni con una spiegazione a template. Fissa i pattern che seguono tutti gli altri ticket (formato dello snapshot, messaggi tra worker, contratto `RunResult`).
Accettazione:

- T1-A1 — Dati i dump di prova scritti a mano, quando si lancia il comando della build, allora escono `snapshot.json.gz` (valido contro lo schema dello snapshot) e `current.json`, con dentro solo i work della finestra che hanno descrizione e almeno 3 subject, e il comando termina senza errori.
- T1-A2 — Dato lo snapshot pubblicato con l'app, quando la si apre in Chrome su un profilo pulito, allora la schermata di benvenuto mostra l'avanzamento reale dell'import e poi il catalogo è pronto; ricaricando la pagina, l'import non si ripete.
- T1-A3 — Dato il catalogo caricato, quando nell'onboarding si cerca una parola del titolo o dell'autore, allora compaiono i libri corrispondenti del catalogo, con titolo e autore, e si possono aggiungere alla libreria.
- T1-A4 — Dati tre libri della libreria scelti come seed in "From my books", quando si lancia Pixie, allora la schermata del run mostra fino a 10 libri, nessuno dei quali è un seed, ognuno con titolo, autori e una spiegazione a template in inglese, senza nessuna richiesta di rete.
  Fuori scope: generi (tutti `other`), embedding, LDA, pruning e finestra variabile (lo schema dello snapshot è già completo, i campi derivati hanno valori neutri); pesi di lingua e genere, early stopping e soglia n_v di Pixie; cammini e affermazioni (la spiegazione usa la forma "Close to the books you chose, through X" di D20); libreria salvata (in T1 resta in memoria, la persistenza è T17); grafo sigma.js.
  Registro:
  - base: 4950495
  - caratterizzazione: fatta con Chromium headless (Playwright, script nello scratchpad), non con test nel repo: le schermate toccate sono DOM e vitest gira in ambiente node. Testo di #/library, #/history, #/profile, #/settings, #/compare/a, #/states e gallery.html identico prima e dopo il ticket, nessun errore JS.
  - test congelati: de5b559 — build/tests/test_cli.py, build/tests/fixtures/*.txt.gz, web/src/test/fixtureGraph.ts, web/src/core/{graphIndex,session,postfilter,rng,pipeline}.test.ts, web/src/algo/pixie.test.ts
  - esecutore: claude
  - Scelte: in T1 la finestra è fissa (2026 − max-years + 1 … 2026, default 2022–2026, versione `ol-2022-2026-v1`); embedding neutro `model: "none"`, 384 byte a zero; Pixie senza pesi, early stopping e soglia n_v (T15); post-filtro solo exclude + top-k + normalizzazione (mmr in T18). La libreria scelta nell'onboarding sta in `state.library` (in memoria, T17), separata da `state.pool` che resta ai dati finti delle schermate non ancora migrate. "By mood" e #/run/a restano sul prototipo.
  - File in più rispetto alla tabella di Struttura del repo: `core/snapshot.ts` (tipo dello snapshot), `core/candidate.ts`, `core/workerClient.ts` (client generico dei due worker), `core/relateImport.ts` (import e ricerca, testabili in Node), `app/catalogue.ts` (avvio e stato del catalogo), `workers/snapshotFile.ts` (download e copia OPFS dello snapshot).
  - Relate: sintassi verificata su `@relate/relate-wasm` 1.3.0 in Node: `CREATE INDEX … FOR (n:L) ON (n.key)`, `CREATE FULLTEXT INDEX … ON EACH [w.title, w.authors]` (funziona anche sulla lista degli autori), query `SEARCH w IN (FULLTEXT INDEX … FOR $q LIMIT $k) SCORE AS score`. Indice vettoriale non creato in T1 (serve dalla modalità per gusto; sintassi da fissare in T2).
  - Il server di sviluppo di Vite serve `snapshot.json.gz` con `Content-Encoding: gzip`: il worker riconosce l'intestazione gzip e decomprime solo se serve.
  - `web/public/data/` contiene lo snapshot dei dump di prova (4 libri), da sostituire con la build sui dump reali (T5/T9).
  - tsconfig.json: aggiunto `"node"` ai `types` perché `fixtureGraph.ts` (congelato) usa `Buffer`.
  - Verifica in Chromium headless (profilo pulito): import con avanzamento e "All set"; dopo il ricaricamento nessun nuovo download dello snapshot; la ricerca "ada" e "gamma" nell'onboarding trova i libri; Pixie su tre libri dà la raccomandazione con il template "Close to the books you chose, through Bruno Pen." senza richieste di dati. Unica richiesta di rete: i font di Google (T25).
  - review: 1 IMPORTANTE (A2/A3 senza test automatici) corretto in fix(T1) con test su Relate WASM in Node (`core/relateImport.test.ts`) e su `syncCatalogue` (`app/catalogue.test.ts`); verifica OK da entrambi i revisori.
  - MINORE (non corretti): #/run/<id> non in memoria ricade sui dati finti (persistenza in T17); senza `content-length` la barra del download salta al 100% (usare `size_bytes` di current.json); il dump delle edition si legge due volte e l'ordine delle passate differisce da D7 (works, editions, lists, editions, authors); il filtro di qualità conta i subject grezzi, non quelli distinti dopo la normalizzazione; `init` del worker degli algoritmi riceve anche `url` (D11 dice solo `version`); `"node"` nei types di tsconfig; il test del totale dell'import usa conteggi fissi della fixture; `load()` chiede `status` dopo `current.json` invece che in parallelo; cast `as CatalogueRelate` sul client.
  - sha finale: 86659df

## T2 · Verifica di Relate WASM (spike) [fatto]

Tipo: fetta verticale (spike, _manuale_)
Fonte: Vincoli; Rischi; D3, D4, D10, D17, D27
Dipende da: T1
Codice esistente toccato: `web/relate-check.html`, `web/src/check/relateCheck.ts` (da T0)
Esecutore: claude
Obiettivo: Prima di scrivere il codice di ToG e della memoria si sa cosa Relate WASM accetta davvero; ogni funzione mancante ha il suo ripiego scelto e scritto nel design doc.
Accettazione:

- T2-A1 — Dato un grafo di prova, quando si apre `relate-check.html` in Chrome, allora ogni costrutto di D10 (`UNWIND` con lista, `type(r)`, relazioni con `|`, `IN` su parametro, `FOREACH`, `MERGE` su arco, `DETACH DELETE`, `SET n = r`, indici full-text, vettoriale e su `key`, vettori int8) mostra "pass" o "fail".
- T2-A2 — Dato uno statement che fallisce a metà, quando la pagina lo esegue, allora mostra se nello store sono rimaste scritture parziali.
- T2-A3 — Dati gli esiti, quando lo spike è chiuso, allora D3, D10, D17 e D27 del design doc riportano nomi dei pacchetti, statement definitivi, ripieghi scelti, l'esito sull'isolamento cross-origin (D4) e se esiste uno strumento nativo che scrive file `.rl`.
  Fuori scope: casi di `runWriter`, reimport e schede (nei rispettivi ticket).
  Registro:
  - base: 91c4fe3
  - test congelati: dada2b1 — web/src/check/relateCases.test.ts (i 13 casi di D10 su Relate WASM vero in Node)
  - esecutore: claude
  - Casi in `web/src/check/relateCases.ts`, usati dal test in Node e dalla pagina sullo store `opfs://relate-check-d10`; la pagina aggiunge apertura OPFS, isolamento cross-origin, lock al secondo `open` e `BEGIN`.
  - Esito in Chromium headless (Playwright): tutti i 17 casi "pass", con `crossOriginIsolated=false`; nessuna scrittura parziale dopo uno statement fallito; `storage locked` al secondo open; i vettori `vector(..., INT8)` sono `INTEGER8` e l'indice vettoriale li usa.
  - Design doc aggiornato (T2-A3): D3 (pacchetti `@relate/relate-wasm` 1.3.0 e `relate-db`), D4 (niente isolamento: resta GitHub Pages), D10 (statement definitivi, nessun ripiego), D17 (strumento nativo: client Python `relate-db`, da provare in T11), D27 (statement di import con `vector(r.embedding, 384, INT8)`).
  - Impatto su ticket successivi: l'import di T1 salva ancora `embedding` come lista semplice di interi; va passato a `vector(..., 384, INT8)` e serve l'indice vettoriale quando arriva la ricerca per gusto (T21/T22). Il pacchetto `relate-db` non è stato installato (permesso negato in questa sessione): la prova di scrittura del `.rl` resta a T11.
  - review: 2 IMPORTANTI (esiti di D10 dichiarati ma non verificati; probe int8 senza controllo del tipo) corretti in fix(T2); verifica OK da entrambi i revisori.
  - MINORE: la frase "una lista semplice di interi resta LIST" in D10 non ha un caso che la verifichi; nomi dei due casi nuovi ripetuti nel worker; il caso di isolamento passa anche se la pagina fosse isolata (l'esito si legge nel detail); un errore in `d10Cases` sostituirebbe tutti i risultati con un caso solo.
  - sha finale: 320eb0c
  - In attesa dell'autore (ticket _manuale_): aprire `relate-check.html` nel proprio Chrome (`cd web && npm run dev`, poi http://localhost:5173/relate-hackaton/relate-check.html) e confermare che tutti i casi mostrano "pass".
  - Confermato dall'autore (2026-11-28): `relate-check.html` nel suo Chrome, tutti i 18 casi "pass".

## T3 · Parser completo dei dump [fatto]

Tipo: fetta verticale
Fonte: Il grafo › Sorgente, Perimetro (punti 1–3); D7; D33; casi di Test "Parser", "Perimetro", "Dump", "Lingue"
Dipende da: T1
Codice esistente toccato: `build/olbuild/dumps.py`, `parse.py`, `perimeter.py` (da T1)
Esecutore: agy
Obiettivo: La build legge correttamente date, lingue, chiavi, autori segnaposto e liste in tutte le forme che si trovano nei dump, e non si ferma su righe rotte.
Accettazione:

- T3-A1 — Date le date "2025", "March 3, 2026", "c. 2025" e "n.d.", quando la build le legge, allora ricava 2025, 2026, 2025 e scarta l'ultima; un work senza nessuna data leggibile resta fuori.
- T3-A2 — Dato un work con edition del 2019 e del 2025, oppure con una sola edition del 2025 e prima pubblicazione nel 1998, quando la build calcola l'anno, allora vale l'anno più vecchio e il work esce dalla finestra; con una sola edition del 2025 e nessuna prima pubblicazione l'anno è 2025.
- T3-A3 — Dati un work senza lingua nelle edition, un autore "Anonymous" e una lista che contiene un'edition e un subject, quando la build li legge, allora il work ha lingue vuote, l'autore segnaposto non diventa un nodo, l'edition della lista diventa il suo work e il subject della lista si ignora.
- T3-A4 — Data una riga con 4 colonne o con JSON non valido, quando la build la incontra, allora la salta senza errori e la conta nelle statistiche.
  Fuori scope: liste di test (T8); reading log (T9).
  Registro:
  - base: 707c93f
  - caratterizzazione: `build/tests/test_cli.py` di T1 (congelato, verde) fissa già il comportamento della build sui fixture che T3 non deve cambiare; nessun test di caratterizzazione in più.
  - test congelati: b521acf — build/tests/test_parse.py, test_dumps.py, test_perimeter.py, conftest.py (24 test, verdi già sul parser scritto in T1)
  - esecutore: claude (nessun codice da scrivere: i criteri erano già soddisfatti dal codice di T1, Antigravity non lanciato)
  - review: 2 IMPORTANTI corretti in fix(T3): il dump delle edition si leggeva due volte (ora quattro passate: lists, works, editions con le edition-seed delle liste, authors; D7 aggiornato); i casi di Test stanno in dump generati da conftest.py e non nei fixture versionati (congelati da T1), dichiarato in D33. Verifica OK da entrambi i revisori.
  - MINORE: `edition_to_work` resta solo per un test congelato (la build usa la mappa di `attach_editions`); `subjects`/`authors`/`seeds` non controllano di essere liste; un gzip troncato ferma la build; seed delle liste nella forma `{"url": …}` non gestiti (da controllare sui dump reali in T5); alcune asserzioni dei test sono deboli (lunghezze invece del contenuto).
  - sha finale: 38f481e

## T4 · Generi e subject normalizzati [fatto]

Tipo: fetta verticale
Fonte: Il grafo › Attributi derivati (Genere); D6; D39 (encoder finto); casi di Test "Genere", "Generi", "Subject", "Derive"
Dipende da: T3
Codice esistente toccato: `build/olbuild/derive.py` (da T1)
Esecutore: agy
Obiettivo: Ogni libro ha uno dei 12 generi del prototipo e i subject scritti in modi diversi diventano un solo nodo con una chiave stabile.
Accettazione:

- T4-A1 — Dati i subject "Science fiction" e "Space opera", quando la build assegna i generi con l'encoder finto, allora entrambi vanno a `scifi`, senza scaricare modelli; un work con due subject `scifi` e uno `fantasy` è `scifi`.
- T4-A2 — Dato un work i cui subject non corrispondono a nessun genere, quando la build lo elabora, allora il suo genere è `other`.
- T4-A3 — Data l'etichetta "Magical realism" e la parola chiave "magic", quando la build cerca corrispondenze, allora non ne trova: le parole chiave valgono solo come parole intere.
- T4-A4 — Date le etichette "Space Opera" e "space opera", quando la build gira due volte sugli stessi dump, allora entrambe le volte diventano un solo subject con chiave `subject:space_opera`.
  Fuori scope: embedding reali (T6); controllo a mano sui subject reali (T5).
  Registro:
  - base: b39202f
  - caratterizzazione: `derive.py` non esiste ancora (il ticket lo crea); il comportamento della build che T4 non deve cambiare è fissato dai test congelati di T1 e T3.
  - test congelati: 62fcb2e — build/tests/test_genres.py, test_derive.py, fake_encoder.py
  - agy: conversation 245146e0-4040-4984-9122-a4d9f5a0ed51, status SUCCESS, esito BLOCCATO (l'agente non aveva strumenti di scrittura; corretto in 5261c13, tentativo non conteggiato)
  - agy: tentativo 1 avviato (rilancio)
  - agy: conversation 8b716048-bdc0-456e-9ebb-a0bf866d6396, status SUCCESS, esito DEVIAZIONE (fondata: vedi D1); i 26 test di T4 passavano, fallisce solo un test di T1. Working tree riportato a HEAD; il lavoro è salvato in `.egm/relate-hackaton/agy/T4-r1b.patch` e `T4-r1b-new/`.
  - D1 accettata: tolto il controllo `genre == "other"` dal test di T1 (776beec); ripristinato il lavoro di Antigravity, verificato da me: suite verde, test congelati invariati, nessun commento.
  - esecutore: agy (tentativi 1)
  - sha finale: a078d5d
  - review: OK da entrambi i revisori, nessun BLOCCANTE o IMPORTANTE.
  - MINORE (da riprendere in T5/T6): `merge_subjects` è O(n²) e ogni blocco è una matrice float64 512×N (circa 400 MB con 100k subject): da ridurre a blocchi anche sulle colonne o in float32 prima dei dump reali; le etichette dei subject vengono codificate due volte (in `merge_subjects` e in `subject_genres`), con il modello vero conviene riusare i vettori; "a_b" e "a b" danno la stessa chiave `subject:a_b` e la label del nodo dipende dall'ordine dei work; `subject_key` in `parse.py` non è più usata; il genere di un subject fuso è quello della sua etichetta scelta.

## T5 · Spike sui dump reali [fatto]

Tipo: fetta verticale (spike, _manuale_)
Fonte: Piano di lavoro › Fase 1 (Spike); Punti aperti; D6, D7, D9
Dipende da: T3, T4
Codice esistente toccato: `build/olbuild/cli.py`, `parse.py`
Esecutore: claude
Obiettivo: Si conoscono i numeri veri dei dump prima di scegliere finestra e soglie, e le regole del parser e dei generi sono confermate o corrette nel design doc.
Accettazione:

- T5-A1 — Dati i dump reali, quando si lancia il conteggio, allora le statistiche riportano, anno per anno dal 2022 al 2026, i work con descrizione e almeno 3 subject e le liste con almeno 6 di questi libri.
- T5-A2 — Dati gli stessi dump, quando il conteggio finisce, allora le statistiche riportano la quota di work senza lingua, la distribuzione dei gradi per tipo di nodo raggruppante, i 50 autori di grado più alto e quanti work cambiano anno (o escono dalla finestra) usando la prima pubblicazione.
- T5-A3 — Dati 50 subject reali con il genere assegnato e i 50 autori più frequenti, quando l'autore del progetto li controlla a mano, allora soglie dei generi e lista degli autori segnaposto sono confermate o corrette in D6 e D7, e D7 e D9 dicono dove stanno lingue e date e se esiste il dump del reading log.
  Fuori scope: prova del modello di embedding (T21); verifiche su Relate (T2).
  Registro:
  - base: 404002e
  - caratterizzazione: il comportamento di `cli.py build` e del parser che T5 non deve cambiare è fissato dai test congelati di T1 e T3; nessun test in più.
  - test congelati: 9cdc3f8 — build/tests/test_spike.py (contratto: chiave `spike` in stats.json; `per_year` conta i work con anno esatto Y, non cumulativo)
  - T5-A3 non testabile automaticamente per la parte manuale: i test verificano solo che le statistiche contengano il campione di 50 subject con genere e i 50 autori di grado più alto.
  - esecutore: claude
  - Le statistiche dello spike le scrive `cli.py build` sotto la chiave `spike` di `stats.json`; il calcolo sta nel modulo nuovo `build/olbuild/spike.py`. `parse.py` ha `iter_works` (lettura in streaming) e `list_work_keys` (condivisa con `graph.py`).
  - Memoria (decisione con l'utente, 2026-11-27): la macchina ha 4 GB di RAM, e leggere tutti i work prima di filtrarli non ci sta. Ora la build filtra la qualità durante la lettura e scarta subito i work con `first_publish_date` prima del primo anno utile (min(finestra, 2022)), che non possono entrare nella finestra: è equivalente a D7. Di questi tiene solo la chiave e l'anno minimo delle edition, per contare `year_changes`.
  - `year_changes` conta i work che con le sole edition sarebbero nella finestra: `changed` se `first_publish_date` cambia l'anno, `left_window` se li fa uscire.
  - Liste reali (dump 2026-10-31): 272.921 liste, 0 righe rotte; seed: 1.269.358 edition, 1.098.787 work, 49.118 autori (ignorati), 2.487 nella forma `{"thing": {"key": …}, "notes": …}` (non lette, 0,1%), alcune centinaia di stringhe `subject:`/`person:` (ignorate).
  - Dump: scaricati da archive.org in `build/dumps/` (lists, reading-log, authors, works, editions del 2026-10-31); il dump del reading log esiste (125 MB).
  - review: correttezza OK; conformità con 2 IMPORTANTI: (1) il campione dei generi non diceva da dove viene il genere, e senza encoder nella CLI (arriva in T6) le soglie 0,80 e 0,95 di D6 non entrano in gioco; (2) i work senza `first_publish_date` restavano in memoria interi. Corretti in fix(T5): ogni voce di `genre_sample` ha `source` (`keyword`, `embedding`, `none`); la prima lettura dei works tiene solo chiave e anni (`slim_work`), e titolo, descrizione, subject e autori si rileggono con una seconda passata solo per i work nella finestra (`fill_works`).
  - Misura sui dump reali (primo pezzo del dump dei works, 1,64 M righe): 42.745 work tenuti, 8.573 scartati in anticipo, picco 46 MB (circa 600 byte per work); quasi nessun work ha `first_publish_date`. Stima sul dump intero: circa 1,1 M work tenuti, circa 700 MB.
  - Le soglie di D6 (0,80 e 0,95) non si possono controllare finché la CLI non ha l'encoder: il controllo a mano di T5-A3 copre ora solo le parole chiave; quello delle soglie si rimanda a dopo T6.
  - verifica del fix: OK da entrambi i revisori.
  - sha finale (parte automatica): b9b5459
  - MINORE: `year_changes` non conta i work che entrano nella finestra solo grazie a `first_publish_date` (edition dopo il 2026); il ramo `left_window` dei work non anticipati scatta solo con `--max-years` < 5 e non ha un test; `top_authors` non mostra il peso dei segnaposto già in lista (li toglie `parse_authors`); il campione dei subject è uniforme, quindi sui dump reali sarà fatto soprattutto di subject di grado 1; la seconda passata rilegge i 4 GB del dump dei works; `fill_works` non ricontrolla la qualità se un work compare due volte nel dump; nessun test controlla `source` di `genre_sample`.
  - Fatto (parte manuale, era da fare): a download finito, lanciare `cd build && uv run python -m olbuild.cli build --dumps dumps/ --out out/spike-data --rl-out out/spike-rl --stats-out out/stats.json` e leggere la chiave `spike` di `out/stats.json`; poi l'autore controlla i 50 subject di `genre_sample` e i 50 autori di `top_authors`, e si aggiornano D6, D7 e D9 (dove stanno lingue e date, reading log presente, seed `{"thing": …}` delle liste).
  - Spike sui dump reali (2026-10-31): build completa in 4283 s, picco 3363 MB, nessuna riga rotta (114.380.411 righe). Work di qualità per anno 2022–2026: 3.296, 1.904, 1.916, 2.171, 1.777; liste con almeno 6 di questi: 9, 7, 7, 7, 1. Dopo il pruning: 10.266 libri, 18.993 nodi, 50.804 archi, snapshot 5,9 MB; liste idonee 71, liste di test 32. Il 32% dei libri non ha lingua; `first_publish_date` cambia l'anno di un solo libro. Gradi prima del pruning: autori 12.559 (11.211 di grado 1, max 77), subject 26.580 (18.821 di grado 1, max 3.099), liste 2.549 (2.109 di grado 1, max 37). `max_work_degree` dopo il pruning: 770.
  - Decisioni dell'autore (2026-11-27) sul controllo a mano (T5-A3): soglia dei generi da 0,80 a 0,86 (con e5 il coseno sta quasi sempre tra 0,79 e 0,88; con 0,80 i generi erano quasi tutti sbagliati, con le sole parole chiave il 72% resterebbe `other`); editori e istituzioni tra gli autori segnaposto (regola sulle parole da ente in `parse.py`, `is_placeholder_author`); D6, D7 e D9 aggiornati nel design doc. Test nuovi: `build/tests/test_spike_decisions.py`.
  - verifica: correttezza con 1 IMPORTANTE (la regola scartava cognomi veri come "William H. Press"); corretto: Press, Publisher, Center, Centre, Institut valgono come ente solo senza un'iniziale puntata nel nome. D7 aggiornato.
  - verifica di conformità: 1 IMPORTANTE (D7 diceva che il nome dell'ente resta nella scheda del libro, il codice lo toglieva); corretto nel codice: `parse_authors` raccoglie i nomi degli enti a parte e `build_graph` li mette in `all_author_names` (campo `authors` dei libri), senza nodo autore; test `test_t5_a3_publisher_name_stays_on_the_book`. Le due righe del Registro di T20 finite nel commit 6a08b4a appartengono a T20.
  - verifica della correttezza: OK. MINORE: una persona con cognome Press, Center o Centre senza iniziale puntata ("William Press") viene ancora scartata come ente.
  - verifica di conformità del fix: OK.
  - sha finale: 06efd8e

## T6 · Embedding dei libri nella build [fatto]

Tipo: fetta verticale
Fonte: Il grafo › Attributi derivati (Embedding); Build e consegna; D2 (Embedding), D5, D39
Dipende da: T4
Codice esistente toccato: `build/olbuild/derive.py`, `export.py`, `snapshot_schema.json`, `build/pyproject.toml`
Esecutore: claude
Obiettivo: Ogni libro dello snapshot porta il suo vettore compresso, calcolato con lo stesso modello che userà il browser, e lo snapshot dice quale modello e quali prefissi usare.
Accettazione:

- T6-A1 — Dati i dump di prova e l'encoder finto, quando si lancia la build, allora ogni libro dello snapshot ha un vettore codificato che, decodificato, ha la dimensione dichiarata e norma circa 1.
- T6-A2 — Dato lo snapshot, quando lo si legge, allora l'intestazione riporta nome del modello, dimensione e i prefissi `query:` e `passage:`, e il testo incorporato di ogni libro è titolo più descrizione con il prefisso `passage:`.
- T6-A3 — Dato il modello vero, quando si lancia il test lento (escluso di default), allora la build produce vettori senza errori.
  Fuori scope: encoder nel browser (T21).
  Registro:
  - base: 7ab8c27
  - caratterizzazione: il comportamento che T6 non deve cambiare (build senza encoder con embedding neutro, schema dello snapshot, generi) è fissato dai test congelati di T1, T3, T4 e T5; nessun test in più.
  - test congelati: 02daf34 — build/tests/test_embedding.py (il test lento costruisce da sé l'encoder con `SentenceTransformer`; con un encoder qualsiasi l'intestazione riporta `intfloat/multilingual-e5-small`)
  - esecutore: claude
  - Dipendenze: `sentence-transformers` e `torch` dall'indice CPU di PyTorch (`[tool.uv.sources]`), per non scaricare le librerie CUDA; `.venv` circa 1,1 GB. Marker `slow` registrato in `pyproject.toml` ed escluso di default (`-m 'not slow'`); il test lento si lancia con `uv run pytest -m slow` (passa in 24 s, modello scaricato da Hugging Face).
  - Il testo incorporato è `"<titolo>. <descrizione>"` con prefisso `passage: `, a lotti di 256. `python -m olbuild.cli` usa il modello vero (`sentence_encoder`); `main(argv, encode=None)` lascia l'embedding neutro, come fissa il test di T1. `snapshot_schema.json` non è cambiato: il formato di `emb` e dell'intestazione c'era già.
  - sha finale: bb2dac6
  - review: OK da entrambi i revisori, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: `sentence_encoder(model_name)` accetta un modello qualsiasi ma l'intestazione dichiara sempre `intfloat/multilingual-e5-small`; nessun test esegue `sentence_encoder` (il test lento costruisce l'encoder da sé); riga vuota in più a fine `derive.py`; una riga di `export.py` supera 140 caratteri; ruff non è installato, quindi il linter non è stato eseguito.

## T7 · Topic e pruning del grafo [fatto]

Tipo: fetta verticale
Fonte: Il grafo › Attributi derivati (Topic, Grado), Pruning; D8; casi di Test "Pruning" (primo e terzo), "Export" (snapshot)
Dipende da: T3
Codice esistente toccato: `build/olbuild/derive.py`, `prune.py`, `export.py`
Esecutore: agy
Obiettivo: Il grafo della demo è potato come nel paper di Pixie: cadono i gruppi con un solo libro e il 10% di subject e liste più generici, mentre gli autori restano tutti.
Accettazione:

- T7-A1 — Dati 10 subject e liste con almeno 2 libri e un autore con entropia massima, quando la build pota, allora cade un solo nodo, il subject o la lista con entropia più alta, e l'autore resta.
- T7-A2 — Dato un gruppo che dopo il taglio resta con un solo libro, quando la build pota, allora anche lui cade, e la pulizia si ripete finché non cambia più nulla.
- T7-A3 — Dato lo snapshot della fixture, quando lo si legge, allora ogni gruppo ha il suo grado e `max_work_degree` è il grado massimo tra i libri; i vettori dei topic non compaiono nello snapshot.
  Fuori scope: varianti per la valutazione (T8).
  Registro:
  - base: bfa17de
  - caratterizzazione: `prune.py` non esiste ancora; il comportamento della build che T7 non deve cambiare (snapshot, generi, embedding, statistiche dello spike) è fissato dai test congelati di T1, T3, T4, T5 e T6; nessun test in più.
  - test congelati: 8e8b8a6 — build/tests/test_prune.py (interfaccia: `olbuild.prune.prune_graph(graph, work_topics) -> Graph`; `main(argv, encode=None, vectorizer_params=None)`)
  - Interpretazione del design: la pulizia (passi 1 e 3 di Pruning) toglie i B con un solo libro, autori compresi; gli autori sono esclusi solo dal taglio per entropia. Il passo 3 toglie anche i work rimasti senza archi.
  - `scikit-learn` aggiunto in `pyproject.toml` (previsto da D3; era già installato come dipendenza di `sentence-transformers`).
  - T7-A2 "la pulizia si ripete finché non cambia nulla": il taglio toglie solo Subject e List, quindi dopo la seconda pulizia il grafo è già stabile; i test verificano il punto fisso (potare di nuovo non cambia nulla).
  - `vectorizer_params`: con `main(..., vectorizer_params=None)` valgono i parametri dei test di D39 (`min_df=1, max_df=1.0`), `python -m olbuild.cli` passa quelli di produzione di D8, come per l'encoder. Le statistiche dello spike restano sul grafo prima del pruning.
  - agy: tentativo 1 avviato
  - agy: conversation 51deb8e9-0114-43f8-8af3-c24bcad6bef8, status SUCCESS, esito DEVIAZIONE (fondata: vedi D3); lavoro salvato in `.egm/relate-hackaton/agy/T7-r1.patch` e `T7-r1-new/`.
  - D2 e D3 accettate: test aggiornati in 417734d (test di T1 con i valori del grafo potato; sette test di T3 e T4 con un libro compagno dello stesso autore; in `test_t3_a3_list_edition_seed_becomes_work_and_subject_seed_ignored` una seconda lista con gli stessi libri, che cade lei nel taglio a pari entropia; `test_t7_a2_pruning_again_changes_nothing` sostituito da `test_t7_a2_one_pruning_leaves_no_small_group_and_no_isolated_work`). Test congelati di T7 da qui: 417734d — build/tests/test_prune.py.
  - Nella fixture di T1 la lista `list:OL2L` (quella con il seed edition) cade nel taglio per entropia: `test_t1_a1_list_seed_edition_becomes_its_work` ora controlla che non ci sia; il seed edition → work resta coperto da `test_t3_a3_list_edition_seed_becomes_work_and_subject_seed_ignored`.
  - Ripristinato il lavoro di Antigravity; tolto da me il ripiego silenzioso su topic uniformi quando `CountVectorizer` fallisce (non serviva a nessun test).
  - esecutore: agy (tentativi 1)
  - review: correttezza con 1 IMPORTANTE (`CountVectorizer` senza vocabolario fa fallire la build con un traceback); conformità OK. Giro di fix affidato ad Antigravity: errore esplicito, niente ripiego.
  - agy: tentativo 2 avviato (rilievi della review)
  - agy: conversation 51deb8e9-0114-43f8-8af3-c24bcad6bef8, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo `cli.py` e `derive.py` toccati, test congelati invariati.
  - verifica del fix: OK da entrambi i revisori.
  - sha finale: 761cfdd
  - MINORE: `except ValueError` in `work_topics` è ampio, e anche parametri incoerenti (`max_df` sotto `min_df` su un corpus piccolo) diventano "LDA found no terms", con l'errore originale in coda; nessun test copre l'uscita con errore; con `vectorizer_params=None` valgono i parametri dei test, con un dizionario parziale si parte da quelli di produzione; `graph.all_author_names or graph.author_names` è un ripiego per i grafi costruiti a mano nei test; anche la prima pulizia toglie i work senza archi (stesso risultato del design).

## T8 · Liste di test e grafi di valutazione [fatto]

Tipo: fetta verticale
Fonte: Il grafo (tre varianti), Perimetro (punto 4); Valutazione (punto 1); D2 (Varianti, Liste di test), D8, D9 (Liste di test), D39 (Poche liste); casi di Test "Perimetro" (liste di test), "Pruning" (varianti), "Export" (lista da 7, meno di 60 liste)
Dipende da: T7
Codice esistente toccato: `build/olbuild/perimeter.py`, `prune.py`, `export.py`
Esecutore: claude
Obiettivo: La build produce, oltre allo snapshot della demo, i due grafi di valutazione e l'elenco delle liste di test, senza che le liste di test influenzino i grafi su cui si valuta.
Accettazione:

- T8-A1 — Dati i dump di prova, quando si lancia la build, allora i due file di valutazione non contengono le liste di test né i loro archi, ma contengono i loro libri; lo snapshot della demo contiene anche le liste di test.
- T8-A2 — Dati gli stessi dump, quando si confrontano i file, allora il grafo di valutazione senza taglio ha gli stessi libri di quello potato o più, e tutti i gruppi con almeno 2 libri.
- T8-A3 — Data una lista di test con 7 libri, 2 dei quali tolti dal pruning del grafo di valutazione, quando la build scrive le liste di test, allora quella lista è esclusa e il conteggio delle scartate e delle liste quasi uguali (Jaccard > 0,5) compare nelle statistiche.
- T8-A4 — Dati meno di 60 liste idonee, quando la build finisce, allora scrive comunque le liste e i file di valutazione e segna nelle statistiche che la valutazione è solo qualitativa.
  Fuori scope: pagina di valutazione (T27).
  Registro:
  - base: e7ede18
  - caratterizzazione: il comportamento della build che T8 non deve cambiare (snapshot della demo potato, statistiche dello spike, generi, embedding) è fissato dai test congelati di T1, T3–T7; nessun test in più.
  - test congelati: cd25cbc — build/tests/test_eval_graphs.py (interfaccia: `olbuild.export.finalize_test_lists(candidates, eval_graph) -> (lists, stats)`; chiavi `test_lists_discarded`, `test_lists_near_duplicates`, `eval_quantitative` in stats.json)
  - Lettura di D9 con D39: liste di test = tutte le idonee sotto 60 (valutazione solo qualitativa), la metà delle idonee da 60 a 399, 200 da 400 in su.
  - esecutore: claude
  - Scelta delle liste in `perimeter.py` (`choose_test_lists`: idonee = liste con almeno 6 libri del perimetro, prima del pruning; campione con `random.Random(42)`, libri di ogni lista mescolati con lo stesso generatore). `without_lists` toglie le liste di test e i loro archi; le tre varianti si potano con gli stessi topic (`prune_graph(..., cut_hubs=False)` per quella senza taglio).
  - `eval-unpruned.json.gz` ha anche lui la versione `<version>-eval`: lo schema dello snapshot accetta solo `<version>` o `<version>-eval`, e il design non dà un nome diverso.
  - Le liste quasi uguali si confrontano con le liste del grafo di valutazione già potato. In stats.json anche `test_lists_eligible` e `test_lists`.
  - review: correttezza con 2 IMPORTANTI (Jaccard contro tutte le liste con copie degli insiemi, e ricerca lineare dei duplicati in `list_members`: costo quadratico sui dump reali); conformità OK. Corretti in fix(T8): indice libro → liste e unione calcolata come somma meno intersezione; `list_members` con dizionari ordinati, calcolato una volta sola; `without_lists` non copia gli archi che non cambia. Prova sintetica (100k libri, 270k liste, 2 M archi): scelta 1,5 s, controllo delle liste 2 s, picco 764 MB.
  - verifica del fix: OK da entrambi i revisori.
  - sha finale: e4bda0e
  - MINORE: a livello di build i test di T8-A3 controllano solo che i conteggi in stats.json siano interi (lo scarto della lista da 7 è verificato su `finalize_test_lists`); `eval-unpruned.json.gz` ha la stessa versione `-eval` di `eval.json.gz`.

## T9 · Finestra variabile e limiti di dimensione [fatto]

Tipo: fetta verticale
Fonte: Il grafo › Perimetro (Finestra variabile); Parametri (Finestra, Limite del grafo); Piano di lavoro › Comando della build; D9 (Finestra, Reading log, Budget, Ultimo ripiego), D39; casi di Test "Finestra", "Export" (oltre `--size-limit`)
Dipende da: T6, T8
Codice esistente toccato: `build/olbuild/window.py`, `cli.py`, `parse.py`, `export.py`
Esecutore: agy
Obiettivo: La build sceglie da sola la finestra più larga, da 2 a 5 anni, che tiene il grafo e lo snapshot sotto i limiti, e dà alla versione il nome della finestra scelta.
Accettazione:

- T9-A1 — Dati conteggi finti di 10 nodi per anno dal 2021 al 2026 e i limiti `--node-limit 35 --max-years 5`, quando la build sceglie la finestra, allora parte da 2023–2026, scende a 2024–2026 dopo il pruning, chiama la versione `ol-2024-2026-v1` e non include mai il 2021.
- T9-A2 — Dato uno snapshot compresso oltre il limite di dimensione, quando la build lo scrive, allora scende di un anno senza ricalcolare embedding, subject, generi e LDA.
- T9-A3 — Data l'opzione del reading log, quando la build gira, allora tiene solo i work che compaiono almeno una volta in quel dump.
- T9-A4 — Dati limiti che neanche la finestra di 2 anni con il reading log rispetta, quando la build gira, allora si ferma con un errore che riporta i conteggi.
  Fuori scope: file `.rl` (T11).
  Registro:
  - base: dedc8dc
  - caratterizzazione: `window.py` non esiste ancora; il comportamento della build con la finestra fissa di default (2022–2026, `--max-years 5`) che T9 non deve cambiare sui dump di prova è fissato dai test congelati di T1, T3–T8; nessun test in più.
  - test congelati: 6aabd3b — build/tests/test_window.py (interfaccia: `olbuild.window.choose_first_year(count, pruned_count, node_limit, max_years)`; LDA osservata come `olbuild.cli.work_topics`, chiamata una volta sola)
  - Reading log reale (dump 2026-10-31, 13,2 M righe): TSV a 4 colonne senza JSON (`/works/OL…W`, edition o `\N`, scaffale, data), non il "campo `work.key`" di D9: da correggere nel design doc.
  - agy: tentativo 1 avviato
  - agy: conversation 82dd735b-bac4-4567-8d07-f83db402e17d, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo file di produzione in `build/olbuild/`, test congelati invariati, nessun commento, suite verde (Python 129, web 62, test lento ok).
  - esecutore: agy (tentativi 1)
  - Il commit 3cec6bd (feat) ha svuotato per errore questo file (script del master); ripristinato in 2f7eb53 e completato nel commit successivo.
  - Scelte dell'implementazione: `_pre_pruning_nodes` conta i subject come etichette normalizzate prima della fusione per coseno (approssimazione per eccesso del conteggio "dopo il perimetro", che con i dati reali può scegliere una candidata più stretta); `cached_encoder` e la deduplica per testo in `work_embeddings` fanno sì che nessun testo si codifichi due volte; il filtro del reading log si applica alla lettura dei works, quindi con `--reading-log` anche le statistiche dello spike valgono sul sottoinsieme del reading log.
  - review: correttezza con 1 IMPORTANTE (D9 descriveva ancora il "campo `work.key`" del reading log), conformità OK. Corretto da me nel design doc (D9, voce Reading log) in fix(T9); nessun codice da cambiare.
  - verifica del fix: OK da entrambi i revisori.
  - sha finale: eaa0064
  - MINORE: `--max-years` non ha un limite superiore (con 8 la finestra parte dal 2019, oltre i 5 anni del design); ruff non è installato, quindi il linter non è stato eseguito.

## T10 · Luoghi ed epoche come subject (opzionale) [fatto]

Tipo: fetta verticale
Fonte: Decisioni fissate (Luoghi ed epoche); D2 (`kind`), D9 (Luoghi ed epoche)
Dipende da: T9
Codice esistente toccato: `build/olbuild/parse.py`, `export.py`, `cli.py`
Esecutore: agy
Obiettivo: Se dopo la prima build vera i subject per libro risultano scarsi, l'autore può rilanciarla aggiungendo luoghi ed epoche come subject.
Accettazione:

- T10-A1 — Dato un work con luoghi ed epoche, quando la build gira con l'opzione dei luoghi, allora lo snapshot ha subject con tipo `place` e `time` collegati a quel work.
- T10-A2 — Dato lo stesso work, quando la build gira senza l'opzione, allora nessun subject ha un tipo e lo snapshot è come prima.
- T10-A3 — Data la prima build reale, quando l'autore controlla la mediana dei subject per libro dopo il pruning, allora la decisione (rilanciare con l'opzione o no) è annotata nel registro. _manuale_
  Fuori scope: uso di luoghi ed epoche negli algoritmi oltre al normale nodo subject.
  Registro:
  - base: 9389045
  - caratterizzazione: il comportamento senza `--with-places` che T10 non deve cambiare (T10-A2) è fissato dai test congelati di T1, T3–T9; nessun test in più.
  - test congelati: 2995be2 — build/tests/test_places.py (`kind` nel record del subject; `label` originale, chiave normalizzata; archi `HAS_SUBJECT`)
  - Decisione del master: una chiave che viene sia da `subjects` sia da luoghi/epoche è un solo nodo con `kind: subject`; tra luogo ed epoca vince `place`. Luoghi ed epoche non contano per il filtro di qualità (almeno 3 voci di `subjects`).
  - T10-A3 è manuale: la mediana dei subject per libro si guarda dopo la prima build reale (dopo T5).
  - agy: tentativo 1 avviato
  - agy: conversation e468cced-1913-4033-8d9f-20cdddca50dd, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo file di produzione, test congelati invariati, nessun commento, suite verde (Python 132, web 62).
  - esecutore: agy (tentativi 1)
  - review: OK da entrambi i revisori, nessun BLOCCANTE, IMPORTANTE o MINORE.
  - sha finale (parte automatica): 5699723
  - In attesa (T10-A3, manuale): dopo la prima build reale (spike di T5) l'autore guarda la mediana dei subject per libro dopo il pruning e decide se rilanciare con `--with-places` (D9: sotto 4).
  - T10-A3 (decisione dell'autore, 2026-11-27): dopo il pruning la mediana dei subject per libro è 3 (media 4,3), sotto 4: la build del catalogo si lancia con `--with-places`. Annotato in D9.

## T11 · File `.rl` del catalogo per i giudici [fatto]

Tipo: fetta verticale
Fonte: Vincoli (Concorso); Build e consegna (Export); Rischi (`.rl` oltre 100 MB); D9 (File `.rl`), D17
Dipende da: T2, T9
Codice esistente toccato: `build/olbuild/make_rl.py`, `cli.py`
Esecutore: claude
Obiettivo: Il repo contiene uno store Relate ispezionabile con il catalogo della demo, oppure, se lo spike ha mostrato che non si può scrivere, il ripiego previsto.
Accettazione:

- T11-A1 — Dato lo strumento nativo di Relate trovato nello spike, quando si lancia la build, allora esce `data/<version>.rl` e una query sul file restituisce lo stesso numero di libri e di archi dello snapshot.
- T11-A2 — Dato un `.rl` oltre 100 MB, quando la build lo scrive, allora lo comprime; se anche compresso supera il limite, la build scende di un anno.
- T11-A3 — Dato che lo strumento nativo non esiste, quando si lancia la build, allora non c'è nessun `.rl`, la build non fallisce e le statistiche lo segnalano.
  Fuori scope: sessioni demo nel `.rl` (T49).
  Registro:
  - base: e8831c9
  - caratterizzazione: il comportamento della build che T11 non deve cambiare (snapshot, file di valutazione, statistiche) è fissato dai test congelati di T1, T3–T10; nessun test in più.
  - Prova dello strumento nativo (2026-11-28): `relate-db` esiste su PyPI (1.3.0 e 1.4.0); in un ambiente isolato `relate.connect("<file>.rl")` crea il file, scrive nodi, archi e `vector(..., INT8)` e lo rilegge con `read_only=True`. La build usa `relate-db==1.3.0`, la stessa versione del motore WASM del browser.
  - test congelati: dc2ffa2 — build/tests/test_make_rl.py (interfaccia: `olbuild.make_rl.RL_SIZE_LIMIT_BYTES` letta alla scrittura; `relate` importato solo alla scrittura; file `<rl-out>/<version>.rl` o `.rl.gz`; `stats["rl"]` con `written`, `path`, `bytes`, `compressed` oppure `reason`)
  - esecutore: claude. Implementazione: `make_rl.py` scrive il `.rl` con gli statement di D27 (indici su `key`, nodi, `vector(..., 384, INT8)`, archi, full-text, vettoriale, `CatalogVersion` per ultimo); `cli.py` prova il `.rl` dentro la scelta della finestra, dopo il controllo sullo snapshot, e scende di un anno se anche il gzip supera il limite. I 9 test di T11 passano; fallisce solo il test congelato di T1 della deviazione D5. Dopo D5 (accettata) il test di T1 è aggiornato e la suite è verde (Python 146).
  - review: correttezza con 1 IMPORTANTE (indice vettoriale chiamato `work_embedding` invece di `work_emb` di D10), conformità OK. Corretto in fix(T11) (fbe4445); verifica OK da entrambi i revisori.
  - MINORE: un errore di Relate diverso dal pacchetto mancante (disco pieno, query) fa fallire la build; il `.rl` si scrive durante la scelta della finestra, prima dei file di valutazione, quindi un errore successivo lascia un `.rl` senza snapshot completo; senza strumento nativo un `.rl` vecchio della stessa versione resta in `--rl-out`; nessun test controlla il nome `work_emb` dell'indice vettoriale.
  - Decisione dell'autore (2026-11-28): approvate in anticipo le decisioni consigliate da me che non sono di design (es. correzioni ovvie ai test), mentre è assente.
  - sha finale (codice): fbe4445
  - Build reale (2026-11-28, `--with-places`, dump del 2026-10-31 in `build/dumps/`, `--node-limit 80000 --max-years 5 --size-limit 40`): 78 minuti, picco di RAM 4,1 GB (LXC con 6 GB). Finestra 2022–2026 (`ol-2022-2026-v1`): 10.452 libri, 20.048 nodi, 55.176 archi, snapshot 6,0 MB; 71 liste idonee, 34 liste di test, valutazione quantitativa sì. Il `.rl` grezzo pesa 101,3 MB, sopra il limite di GitHub: la build l'ha compresso in `data/ol-2022-2026-v1.rl.gz` (24,6 MB). Riaperto con `relate-db`: 10.452 `Work` e 55.176 archi come lo snapshot, `CatalogVersion` presente, subject con `kind` `subject`/`place`/`time`. Commit 32b8172 (anche `web/public/data/`, che sostituisce lo snapshot di prova di T1).
  - Nota per l'autore: lo snapshot reale ha lo stesso nome di versione di quello di prova (`ol-2022-2026-v1`); un Chrome che ha già importato lo snapshot di prova non reimporta: cancellare i dati del sito (o "Dimentica tutto" quando ci sarà). Il README per aprire il `.rl.gz` è T52.

## T12 · Avvio robusto: schede, import interrotto, rete assente [fatto]

Tipo: fetta verticale
Fonte: Build e consegna (Primo avvio, Nuova versione: `CatalogVersion` per ultimo); D10 (due schede), D24 (controllo all'avvio), D27, D29; casi di Test "Schede" (seconda scheda)
Dipende da: T1, T2
Codice esistente toccato: `web/src/workers/relate.worker.ts`, `web/src/app/main.ts`, `web/src/screens/welcome.ts`, `web/src/screens/settings.ts`
Esecutore: claude
Obiettivo: L'app si apre correttamente anche nei casi difficili: seconda scheda, import interrotto, rete assente, e chiede a Chrome di non cancellare i dati.
Accettazione:

- T12-A1 — Data l'app aperta in una scheda, quando la si apre in una seconda, allora la seconda mostra "Sottobanco is already open in another tab. Close it, then reload this page." nel riquadro di errore esistente e non tocca lo store.
- T12-A2 — Dato un import interrotto chiudendo la scheda a metà, quando si riapre l'app, allora l'import riparte da zero e il catalogo finale è completo, senza nodi doppi.
- T12-A3 — Dato un catalogo già caricato e la rete assente, quando si riapre l'app, allora parte con la versione già caricata, senza errori.
- T12-A4 — Dato il primo avvio, quando l'import finisce, allora l'app ha chiesto lo storage persistente e le Impostazioni mostrano se Chrome l'ha concesso.
  Fuori scope: aggiornamento a una nuova versione (T44).
  Registro:
  - base: f39bb05
  - caratterizzazione: il comportamento che T12 non deve cambiare (scelta tra import e versione salvata in `syncCatalogue`, import dello snapshot) è fissato dai test congelati di T1 (`web/src/app/catalogue.test.ts`, `web/src/core/relateImport.test.ts`); il riquadro d'errore generico della schermata di benvenuto lo fissano i test di T12 (titolo, testo e "Try again" invariati).
  - test congelati: e5665e2 — web/src/core/storeLock.test.ts, web/src/core/relateService.test.ts, web/src/app/catalogueStart.test.ts, web/src/screens/welcome.test.ts, web/src/screens/settings.test.ts (interfacce: `acquireStoreLock`, `createRelateService` e `STORE_LOCKED_MESSAGE`, `CatalogueStatus.persisted`, `catalogueErrorAlert`, `persistenceText`)
  - D6 (accettata): il `LockManager` finto di `storeLock.test.ts` ora chiama la callback quando il lock è libero (b4aef55).
  - esecutore: claude
  - Scelte: la logica del worker Relate è in `core/relateService.ts` (lock, apertura, handler), testabile in Node; il worker la collega a Web Locks, OPFS e WASM. L'import non usa più `db.reset()`: `clearCatalog` cancella `CatalogVersion` e poi i nodi del catalogo a lotti (D24), così i nodi utente restano. Lo snapshot si legge prima da OPFS e si scarica solo se manca, e si carica prima di cancellare il catalogo: se il download fallisce, lo store resta com'era. `persist()` si chiama solo dopo un import, altrimenti si legge `persisted()`.
  - Prova in Chromium headless (Playwright, dev server): seconda scheda con il messaggio di D10 nel riquadro d'errore e senza "Try again"; chiusa la prima e ricaricata la seconda, il catalogo è pronto; Impostazioni mostra lo stato della persistenza (headless: non concessa); nessun errore JS.
  - review: OK da entrambi i revisori, nessun BLOCCANTE o IMPORTANTE.
  - sha finale: 7f20bec
  - MINORE: in Impostazioni l'ascolto di `onCatalogueChange` si toglie al primo `hashchange`, anche dentro le Impostazioni, e si accumula se l'hash non cambia; il lock negato resta tale fino al ricaricamento (voluto); se il caricamento del catalogo fallisce, Impostazioni resta su "Checking whether Chrome keeps…"; se la scheda si chiude tra la fine dell'import e `persist()`, gli avvii dopo leggono solo `persisted()` e non lo chiedono più; uno snapshot illeggibile in OPFS non ripiega sul download.

## T13 · Indice del grafo in cache [fatto]

Tipo: fetta verticale
Fonte: Fondamenta comuni › Moduli condivisi (`graphIndex`); D12, D32; caso di Test "`graphIndex`"
Dipende da: T1
Codice esistente toccato: `web/src/core/graphIndex.ts`, `web/src/workers/algo.worker.ts`
Esecutore: agy
Obiettivo: Dal secondo avvio il grafo in memoria si carica dalla cache invece di essere ricostruito dallo snapshot, e una cache vecchia o rovinata non fa danni.
Accettazione:

- T13-A1 — Dato l'indice costruito dalla fixture, quando lo si salva in cache e lo si rilegge, allora tutti i dati riletti sono identici a quelli salvati.
- T13-A2 — Data una cache scritta per un'altra versione del catalogo, quando l'app parte, allora la ignora e ricostruisce l'indice dallo snapshot.
- T13-A3 — Data una cache illeggibile, quando l'app parte, allora ricostruisce l'indice senza errori visibili.
- T13-A4 — Dato Chrome reale, quando si apre `relate-check.html`, allora il caso della cache su OPFS mostra "pass". _manuale_
  Fuori scope: misure su catalogo reale (T28).
  Registro:
  - base: cad01d2
  - caratterizzazione: il comportamento di `buildGraphIndex` e del worker degli algoritmi che T13 non deve cambiare è fissato dai test congelati di T1 (`web/src/core/graphIndex.test.ts`, `pipeline.test.ts`, `pixie.test.ts`); nessun test in più.
  - test congelati: 0167e5f — web/src/core/graphIndexCache.test.ts, web/src/test/memStorage.ts (interfaccia: `loadGraphIndex(storage, version, getSnapshot)` in `graphIndex.ts`; la versione si controlla nell'intestazione del file)
  - Non coperti dai test automatici: cablaggio in `algo.worker.ts` con lo storage OPFS e il caso OPFS in `relate-check.html` (T13-A4, manuale).
  - agy: tentativo 1 avviato
  - agy: conversation 8eb09358-12be-4ae2-9b83-92de30a9a7c2, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo file di produzione in `web/src/`, test congelati invariati, nessun commento, suite verde (vitest 67, build web ok, Python 132).
  - esecutore: agy (tentativi 1)
  - Con la cache valida l'indice non si ricostruisce, ma i dati dei libri (`books`) si leggono ancora dallo snapshot al primo run: spostarli nel main thread è T14.
  - Esito in Chromium headless (Playwright, server di sviluppo): tutti i 18 casi di `relate-check.html` "pass", compreso "graphIndex cache on OPFS" (firstCalls=1, secondCalls=0, identical=true). T13-A4 resta da confermare nel Chrome dell'autore.
  - review: OK da entrambi i revisori, nessun BLOCCANTE o IMPORTANTE.
  - sha finale (parte automatica): 8749538
  - MINORE: le cache di versioni vecchie (`graphindex-<vecchia>.bin`) restano in OPFS (da pulire con la nuova versione del catalogo, T44); la validazione della cache non controlla chiavi uniche né `maxWorkDegree`; due `run` in parallelo con cache valida possono leggere lo snapshot due volte; il controllo `NotFoundError` è duplicato tra `relateCheck.worker.ts` e `opfsStorage.ts`; non c'è una configurazione di ESLint.
  - In attesa dell'autore (T13-A4, manuale): stesso controllo di T2, nella stessa pagina: `cd web && npm run dev`, aprire http://localhost:5173/relate-hackaton/relate-check.html nel proprio Chrome e confermare che anche "graphIndex cache on OPFS" mostra "pass".
  - Confermato dall'autore (2026-11-28): T13-A4 "pass" nel suo Chrome (tutti i 18 casi di `relate-check.html`).

## T14 · Ricerca reattiva e libri nel main thread [fatto]

Tipo: fetta verticale
Fonte: D11 (Coda nel main thread), D34; casi di Test "`relateClient`", "`labels`"
Dipende da: T1
Codice esistente toccato: `web/src/core/relateClient.ts`, `web/src/core/labels.ts`, `web/src/screens/onboarding.ts`
Esecutore: agy
Obiettivo: La ricerca dei libri resta veloce anche mentre l'app scrive, e le schermate leggono titoli e autori con una sola query per schermata.
Accettazione:

- T14-A1 — Data una scrittura già in coda, quando arriva una ricerca dell'utente, allora la ricerca viene eseguita prima della scrittura.
- T14-A2 — Dati tre libri da mostrare, uno già letto prima, quando la schermata si prepara, allora parte una sola query per i due mancanti e la schermata mostra tutti e tre.
- T14-A3 — Dato un libro che non esiste nel catalogo, quando la schermata lo mostra, allora compare la sua chiave al posto del titolo, senza errori.
- T14-A4 — Dato l'utente che scrive nella ricerca dell'onboarding, quando smette di digitare per 200 ms, allora parte una sola ricerca.
  Fuori scope: etichette dei nodi raggruppanti nel grafo (T23).
  Registro:
  - base: 3f357bf
  - caratterizzazione: il comportamento attuale di `labels.ts` e del client del worker che T14 non deve cambiare è fissato dai test congelati di T1 (`catalogue.test.ts`, `pipeline.test.ts`); nessun test in più.
  - test congelati: 5cef26f — web/src/core/relateClient.test.ts, labels.test.ts, web/src/lib/debounce.test.ts (interfacce: `createRelateClient(worker)`, `setRelateClient(client)`, `debounce(fn, ms)`)
  - T14-A4 è testato sulla funzione `debounce` estratta (in `web/` non c'è un DOM per vitest); il cablaggio in `onboarding.ts` lo verifica il master leggendo il codice.
  - agy: tentativo 1 avviato
  - agy: conversation 52875e65-6293-41f8-a0c3-3a45c0d81b9c, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo file di produzione, test congelati invariati, nessun commento, suite verde (vitest 71, build web ok). `onboarding.ts` usa `debounce(..., 200)`; `relateClient()` passa per la coda; con un errore del worker le richieste in coda falliscono con lo stesso errore.
  - esecutore: agy (tentativi 1)
  - `labels.ts` non è cambiato: implementava già D34 (una query per le chiavi mancanti, chiave al posto del titolo); i test nuovi lo verificano.
  - sha finale: 934c082
  - review: OK da entrambi i revisori, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: il client manda al worker una richiesta alla volta, quindi una richiesta lunga già partita (un `import`) blocca anche le ricerche, senza timeout (oggi l'import avviene prima dell'onboarding); il gestore `error` del worker non chiama `pump()` (le richieste nuove ripartono comunque); nessun test per l'errore del worker né per il cablaggio del debounce in `onboarding.ts`; non c'è un linter.

## T15 · Pixie fedele al paper [fatto]

Tipo: fetta verticale
Fonte: Pixie › Budget per seed, Walk di un seed q, Multi-hit booster; Fondamenta comuni › Ingresso (pesi dei seed); Riproducibilità; D28; casi di Test "`session`", "Pixie" (booster, budget, early stopping, determinismo, trace)
Dipende da: T1
Codice esistente toccato: `web/src/algo/pixie.ts`, `web/src/core/session.ts`, `web/src/core/rng.ts`, `web/src/core/pipeline.ts`
Esecutore: agy
Obiettivo: Pixie distribuisce i passi tra i seed, premia i libri raggiunti da più seed, si ferma presto quando ha visto abbastanza e dà sempre lo stesso risultato a parità di ingresso.
Accettazione:

- T15-A1 — Dati tre seed, quando si costruisce la sessione, allora i loro pesi sono 0,50, 0,33 e 0,17; dati due seed con 2 e 8 archi e pesi uguali, i passi assegnati seguono la formula del paper e sommano al totale.
- T15-A2 — Dato un libro raggiunto da due seed con 4 visite ciascuno e un altro con 8 visite da un solo seed, quando Pixie combina i risultati, allora il primo vale 16 e il secondo 8; i libri sotto la soglia minima di visite non arrivano ai risultati.
- T15-A3 — Dati early stopping con soglie basse sulla fixture, quando Pixie gira, allora si ferma prima del budget, lo segnala nel risultato e il riepilogo riporta i passi di ogni seed, che sommano al totale.
- T15-A4 — Dato lo stesso ingresso con lo stesso seme due volte, quando Pixie gira, allora i due risultati sono identici, salvo id, ora di inizio e durata.
  Fuori scope: pesi di lingua e genere (T16).
  Registro:
  - base: fceeaee
  - caratterizzazione: il comportamento di Pixie, della sessione e della pipeline che T15 non deve cambiare (forma del run, post-filtro, generatore pseudocasuale) è fissato dai test congelati di T1 (`pixie.test.ts`, `session.test.ts`, `rng.test.ts`, `pipeline.test.ts`, `postfilter.test.ts`); nessun test in più.
  - test congelati: 50fcbe1 — web/src/algo/pixiePaper.test.ts (interfaccia nuova: `multiHitBooster(visits, minVisits)` in `pixie.ts`; `seedBudgets` con somma esatta N)
  - agy: tentativo 1 avviato
  - agy: conversation d14faf9e-e990-4102-9707-317c3839e590, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo `web/src/algo/pixie.ts`, test congelati invariati, nessun commento, suite verde (vitest 81, build web ok, Python 132).
  - esecutore: agy (tentativi 1)
  - review: correttezza con 1 IMPORTANTE (la walk di un seed senza vicini non termina); conformità OK. Giro di fix affidato ad Antigravity.
  - agy: tentativo 2 avviato (rilievi della review)
  - agy: conversation d14faf9e-e990-4102-9707-317c3839e590, status SUCCESS, esito FATTO; verificato da me: una walk senza passi ferma il seed; test congelati invariati, suite verde.
  - verifica del fix: OK da entrambi i revisori.
  - sha finale: 66ba80c
  - MINORE: il default `n_p: 500` in `pixie.ts` non è `max(50, 2% dei work)` dei Parametri (D9): ora l'early stopping conta davvero, da sistemare dove si costruiscono i parametri del run (T28 sul catalogo reale); un seed con chiave sconosciuta non è gestito a parte (budget 0, nessun passo).

## T16 · Preferenze di lingua e genere [fatto]

Tipo: fetta verticale
Fonte: Decisioni fissate (Lingue e generi); Pixie › Peso degli archi; Post-filtro comune (punto 2); Fondamenta › Ingresso (`languages`, `genres`); D30 (Lingue, Impostazioni); casi di Test "Pixie" (arco fuori lingua), "`postfilter`" (modalità hard), "`genres`"
Dipende da: T15, T17
Codice esistente toccato: `web/src/algo/pixie.ts`, `web/src/core/postfilter.ts`, `web/src/data/genres.ts`, `web/src/app/state.ts`, `web/src/screens/onboarding.ts`, `web/src/screens/profile.ts`, `web/src/screens/settings.ts`, `web/src/screens/run.ts`
Esecutore: agy
Obiettivo: L'utente sceglie lingue, generi e se la lingua è un vincolo o solo una preferenza; Pixie preferisce quei libri e, in modalità vincolante, non ne mostra altri.
Accettazione:

- T16-A1 — Dato un gruppo con un libro nella lingua scelta e uno fuori, quando Pixie fa 10.000 passi da quel gruppo, allora il libro fuori lingua esce circa nel 20% dei casi (scarto relativo sotto il 5%).
- T16-A2 — Dato un libro senza lingua nota, quando la lingua è vincolante, allora non compare tra i risultati; quando è solo una preferenza, può comparire.
- T16-A3 — Dato l'onboarding, quando l'utente sceglie le lingue, allora vede le cinque lingue previste con il loro nome; una lingua fuori elenco si mostra con il codice in maiuscolo (es. "LAT").
- T16-A4 — Dato un utente nuovo, quando apre le Impostazioni, allora il numero di seed per sessione vale 3 ed è modificabile da 3 a 10.
  Fuori scope: uso di lingue e generi in ToG (T35).
  Registro:
  - base: 5df8ae0
  - caratterizzazione: pesi di Pixie, post-filtro e generi sono fissati dai test congelati di T1, T15 e T18 (`web/src/algo/pixie.test.ts`, `web/src/core/postfilter.test.ts`, `postfilterRange.test.ts`, `pipeline.test.ts`); nessun test in più.
  - Nota del master: oggi `counter.ts` passa `languages: []` e `genres: []` alla sessione, quindi le preferenze non arrivano a Pixie; T16 le collega (file non elencato in "Codice esistente toccato", ma necessario all'obiettivo).
  - test congelati: 090837a — web/src/algo/pixieWeights.test.ts, web/src/core/postfilterHard.test.ts, web/src/data/genres.test.ts, web/src/app/stateDefaults.test.ts (interfacce: `bookWeight`, `chooseBook`, `PixieContext.attributes`; `language_mode`/`languages`/`languagesOf` del post-filtro; `LANGS`, `langName`, `langLabel`, `languageOptions`; `seedsPerSession` 3)
  - Non coperti dai test automatici: i chip di onboarding e Profilo e la UI delle Impostazioni (DOM).
  - agy: tentativo 1 avviato
  - agy: conversation c5fed6c8-0555-4d0c-a3f2-c71399545e3c, status SUCCESS, esito DEVIAZIONE (fondata: il test hard leggeva anche i cammini, D7 accettata); dopo D7 verificato da me: HEAD invariato, solo file di produzione in `web/src/`, test congelati invariati salvo D7, nessun commento, suite verde (vitest 210, build web ok, Python 146).
  - esecutore: agy (tentativi 1)
  - review: OK da entrambi i revisori, nessun BLOCCANTE o IMPORTANTE.
  - sha finale: e3e48bc
  - MINORE: un profilo salvato prima di T16 ha nomi di lingua ("English") e non codici: chip in più e, in modalità hard, nessun risultato (solo store di sviluppo; basta cancellare i dati del sito); `attributes` in `pipeline.ts` carica i libri uno alla volta (oggi è una lettura da Map); `weightOfWork` ha un ramo di ripiego mai usato.

## T17 · Libreria e profilo salvati in Relate [fatto]

Tipo: fetta verticale
Fonte: Memoria delle sessioni (schema, Ciclo dei seed punto 1); Fondamenta › Ingresso (`exclude`); D13 (Schema, Valori, Esclusioni); caso di Test "`userStore`" (onboarding e mi piace, parte onboarding)
Dipende da: T1, T2
Codice esistente toccato: `web/src/core/userStore.ts`, `web/src/app/state.ts`, `web/src/screens/onboarding.ts`, `web/src/screens/library.ts`, `web/src/screens/counter.ts`
Esecutore: claude
Obiettivo: La libreria e le preferenze dell'utente restano salvate nello store tra un avvio e l'altro, e i libri della libreria non vengono mai raccomandati.
Accettazione:

- T17-A1 — Dati libri aggiunti alla libreria dall'onboarding o dalla ricerca, quando si ricarica la pagina, allora la libreria li mostra ancora, con la loro origine.
- T17-A2 — Date lingue, modalità della lingua e generi scelti, quando si ricarica la pagina, allora sono ancora quelli scelti.
- T17-A3 — Dato un libro della libreria non scelto come seed, quando si lancia una sessione, allora quel libro non compare tra le raccomandazioni.
  Fuori scope: "mi piace" e "non mi piace" (T42); sessioni e run (T40).
  Registro:
  - base: c5d0519
  - caratterizzazione: l'esclusione della libreria in memoria (`exclude: state.library` in `counter.ts`) e `buildSessionInput` sono fissati dai test congelati di T1 (`web/src/core/session.test.ts`, `pipeline.test.ts`); le schermate sono DOM senza test in Node, e T17 cambia proprio quello che mostrano (libreria reale con origine). Nessun test in più.
  - test congelati: 7402a65 — web/src/core/userStore.test.ts, web/src/app/userState.test.ts (interfacce: `createUserStore(relate, now)` con `load`, `saveProfile`, `addToLibrary`, `removeFromLibrary`, `exclusions`; `hydrateState(data)` e `state.librarySource`)
  - esecutore: claude
  - Scelte: `app/userState.ts` tiene il `userStore` del main thread (via il worker Relate) e copia i dati nello `state`; all'avvio, a catalogo pronto, `main.ts` carica l'utente e manda a `#/new` chi ha già finito l'onboarding: c'è il nodo `User` e la libreria non è vuota (dopo il fix, chi svuota la libreria ripassa dall'onboarding). L'onboarding salva profilo e libreria (`onboarding`); il campo "Search your library or the catalogue" di "From my books" ora cerca anche nel catalogo e aggiunge con origine `search`; Profilo salva lingue, modalità e generi a ogni modifica; la sezione "In your pool" della Libreria mostra la libreria vera con l'origine (le sezioni "Liked" ed "Excluded" restano sui dati finti fino a T42/T48). `exclude` della sessione viene da `userStore().exclusions()`. Le lingue restano i nomi mostrati dall'onboarding: i codici ISO di D13 arrivano con T16.
  - Prova in Chromium headless (Playwright, dev server, snapshot di prova): onboarding con 3 libri, lingua, modalità e un genere; un libro aggiunto dalla ricerca del catalogo; dopo il ricaricamento la libreria mostra i 4 libri con l'origine, Profilo le stesse scelte, e l'avvio va a `#/new`; nessun errore JS.
  - review: correttezza OK (solo MINORE); conformità con 2 IMPORTANTE (nodo `User` creato da Profilo prima dell'onboarding o da un `finish()` interrotto; errori di scrittura non gestiti in onboarding, bancone e Libreria), corretti in fix(T17) (b80c5de). Verifica: correttezza OK; conformità con 1 IMPORTANTE rimasto aperto (Profilo senza gestione degli errori di `saveProfile`).
  - Rilievo aperto chiuso con l'approvazione anticipata dell'autore (2026-11-28, decisioni consigliate non di design): Profilo mostra un avviso quando il salvataggio fallisce, come Libreria e bancone; verifica del solo punto con il revisore di conformità.
  - verifica del punto aperto: OK.
  - sha finale: 155e922
  - MINORE: `addToLibrary` aggiorna lo stato anche se il `Work` non c'è o manca il nodo `User` (lo store non scrive); `saveProfile` da Profilo parte a ogni clic senza serializzare; un `finishOnboarding` interrotto dopo 1–2 libri lascia una libreria parziale considerata finita; se `loadUser` fallisce per un errore temporaneo l'utente va all'onboarding; l'avviso d'errore in Profilo resta dopo un salvataggio riuscito dalla casella "Only show"; nessun test DOM per gli avvisi d'errore.

## T18 · Risultati vari: post-filtro completo e diversità [fatto]

Tipo: fetta verticale
Fonte: Fondamenta comuni › Post-filtro comune, `mmr`; Parametri (λ, Candidati per mmr); D28 (mmr con insieme vuoto); casi di Test "`postfilter`" (meno di k, normalizzazione), "`mmr`"
Dipende da: T15
Codice esistente toccato: `web/src/core/postfilter.ts`, `web/src/core/mmr.ts`, `web/src/core/pipeline.ts`
Esecutore: agy
Obiettivo: Gli score sono sempre tra 0 e 1 e la lista finale evita dieci libri quasi uguali, per esempio della stessa serie.
Accettazione:

- T18-A1 — Dati score grezzi 412, 300 e 100, quando il post-filtro li normalizza, allora diventano 1, 0,73 e 0,24.
- T18-A2 — Dati due libri con vettori identici e score alto e un terzo diverso con score poco più basso, quando si sceglie la lista, allora il terzo viene prima del secondo dei due gemelli.
- T18-A3 — Dato l'insieme scelto ancora vuoto, quando si sceglie il primo libro, allora è quello con lo score più alto.
- T18-A4 — Dati meno di 10 libri rimasti dopo i filtri, quando si chiude il run, allora si mostrano quelli che ci sono, senza errori.
  Fuori scope: uso di `mmr` per i seed (T22) e per il pool di ToG (T37).
  Registro:
  - base: 8f1346b
  - caratterizzazione: il comportamento del post-filtro e della pipeline che T18 non deve cambiare è fissato dai test congelati di T1 e T15 (`postfilter.test.ts`, `pipeline.test.ts`, `pixiePaper.test.ts`); nessun test in più.
  - test congelati: e1cf25b — web/src/core/mmr.test.ts, postfilterRange.test.ts (interfacce: `mmr(candidates, vectorOf, {k, lambda})`; `postfilter` con `lambda` e `vectors` opzionali)
  - Non coperto dai test automatici: i vettori che la pipeline passa al post-filtro (decodificati da `emb` dello snapshot nel worker); lo verifica il master leggendo il codice.
  - agy: tentativo 1 avviato
  - agy: conversation e0e20bf3-08a8-4aa5-9a86-4a3ff465dec2, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo file di produzione, test congelati invariati, nessun commento, suite verde (vitest 93, build web ok). La pipeline passa a `postfilter` i vettori decodificati da `emb` nel worker; un libro senza vettore ha somiglianza 0.
  - esecutore: agy (tentativi 1)
  - sha finale: b957593
  - review: OK da entrambi i revisori, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: i vettori stanno in una mappa del worker e non dentro `graphIndex` come dice Moduli condivisi (con la cache valida il primo run rilegge lo snapshot per libri e vettori; da spostare in `graphIndex` con T22 o T37); `DEFAULT_LAMBDA = 0.7` in `postfilter.ts` ripete il default di `pixie.ts`; il collegamento dei vettori nel worker non ha un test; non c'è un linter.

## T19 · Prove: cammini e affermazioni [fatto]

Tipo: fetta verticale
Fonte: Fondamenta comuni › Prove; Pixie › Cammini per le prove; Parametri (τ, Cammini); D21; casi di Test "`evidence`", "`pathText`"
Dipende da: T15
Codice esistente toccato: `web/src/core/evidence.ts`, `web/src/core/pathText.ts`, `web/src/core/edgeWords.ts`, `web/src/core/pipeline.ts`
Esecutore: agy
Obiettivo: Ogni raccomandazione di Pixie porta fino a due cammini reali nel grafo verso i seed, scelti tra quelli che la walk ha usato di più, e le affermazioni che ne derivano.
Accettazione:

- T19-A1 — Dati un seed e un libro con lo stesso autore, lo stesso subject, la stessa lista e un cammino indiretto, quando si cercano le prove, allora c'è un'affermazione per ciascun tipo, con cammini di 2 e 4 archi, e al massimo i 2 cammini più pesanti per libro.
- T19-A2 — Dati un seed e un libro senza cammini entro 4 archi, quando si cercano le prove, allora il seed resta tra quelli che contribuiscono, senza affermazioni.
- T19-A3 — Dati due subject da 300 libri sul cammino, quando si cercano le prove, allora si esaminano al massimo 200 nodi intermedi.
- T19-A4 — Dato un cammino libro–autore–libro, quando lo si scrive in parole, allora diventa "Book A —written by→ Author X ←written by— Book B".
  Fuori scope: cammini di ToG (T35).
  Registro:
  - base: 7696d4b
  - caratterizzazione: il comportamento della pipeline e di Pixie che T19 non deve cambiare è fissato dai test congelati di T1, T15 e T18; nessun test in più.
  - test congelati: b2890a9 — web/src/core/evidence.test.ts, pathText.test.ts, web/src/test/evidenceFixture.ts (interfacce: `findEvidence(graph, {book, seeds, usage}, opts)`, `pathText(path, graph)`)
  - Lettura del design: Pixie › Cammini per le prove parla di "cammini minimi", la tabella dei test chiede cammini di 2 e 4 archi per la stessa coppia: si generano i cammini fino a 4 archi e si tengono i 2 più pesanti (con un limite più alto escono tutti e quattro i tipi).
  - `fixtureGraph.ts` non ha le proprietà di D33 per le prove (seed e libro con autore, subject, lista e cammino indiretto in comune, `bigFixture`): il test writer ha aggiunto `web/src/test/evidenceFixture.ts`.
  - agy: tentativo 1 avviato
  - agy: conversation 7efe0aab-7b49-46f3-bcc4-d3800a63a878, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo file di produzione, test congelati invariati, nessun commento, suite verde (vitest 98, build web ok). `runPixie` restituisce anche `usage` (U_q[b]); la pipeline chiama `findEvidence` per ogni raccomandazione con i seed che contribuiscono e mette `paths` e `claims` nel risultato.
  - esecutore: agy (tentativi 1)
  - sha finale: ee6cfdb
  - review: OK da entrambi i revisori, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: nessun test di pipeline controlla che le raccomandazioni abbiano `paths` e `claims` non vuoti con pesi maggiori di 0; `lib/explain.ts` ha ancora una sua copia di `EDGE_WORDS` (da togliere in T20, che tocca `explain.ts`); lettura di D21: i 200 nodi intermedi si prendono dai B della frontiera ordinati per U_q, poi grado e chiave, e contano anche quelli raggiunti dai B del libro; `examined` è il totale su tutti i seed (il limite vale per coppia seed–libro).

## T20 · Spiegazione a template e cammini nella UI [fatto]

Tipo: fetta verticale
Fonte: Fondamenta comuni › Spiegazione (Template); D20, D30 (`explain.ts`); casi di Test "`explainer`" (due seed, tre seed, senza affermazioni), "`explain`"
Dipende da: T19
Codice esistente toccato: `web/src/core/explainer.ts`, `web/src/lib/explain.ts`, `web/src/screens/run.ts`
Esecutore: agy
Obiettivo: Ogni raccomandazione ha una frase in inglese che nomina i seed che contribuiscono e la prova più forte, e nella schermata del run si vede il cammino che la sostiene.
Accettazione:

- T20-A1 — Dati due o tre seed che contribuiscono, quando si scrive la spiegazione, allora inizia con "Because you chose A and B: …" o "Because you chose A, B and C: …" seguita dalla prova del cammino più pesante.
- T20-A2 — Dato un libro senza affermazioni, quando si scrive la spiegazione, allora è "Close to the books you chose, through X", con X il gruppo più attraversato.
- T20-A3 — Dato nessun seed sopra la quota minima, quando si scrive la spiegazione, allora il template usa il seed con la quota più alta.
- T20-A4 — Dato un cammino libro–subject–libro–lista–libro, quando la schermata lo mostra, allora vede i cinque nodi in ordine con le parole "has subject" e "in list".
  Fuori scope: spiegazione LLM (T33).
  Registro:
  - base: 3079c38
  - caratterizzazione: il comportamento della pipeline e della spiegazione attuale che T20 non deve cambiare è fissato dai test congelati di T1, T15, T18 e T19; nessun test in più.
  - test congelati: d3e8b4c — web/src/core/explainer.test.ts, web/src/lib/explain.test.ts (interfacce: `templateExplanation(input, titleOf)`; `claimPathHTML(claim, path)` con etichette da `labels.ts`, compresa `bridgeLabel`)
  - Non coperto dai test automatici: `bridgeLabel` riempita dai `via` del run, `templateExplanation` nella pipeline, cammini nella schermata del run; li verifica il master leggendo il codice.
  - agy: tentativo 1 avviato (con `oom_score_adj=1000`, per proteggere lo spike di T5 che gira in parallelo)
  - agy: conversation 6237a6ea-8d80-472a-8d94-4565e6d3f680, status SUCCESS, esito DEVIAZIONE (fondata: vedi D4); lavoro salvato in `.egm/relate-hackaton/agy/T20-r1.patch`.
  - D4 accettata: test di T1 aggiornato in 5e14e36; ripristinato il lavoro di Antigravity, verificato da me: suite verde (vitest 104, build web ok, Python 132), test congelati invariati, nessun commento. `bridgeLabel` legge una cache riempita con `cacheBridgeLabels` dai `via` del run; la pipeline usa `templateExplanation`; `run.ts` mostra i cammini delle affermazioni con `claimHTML`. Le schermate ancora sui dati finti del prototipo passano da un piccolo adattatore (`mockClaimToPath` in `run.ts`, copia di `bridgeLabel` in `lib/graph-svg.ts`), che sparisce con T23 e T48.
  - esecutore: agy (tentativi 1)
  - review: conformità con 1 IMPORTANTE (sulla schermata del prototipo con i dati finti i cammini mostrano le chiavi invece dei nomi); correttezza OK. Giro di fix affidato ad Antigravity.
  - agy: tentativo 2 avviato (rilievi della review)
  - agy: conversation 6237a6ea-8d80-472a-8d94-4565e6d3f680, status SUCCESS, esito FATTO; verificato da me: solo `labels.ts` (`cacheBooks`) e `run.ts` (`seedMockCaches` prima del ramo sui dati finti), test congelati invariati, suite verde.
  - verifica del fix: conformità OK (il rilievo dei nomi mancanti è chiuso); correttezza con 1 IMPORTANTE nuovo: `seedMockCaches` scrive i libri finti nella stessa cache dei libri veri, con chiavi della stessa forma (`OL1001W`…); se una coincide con un libro del catalogo, dopo aver aperto la schermata del prototipo un run vero mostrerebbe titolo e trama del libro finto. Per la conformità è MINORE (i libri finti hanno id bassi, il catalogo parte dal 2022). Niente secondo giro di fix.
  - In attesa dell'autore. Opzioni: accettare così fino a T23/T48, quando il ramo sui dati finti sparisce; dare istruzioni per la correzione (cache separata per i dati finti, poche righe); rimandare a un nuovo ticket.
  - MINORE: la prova citata è quella del cammino più pesante, il cui seed può non essere tra quelli nominati in "Because you chose …".
  - Decisione dell'autore (2026-11-27): correggere ora. Fatto da me: `claimPathHTML` e `claimHTML` accettano un risolutore dei nomi (`NodeNames`, di default `bookView` e `bridgeLabel`); la schermata del prototipo passa `MOCK_NAMES` dai dati finti; tolti `cacheBooks` e `seedMockCaches`, quindi la cache dei libri veri non contiene mai dati finti.
  - verifica della correzione: OK da entrambi i revisori.
  - sha finale: 3650e90

## T21 · Encoder delle query nel browser [fatto]

Tipo: fetta verticale (_manuale_ in parte)
Fonte: Architettura (Cosa esce dal dispositivo); Fondamenta › Moduli condivisi (`encoder`); Parametri (Embedding); Rischi (encoder pesante, query non inglesi); D5, D25; caso di Test "`encoder`"
Dipende da: T6, T1
Codice esistente toccato: `web/src/core/encoder.ts`, `web/src/workers/algo.worker.ts`, `web/scripts/copy-ort.mjs`, `web/package.json`, `web/vite.config.ts`
Esecutore: claude
Obiettivo: Il browser trasforma il testo dell'utente in un vettore con lo stesso modello della build, scaricandolo solo la prima volta e senza mandare il testo fuori dal dispositivo.
Accettazione:

- T21-A1 — Data una query dell'utente e il testo di un libro, quando l'encoder li prepara, allora usa i prefissi `query:` e `passage:`.
- T21-A2 — Dato il primo uso della ricerca per gusto, quando il modello si scarica, allora i file del runtime arrivano dall'app stessa e verso Hugging Face parte solo la richiesta del modello, mai il testo; dal secondo uso non si riscarica.
- T21-A3 — Dati 20 testi, quando si confrontano i vettori calcolati in Python e nel browser, allora il coseno differisce meno di 0,02. _manuale_
- T21-A4 — Date 10 query di prova (7 in inglese, 3 in italiano), quando l'autore guarda i primi 10 risultati, allora almeno 8 query hanno almeno 3 libri pertinenti; altrimenti si prova il modello di ripiego di D5. _manuale_
  Fuori scope: schermata per gusto (T22).
  Registro:
  - base: 89f0104
  - caratterizzazione: il worker degli algoritmi e la build di Vite che T21 non deve cambiare sono fissati dai test congelati esistenti (vitest) e da `npm run build`; nessun test in più.
  - test congelati: ad22dfd — web/src/core/encoder.test.ts (interfacce: `encodeQuery(text)`, `encodePassage(text)` in `encoder.ts`; `copyOrt(srcDir, destDir)` in `web/scripts/copy-ort.mjs`)
  - esecutore: claude
  - Dipendenza `@huggingface/transformers` 4.3 (D3) aggiunta in `web/package.json`, con lo script `postinstall` che lancia `copy-ort.mjs`. Senza `wasmPaths` la libreria scaricherebbe il runtime da `cdn.jsdelivr.net`: l'encoder lo punta a `BASE_URL + "ort/"` (variante `ort-wasm-simd-threaded.asyncify`, l'unica copiata in `public/ort/`, 27 MB). Il worker degli algoritmi risponde a `encode` (D11) e carica l'encoder con un import dinamico al primo uso.
  - Il runtime ONNX dichiara il suo `.wasm` con `new URL(...)`, quindi Vite lo emette anche in `dist/assets/` (altri 27 MB, non usati); `dist` in tutto 59 MB. Toglierlo richiederebbe un plugin di Vite che il design non prevede.
  - Prova in Chromium headless (Playwright, server di sviluppo, modello vero da Hugging Face): runtime servito da `/relate-hackaton/ort/`, verso l'esterno solo `huggingface.co` e `cdn.hf.co` per il modello, nessun testo delle query nelle URL, al secondo uso nessuna richiesta nuova; primo uso circa 6 s.
  - T21-A3 (manuale, misurato da me su 20 testi, 10 query e 10 passage, in inglese e italiano): coseno tra vettore Python e vettore del browser per lo stesso testo minimo 0,9938, media 0,9962; differenza tra i coseni delle coppie di testi media 0,0059, massima 0,0204. Da giudicare dall'autore.
  - T21-A4 (manuale) resta all'autore: serve la schermata per gusto (T22) o una prova sul catalogo vero.
  - review: 1 IMPORTANTE da entrambi (una promise rifiutata del primo download restava in cache: dopo un errore di rete l'encoder non riprovava più) e 1 IMPORTANTE di conformità (T21-A3 ha due letture: per vettore dello stesso testo passa, per coppie di testi la differenza massima è 0,0204, appena sopra 0,02; decide l'autore e la decisione va in D5). Corretti in fix(T21): l'errore azzera la promise e il tentativo dopo riparte (test nuovo `web/src/core/encoderRetry.test.ts`); D25 aggiornato con la variante `asyncify` del runtime.
  - verifica del fix: OK da entrambi i revisori.
  - T21-A3 (decisione dell'autore, 2026-11-27): passa, il modello resta `multilingual-e5-small`; scritto in D5.
  - T21-A4 (manuale) spostato a T22: le 10 query di prova si controllano con la schermata per gusto, che dipende da questo ticket (lasciare T21 in attesa avrebbe bloccato T22).
  - sha finale: cb5a333
  - MINORE: se mancano i file del runtime attesi, `copy-ort.mjs` non copia nulla e non dà errore; il nome del runtime è scritto sia in `encoder.ts` sia in `copy-ort.mjs`; `encode` converte il vettore in `number[]` invece di trasferirlo; copia doppia del `.wasm` in `dist/assets/`.

## T22 · Modalità per gusto [fatto]

Tipo: fetta verticale
Fonte: Idea e confini › Problema; Fondamenta comuni › Due modalità di ingresso; Parametri (Candidati semantici); D10 (ripiego indice vettoriale), D30 (Modalità); Piano › Fase 2 (Uscita)
Dipende da: T21, T18, T17
Codice esistente toccato: `web/src/screens/counter.ts`, `web/src/app/state.ts`, `web/src/core/session.ts`, `web/src/workers/relate.worker.ts`
Esecutore: agy
Obiettivo: L'utente scrive come si sente o cosa vuole leggere, vede i seed che l'app propone, ne toglie se vuole e lancia Pixie; tutto funziona anche senza rete dopo il primo download del modello.
Accettazione:

- T22-A1 — Data una frase dell'utente, quando chiede i seed, allora l'app propone 3 libri diversi tra loro scelti tra i 50 più vicini alla frase, e la frase non lascia il dispositivo.
- T22-A2 — Dati i seed proposti, quando l'utente ne toglie uno e lancia Pixie, allora il run usa solo i seed rimasti.
- T22-A3 — Dato lo store senza indice vettoriale (ripiego dello spike), quando l'utente chiede i seed, allora ottiene gli stessi libri calcolati nel browser.
- T22-A4 — Dati il primo avvio e una ricerca per gusto fatta online, quando si stacca la rete senza ricaricare, allora un run Pixie in entrambe le modalità dà 10 raccomandazioni con spiegazione a template. _manuale_
  Fuori scope: ToG con intento per gusto (T35).
  Registro:
  - base: 5f77322
  - caratterizzazione: import dello snapshot, ricerca full-text, `buildSessionInput` in modalità `seeds` e `mmr` sono fissati dai test congelati di T1, T12, T18 (`web/src/core/relateImport.test.ts`, `relateService.test.ts`, `session.test.ts`, `mmr.test.ts`); nessun test in più.
  - Nota del master (da T2): l'import salva ancora `embedding` come lista semplice; T22 lo passa a `vector(r.embedding, 384, INT8)` con l'indice `work_emb` (D10, D27). Uno store importato prima resta senza indice vettoriale: è il caso del ripiego di A3.
  - test congelati: bd28586 — web/src/core/taste.test.ts, web/src/app/taste.test.ts, web/src/core/sessionTaste.test.ts, web/src/core/relateVector.test.ts (interfacce: `searchVector` in `relateImport`/`relateService`, `nearestWorks`, `pickTasteSeeds`, `TASTE_CANDIDATES`, `findTasteSeeds`, `buildSessionInput` in modalità `taste`, `state.counter.mode` `taste`/`seeds`)
  - Non coperti dai test automatici: la richiesta `tasteSeeds` del worker degli algoritmi e la schermata "By mood" (DOM).
  - agy: tentativo 1 avviato
  - agy: conversation 0c4b6524-11b6-4ac8-98c9-1c25e8f32736, status SUCCESS, esito DEVIAZIONE (fondata: test del quasi-duplicato impossibile con la formula di `mmr`, D8 accettata); dopo D8 verificato da me: HEAD invariato, solo file di produzione in `web/src/`, test congelati invariati salvo D8, suite verde (vitest 230, build web ok, Python 146). Ho rimesso i commenti esistenti che Antigravity aveva tolto da `state.ts` e `counter.ts` (righe che non cambiava).
  - esecutore: agy (tentativi 1)
  - Prova in Chromium headless sul dev server: con lo snapshot pubblicato oggi nel repo (quello di prova di T1, 4 libri con embedding tutti a zero) la ricerca per gusto non trova seed e la schermata non dice niente; il modello si scarica da Hugging Face e la frase non compare in nessuna URL. Da rifare sullo snapshot reale (build di T11) insieme a T21-A4.
  - review: correttezza con 1 IMPORTANTE (frase cambiata dopo la ricerca: `query` nuova con vettore e seed vecchi); conformità con 3 IMPORTANTE (lo stesso; nessun messaggio quando i seed trovati sono meno di 3; D11 descriveva `pickSeeds`, vedi D9, corretto da me nel design doc).
  - agy: tentativo 2 avviato (giro di fix, `AGY_CONV`)
  - agy: conversation 0c4b6524-11b6-4ac8-98c9-1c25e8f32736, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo `counter.ts` e `state.ts`, nessun commento, test congelati invariati, suite verde (vitest 230, build web ok).
  - verifica del fix: OK da entrambi i revisori.
  - sha finale (parte automatica): 178a6a8
  - MINORE: `findTasteSeeds` passa al ripiego per qualsiasi errore di `searchVector`, non solo per l'indice mancante; con "ToG" o "Both" in modalità per gusto parte solo Pixie (ToG è T35); il ripiego usa i vettori dello snapshot nel worker, non `graphIndex`; un errore di ricerca arrivato dopo un cambio di frase si mostra lo stesso; nessun test DOM per "meno di 3 seed" e per l'azzeramento dei seed.
  - In attesa (manuale): T22-A4 (rete staccata dopo il primo avvio, run Pixie in entrambe le modalità) e T21-A4 (10 query di prova, 7 in inglese e 3 in italiano: almeno 8 con almeno 3 libri pertinenti tra i primi 10). Servono lo snapshot reale (build di T11 in corso) e, per T21-A4, il giudizio dell'autore.
  - T22-A4 (prova del master, 2026-11-28, Chromium headless con `vite preview` della build e snapshot reale di T11): primo avvio con import in 12,7 s; onboarding con 3 libri; per gusto ("I feel lonely today, I want a warm story about friendship") seed proposti "If only I had told her", "You're Ours Now", "Lonely Crowds" e 10 raccomandazioni con spiegazione a template; dai miei libri 10 raccomandazioni; poi rete staccata senza ricaricare (`setOffline`): stessi risultati in entrambe le modalità, nessun errore JS. Da confermare nel Chrome dell'autore.
  - T21-A4 (materiale per l'autore, 2026-11-28): 10 query (7 inglesi, 3 italiane) con i 10 libri più vicini del catalogo reale (stesso modello e prefisso `query: ` del browser, coseno sugli embedding int8 dello snapshot) in `.egm/relate-hackaton/T21-A4-queries.txt`. Lettura preliminare del master: 7 su 10 con almeno 3 libri pertinenti; deboli "un giallo con un commissario in Sicilia" (quasi nessun giallo), "space opera with political intrigue" (saggi e titoli generici) e "I feel down today…" (diari e testi senza autore). Sotto la soglia di 8: se l'autore conferma, D5 prevede il ripiego.
  - Confronto con il ripiego di D5 (approvato dall'autore, 2026-11-28): le stesse 10 query con `paraphrase-multilingual-MiniLM-L12-v2` su titolo + blurb dei 10.452 libri, senza rifare la build, in `.egm/relate-hackaton/T21-A4-minilm.txt`. Lettura del master: MiniLM non fa meglio di e5 (peggio su thriller, commedia romantica e memoir di immigrazione, simile su space opera e query storiche italiane, un po' meglio sulle poesie); "un giallo con un commissario in Sicilia" non trova gialli con nessuno dei due, segno che nel catalogo non ci sono. Limite: MiniLM ha visto solo titolo e blurb, e5 la descrizione intera. Proposta: tenere `multilingual-e5-small`; le query deboli dipendono dal catalogo, non dal modello. Decisione dell'autore da scrivere in D5.
  - Da T21: qui si controlla anche T21-A4 (10 query di prova, 7 in inglese e 3 in italiano: almeno 8 con almeno 3 libri pertinenti tra i primi 10; altrimenti il ripiego di D5).
  - Confermato dall'autore (2026-12-03): T22-A4 funziona nel suo Chrome (rete staccata, run Pixie in entrambe le modalità).
  - T21-A4 / D5 (2026-12-03): l'autore lascia la scelta al master; resta `multilingual-e5-small` (MiniLM non fa meglio; le query deboli dipendono dal catalogo). Annotato in D5.

## T23 · Grafo sigma.js nella schermata del run [fatto]

Tipo: fetta verticale
Fonte: Fondamenta comuni › Visualizzazione; D22 (Contenuto, Prima del run, Layout, Stile), D31, D36
Dipende da: T19
Codice esistente toccato: `web/src/lib/graph-sigma.ts`, `web/src/lib/graph-style.ts` (solo uso), `web/src/screens/run.ts`, `web/src/workers/algo.worker.ts`, `web/package.json`
Esecutore: claude
Obiettivo: Il grafo vero, disegnato con sigma.js, mostra seed e gruppi prima del run e accende i cammini della raccomandazione selezionata.
Accettazione:

- T23-A1 — Dati tre seed, quando si apre la schermata del run, allora il grafo mostra i seed e i loro gruppi con le posizioni calcolate, prima che il run finisca.
- T23-A2 — Dato un run finito, quando l'utente seleziona una raccomandazione, allora si accendono gli archi dei suoi cammini e il gruppo di un'affermazione citata si evidenzia insieme alla frase che la cita.
- T23-A3 — Dato qualsiasi run, quando il grafo si aggiorna, allora non mostra mai più di 300 libri, e i tre pulsanti di zoom ingrandiscono, rimpiccioliscono e riportano la vista.
- T23-A4 — Data un'interazione che ridisegna la schermata, quando il grafo si rimonta, allora resta nello stesso stato senza ricalcolare il layout.
  Fuori scope: animazione delle visite (T24); vista di confronto (T43).
  Registro:
  - base: 0e851f2
  - caratterizzazione: la schermata del run e il worker degli algoritmi che T23 non deve cambiare oltre al grafo sono fissati dai test congelati esistenti e da `npm run build`; nessun test in più.
  - test congelati: c1725b3 — web/src/core/neighborhood.test.ts, web/src/lib/graph-state.test.ts, web/src/lib/graph-sigma.test.ts (interfacce: `neighborhood(graphIndex, {seeds, extra, limit}, previous?)`, `buildGraphState(nb, {seeds, rec, claim})`, `mountGraph(el, {mode})` con `update`, `destroy`, `zoomIn`, `zoomOut`, `reset`)
  - esecutore: claude
  - Dipendenze (D3): `sigma` 3.0.3, `graphology`, `graphology-layout-forceatlas2`, `@sigma/node-border` 3, `graphology-types`. Avevo installato sigma 4 (l'ultima), ma D31 e D36 sono scritti sull'interfaccia di sigma 3 (`nodeReducer`/`edgeReducer`, `createNodeBorderProgram`, `animatedZoom`), che in sigma 4 non esiste più (`styles`/`primitives`, `zoomIn`); anche i test congelati la usano. Fissato sigma 3.
  - Layout: ForceAtlas2 (200 iterazioni) nel worker degli algoritmi dentro `neighborhood`; il worker ricorda le posizioni per insieme di seed, quindi la seconda chiamata (dopo il run, con i libri) tiene fermi i nodi già posizionati e parte dalla media dei vicini per i nuovi. `mountGraph` non calcola mai il layout.
  - Flusso: `runController.startPixie` restituisce subito l'id del run; `counter.ts` apre la schermata del run senza aspettare; `run.ts` mostra seed e gruppi mentre il run gira (T23-A1) e poi la lista. Dopo ogni `render()` la schermata fa `destroy()` e `mountGraph` sul nuovo `.sb-graph__canvas` con lo stesso stato (T23-A4). Le etichette dei gruppi del grafo riempiono anche la cache di `bridgeLabel` (D34). Accanto a ogni affermazione c'è un pulsante che la seleziona: il suo gruppo si evidenzia nel grafo e il riferimento nella frase si accende.
  - `lib/graph-svg.ts` non è ancora eliminato: lo usano la schermata del prototipo sui dati finti e `compare.ts`, che passano a sigma con T43 e T48.
  - Prova in Chromium headless (Playwright, catalogo della fixture): onboarding, run "from my books", grafo sigma con seed, gruppi e cammini accesi, zoom; nessun errore in pagina.
  - review: conformità con 1 BLOCCANTE (il gruppo B' dei cammini indiretti non entrava nel grafo, quindi quei cammini non si accendevano) e 4 IMPORTANTI; correttezza con 2 IMPORTANTI, gli stessi due. Corretti in fix(T23): `neighborhood` accetta `bridges` (i gruppi dei cammini; test nuovo `web/src/core/neighborhoodBridges.test.ts`); `startPixie` chiede `neighborhood` prima di `run` (il worker serve un messaggio alla volta e il run è sincrono, quindi dal secondo run il grafo arrivava dopo il risultato); `run.ts` ridisegna solo se la schermata è ancora quella (rotta uguale e, per l'attesa, finché il risultato non la sostituisce); la vista della camera si salva prima di `destroy()` e si ripristina dopo il nuovo montaggio (`view`/`restore` su `GraphHandle`).
  - D22 dice che dopo il run si aggiungono i libri più visitati da Pixie: le visite arrivano con T24, quindi per ora si aggiungono le raccomandazioni e i libri e i gruppi dei loro cammini.
  - D36 vuole il grafo graphology nella chiusura della schermata: qui la schermata tiene i dati di `neighborhood` e `mountGraph` ricrea il grafo a ogni montaggio dagli stessi dati, senza ricalcolare il layout (effetto equivalente).
  - verifica del fix: OK da entrambi i revisori.
  - sha finale: dba4dd7
  - MINORE: il renderer sigma della schermata d'attesa non si distrugge quando arriva il risultato, e il router non distrugge il montaggio quando si cambia schermata (contesti WebGL che restano); la vista della camera si azzera nel passaggio dall'attesa al risultato; `graph.load(graphNeighborhood(...))` nella schermata del risultato non gestisce il rifiuto; `placedBySeeds` nel worker cresce senza limite; `MAX_GRAPH_BOOKS` importato da `core/neighborhood.ts` porta graphology e ForceAtlas2 anche nel bundle del main thread; un riferimento `[data-claim]` di una raccomandazione non selezionata cambia `claim` senza effetto visibile.

## T24 · Animazione delle visite di Pixie [fatto]

Tipo: fetta verticale
Fonte: Problema (UI mostra archi e nodi); Visualizzazione; D11 (Eventi `viz`), D22 (Dopo il run, Visite di Pixie)
Dipende da: T23
Codice esistente toccato: `web/src/core/vizEvents.ts`, `web/src/algo/pixie.ts`, `web/src/app/runController.ts`, `web/src/lib/graph-sigma.ts`, `web/src/screens/run.ts`
Esecutore: agy
Obiettivo: Dopo un run di Pixie il grafo riproduce in pochi secondi le visite della walk e aggiunge i libri più visitati.
Accettazione:

- T24-A1 — Dato un run di Pixie da 100.000 passi, quando finisce, allora ha emesso al massimo 2.000 visite, a lotti di al massimo 200.
- T24-A2 — Dato il run finito, quando parte il replay, allora dura tra 3 e 5 secondi e al termine il grafo mostra anche i libri più visitati.
- T24-A3 — Dato Chrome con la riduzione del movimento attiva, quando finisce il run, allora il grafo mostra subito lo stato finale.
  Fuori scope: eventi di ToG (T38).
  Registro:
  - base: 47458c3
  - caratterizzazione: Pixie, la pipeline e il grafo della schermata del run che T24 non deve cambiare sono fissati dai test congelati di T1, T15, T18, T19, T23; nessun test in più.
  - test congelati: 66d39a9 — web/src/core/vizEvents.test.ts (interfacce: `runPixie` con `emit` nel contesto; `replayDuration(reducedMotion)`, `edgeKey`, `replayFrame`, `finalReplayState` in `vizEvents.ts`)
  - Non coperti dai test automatici: eventi `visit`/`done` dal worker, lotti tenuti in `runController`, replay in `run.ts` con la seconda chiamata a `neighborhood`; li verifica il master leggendo il codice e in Chromium.
  - agy: tentativo 1 avviato
  - agy: conversation f6b8782c-9b89-4efb-8d57-25cd3bd347ff, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo file di produzione in `web/src/`, test congelato invariato, nessun commento, suite verde (vitest 149, build web ok, Python 137).
  - esecutore: agy (tentativi 1)
  - review: correttezza OK; conformità con 1 IMPORTANTE (se la seconda chiamata a `neighborhood` fallisce il replay resta bloccato al 100% e i rifiuti non sono gestiti). Giro di fix affidato ad Antigravity.
  - agy: tentativo 2 avviato (rilievi della review)
  - agy: conversation f6b8782c-9b89-4efb-8d57-25cd3bd347ff, status SUCCESS, esito FATTO; verificato da me: solo `run.ts`, `loadExpanded` non rifiuta più (registra con `console.warn`, azzera la promise per riprovare), il replay arriva comunque allo stato finale; suite verde.
  - verifica del fix: OK da entrambi i revisori.
  - sha finale: c3f7b76
  - MINORE: con la riduzione del movimento la schermata resta nella fase finale del replay e non torna alla vista dei cammini senza un clic; l'evento `done` del worker non lo legge nessuno; `visitsByRun` in `runController` non si svuota mai; `FINAL_HOLD_MS = 800` (lo stato finale resta 0,8 s prima di tornare ai cammini) non è nel design.
  - Prova in Chromium headless (catalogo della fixture): il replay parte a fine run e la barra va da 0 a 100 in circa 4 s; con `prefers-reduced-motion: reduce` è subito a 100 (stato finale); nessun errore in pagina. La schermata ha anche "Skip" e "Replay"; i libri più visitati sono quelli contati nei lotti di visite (più le raccomandazioni) e arrivano con la seconda chiamata a `neighborhood`.

## T25 · Testi reali del catalogo e font locali [fatto]

Tipo: fetta verticale
Fonte: Idea e confini (pitch); Vincoli (Lingua); Struttura del repo (`base.css`, `shell.ts`, `welcome.ts`, font); D30 (Testi del catalogo)
Dipende da: T12
Codice esistente toccato: `web/src/styles/base.css`, `web/src/app/shell.ts`, `web/src/screens/welcome.ts`, `web/src/screens/settings.ts`, `web/index.html`, `web/public/fonts/`
Esecutore: agy
Obiettivo: L'app non mostra più numeri o versioni inventati, presenta il pitch del progetto e non scarica nulla da Google Fonts.
Accettazione:

- T25-A1 — Dato il catalogo caricato, quando si guardano barra laterale, benvenuto e impostazioni, allora versione e numeri sono quelli del catalogo reale e nessun testo del prototipo ("ol-2025-2026-v1", "41,206", "last two years"…) resta fuori da galleria e stati.
- T25-A2 — Dato il primo avvio, quando appare il benvenuto, allora il testo di presentazione è il pitch in inglese di Idea e confini.
- T25-A3 — Data l'app aperta, quando si guardano le richieste di rete, allora nessuna va a Google Fonts e i font hanno lo stesso aspetto di prima.
  Fuori scope: nome "Custom endpoint" (T29).
  Registro:
  - base: d0f2035
  - caratterizzazione: le schermate toccate sono DOM senza test in Node e T25 ne cambia proprio i testi; la logica del catalogo (`syncCatalogue`, `startCatalogue`) è fissata dai test di T1 e T12. Nessun test in più.
  - test congelati: 7d9f2d2 — web/src/app/catalogueFacts.test.ts, web/src/screens/welcomePitch.test.ts, web/src/prototypeTexts.test.ts, web/src/styles/fonts.test.ts (interfacce: `catalogueFacts`, `PITCH`, `@font-face` verso `web/public/fonts/`)
  - Font preparati dal master (prima del lancio di Antigravity): Newsreader roman e italic variabili (opsz, wght) e IBM Plex Mono 400/500 dal repository google/fonts; IBM Plex Sans è ora solo variabile, quindi 400/500/600 sono istanze statiche (wdth 100) fatte con fonttools; tutti convertiti in woff2; `OFL.txt` con le due licenze.
  - agy: tentativo 1 avviato
  - agy: conversation c74831e5-f1a2-49e9-a45a-be0fcd3a6a84, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo file di produzione in `web/src/` (più i font preparati da me), test congelati invariati, nessun commento aggiunto (tolto solo quello sul link di Google, che descriveva la riga sostituita), suite verde (vitest 249, build web ok, Python 146).
  - esecutore: agy (tentativi 1)
  - Prova in Chromium headless, in dev e con `vite preview` della build: i font si servono da `/relate-hackaton/fonts/` (Vite aggiunge il base anche nel CSS della build), tutte le famiglie e i pesi usati risultano caricati, nessuna richiesta verso host esterni; il benvenuto mostra il pitch.
  - review: correttezza OK (1 MINORE); conformità con 1 IMPORTANTE (aggiunto un flusso di aggiornamento del catalogo da Impostazioni, che è T44 e senza il backup di D24 cancellerebbe la libreria).
  - agy: tentativo 2 avviato (giro di fix, `AGY_CONV`)
  - agy: conversation c74831e5-f1a2-49e9-a45a-be0fcd3a6a84, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo `catalogue.ts` e `settings.ts`, nessun commento, nessun `import` dalla UI fuori dall'avvio, suite verde (vitest 249, build web ok).
  - verifica del fix: OK (revisore di conformità).
  - sha finale: 5e4f562
  - MINORE: se `checkCatalogueUpdate()` rifiutasse invece di restituire `null`, il pulsante resterebbe su "Checking…" (oggi `fetchCurrent` non rifiuta); la nota "Updating arrives in a later version." è provvisoria e va sostituita in T44.

## T26 · Split delle liste e metriche di valutazione [fatto]

Tipo: fetta verticale
Fonte: Valutazione (punti 2, 4); D19 (split, Intervallo di confidenza); casi di Test "`eval/split`", "`eval/metrics`"
Dipende da: T1
Codice esistente toccato: `web/src/eval/split.ts`, `web/src/eval/metrics.ts`
Esecutore: agy
Obiettivo: Esiste il calcolo, uguale per tutti i metodi, che divide ogni lista in seed e bersagli e misura quanti bersagli si ritrovano, con il loro margine di incertezza.
Accettazione:

- T26-A1 — Data una lista di 7 libri e 3 seed per sessione, quando la si divide, allora ci sono 3 seed e 4 bersagli; con 5 libri, 2 seed e 3 bersagli.
- T26-A2 — Dati 2 bersagli su 4 tra i primi 10, quando si misura, allora Recall@10 vale 0,5; su 3 liste con colpi in 2, hit rate vale 0,67.
- T26-A3 — Dati recall per lista tutti 0,5, quando si calcola l'intervallo di confidenza, allora è [0,5, 0,5]; con metà 0 e metà 1 contiene 0,5 con estremi diversi, e con lo stesso seme dà lo stesso risultato.
- T26-A4 — Date 4 frasi di cui 3 con un id valido, quando si misura la fedeltà, allora le citazioni valide valgono 0,75.
  Fuori scope: pagina di valutazione (T27).
  Registro:
  - base: 9e32cf1
  - caratterizzazione: `web/src/eval/` non esiste ancora; nessun codice esistente toccato da caratterizzare.
  - test congelati: 69b00df — web/src/eval/split.test.ts, metrics.test.ts (interfacce: `splitList(books, q)` senza rimescolamento, come D19; `recallAtK`, `hitRate`, `bootstrapCI(values, seed, resamples)`, `citationValidity`)
  - agy: tentativo 1 avviato
  - agy: conversation 2c814cca-2ae2-42f6-9930-1c7e8140d499, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo `web/src/eval/split.ts` e `metrics.ts`, test congelati invariati, nessun commento, suite verde (vitest 157, build web ok).
  - esecutore: agy (tentativi 1)
  - sha finale: aea7cef
  - review: OK da entrambi i revisori, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: non c'è una funzione per le medie per lista (servirà in T27); il punto 2 di Valutazione nel design doc diceva di rimescolare prima dello split, in contrasto con D19: allineato a D19 da me.

## T27 · Pagina di valutazione: Pixie e baseline [fatto]

Tipo: fetta verticale
Fonte: Obiettivi (grafo vs testi); Il grafo › Pruning (effetto misurato); Valutazione (punti 3, 5, 6, Baseline); D19 (Grafi, Liste, Baseline, Uscita); casi di Test "`eval/baseline`", "`eval/runEval`"; Piano › Fase 2 (Valutazione)
Dipende da: T26, T18, T8, T13
Codice esistente toccato: `web/eval.html`, `web/src/eval/baseline.ts`, `web/src/eval/runEval.ts`, `web/vite.config.ts`
Esecutore: agy
Obiettivo: Una pagina di sviluppo misura Pixie (con e senza taglio degli hub) e la baseline senza grafo sulle liste di test, e produce la tabella per il README.
Accettazione:

- T27-A1 — Dati tre seed sulla fixture, quando gira la baseline, allora restituisce i 10 libri più vicini alla media dei seed, senza i seed, dopo il post-filtro completo.
- T27-A2 — Data una lista di test con un libro che è anche nella libreria dell'app, quando gira la valutazione, allora quel libro può essere un bersaglio colpito: si escludono solo i seed.
- T27-A3 — Dati i file di valutazione, quando si apre la pagina e si lancia la valutazione, allora mostra Recall@10 e hit rate@10 con intervallo per Pixie, Pixie senza taglio degli hub e baseline, scarica `eval-results.json` e mostra la tabella markdown.
- T27-A4 — Date statistiche che segnano la valutazione come solo qualitativa, quando si apre la pagina, allora lo dice sopra la tabella.
  Fuori scope: ToG in valutazione (T50).
  Registro:
  - base: 3ab17d9
  - caratterizzazione: `baseline.ts`, `runEval.ts` ed `eval.html` non esistono; split e metriche sono fissati dai test congelati di T26, post-filtro e Pixie da quelli di T1, T15, T16, T18. Nessun test in più.
  - Scelta del master: `eval_quantitative` oggi è solo in `build/out/stats.json`, che non si pubblica; la pagina legge `data/<version>/stats.json` se esiste e, se manca, non mostra l'avviso. Per il catalogo reale copio lì le statistiche della build di T11.
  - test congelati: 3f6ddb6 — web/src/eval/baseline.test.ts, web/src/eval/runEval.test.ts (interfacce: `runBaseline`, `evalCase`, `evaluate`, `markdownTable`, `qualitativeNote`)
  - `web/public/data/ol-2022-2026-v1/stats.json` copiato da `build/out/stats.json` (build di T11, `eval_quantitative: true`).
  - Non coperti dai test automatici: la pagina `web/eval.html` e il suo worker (DOM, download).
  - agy: tentativo 1 avviato
  - agy: conversation 68d12758-f398-4b56-a21f-ef966de88c6d, status SUCCESS, esito DEVIAZIONE (fondata: due test della baseline si contraddicevano su due libri con embedding uguali, D10 accettata); dopo D10 verificato da me: HEAD invariato, solo file di produzione (`web/eval.html`, `web/src/evalPage.ts`, `web/src/eval/*.ts`, `web/src/workers/eval.worker.ts`, `web/vite.config.ts`), test congelati invariati salvo D10, nessun commento, suite verde (vitest 263, build web ok).
  - esecutore: agy (tentativi 1)
  - Prova in Chromium headless (`vite preview`, catalogo reale di T11): 34 liste, |Q| = 3, k = 10, valutazione in 3,3 s, `eval-results.json` scaricato (copia in `.egm/relate-hackaton/eval-results.json`). Con `stats.json` che dice `eval_quantitative: false` (risposta simulata) l'avviso compare sopra la tabella. Risultati:
    | Method | Lists | Recall@10 | Hit rate@10 |
    | --- | ---: | --- | --- |
    | Pixie | 34 | 0.406 [0.273, 0.549] | 0.706 [0.529, 0.853] |
    | Pixie (no hub cut) | 34 | 0.415 [0.284, 0.554] | 0.735 [0.588, 0.882] |
    | Baseline | 34 | 0.175 [0.103, 0.257] | 0.500 [0.353, 0.647] |
  - review: correttezza OK (solo MINORE); conformità con 1 IMPORTANTE (worker dedicato non dichiarato rispetto a D19): registrato come D11 e D19 aggiornato da me; nessun cambio di codice.
  - verifica: OK (revisore di conformità).
  - sha finale: d95d96d (codice), cec23cb (documenti)
  - MINORE: la decodifica degli embedding è copiata in `algo.worker.ts` ed `eval.worker.ts`; `evalPage.ts` prende |Q| da `state.seedsPerSession` e così porta nel bundle della pagina i dati finti di `data/mock` (oggi vale 3); pagina e worker senza test automatici (provati in Chromium).

## T28 · Misure sul catalogo reale [fatto]

Tipo: fetta verticale (_manuale_)
Fonte: Il grafo › Build e consegna (dimensione misurata); D9 (Budget del primo avvio, Pixie); Piano › Fase 2 (misure di `graphIndex`, taratura di N e α)
Dipende da: T9, T13, T15, T27
Codice esistente toccato: nessuno (misure; eventuale rilancio della build con parametri diversi)
Esecutore: claude
Obiettivo: Con il catalogo vero si verifica che primo avvio, indice del grafo e Pixie stanno nei limiti, e si tarano i parametri prima di andare avanti.
Accettazione:

- T28-A1 — Dato lo snapshot reale, quando l'autore lo apre sul suo portatile, allora import e indici finiscono entro 90 secondi; tempo, modello, CPU e RAM sono annotati per il README.
- T28-A2 — Dato lo stesso snapshot, quando si costruisce l'indice del grafo, allora resta sotto 100 MB e 10 secondi; altrimenti si rilancia la build con una finestra più stretta.
- T28-A3 — Dati i risultati della pagina di valutazione, quando l'autore li guarda, allora N e α scelti e il tempo di un run Pixie (sotto 2 secondi) sono annotati nel registro e nei Parametri del design doc.
  Fuori scope: —
  Registro:
  - base: 0c00b1a
  - esecutore: claude (solo misure, nessun codice)
  - Misure del master (2026-11-28, LXC con Intel i7-8665U, 2 core, 6 GB; snapshot reale `ol-2022-2026-v1`, 10.452 libri, 20.048 nodi, 55.176 archi, 6,0 MB):
    - A1 (parziale, non sul portatile dell'autore): primo avvio in Chromium headless con `vite preview`, import e indici in 12,7 s.
    - A2: `buildGraphIndex` in 56 ms, circa 9 MB di heap in più; file di cache 1,4 MB, scritto in 40 ms e riletto in 16 ms (limite 100 MB e 10 s): nessun rilancio della build.
    - A3 (dati per la decisione): con i parametri di oggi (`N` 100.000, `α` 0,5, `n_p` 500, `n_v` 4) un run Pixie in Node dura in mediana 49 ms, al massimo 84 ms su 10 run (limite 2 s); pagina di valutazione (T27) su 34 liste: Recall@10 0,406 [0,273, 0,549], hit rate@10 0,706 [0,529, 0,853], contro la baseline 0,175 [0,103, 0,257] e 0,500 [0,353, 0,647]; senza taglio degli hub 0,415 e 0,735.
  - Proposta del master per A3: tenere `N` = 100.000 e `α` = 0,5 (stanno larghi nel budget di tempo e Pixie supera già la baseline fuori dagli intervalli); se l'autore vuole, si prova `N` 200.000 o `α` 0,3 dalla pagina di valutazione.
  - A3 (decisione dell'autore, 2026-11-28): approvati `N` = 100.000 e `α` = 0,5; annotati nei Parametri del design doc con il tempo di un run.
  - In attesa dell'autore: solo A1 sul suo portatile (tempo di import e indici, modello, CPU e RAM per il README).
  - A1 (autore, 2026-12-03): import e indici in circa 7 s su MacBook Pro con M1 Pro e 16 GB di memoria unificata, Chrome (limite 90 s). Da riportare nel README (T52).

## T29 · Client LLM e impostazioni dei provider [fatto]

Tipo: fetta verticale
Fonte: Decisioni fissate (LLM sopra Pixie); Architettura › Sicurezza; Fondamenta › Moduli (`llm`); D14, D35 (Nomi); Piano › Fase 3 (Client `llm`)
Dipende da: T17
Codice esistente toccato: `web/src/core/llm.ts`, `web/src/screens/settings.ts`, `web/src/app/shell.ts`, `web/src/app/state.ts`, `web/src/styles/app.css`
Esecutore: claude
Obiettivo: L'utente configura il servizio LLM (OpenRouter, Ollama, endpoint compatibile o nessuno) con la sua chiave, che resta solo nel browser, e può provare la connessione.
Accettazione:

- T29-A1 — Data la schermata Impostazioni, quando l'utente la apre, allora vede quattro scelte di provider, compresa "Custom endpoint" con URL, modello e chiave, e su schermo stretto le scelte vanno in una colonna.
- T29-A2 — Dati provider, URL, modello e chiave inseriti, quando si ricarica la pagina, allora sono ancora lì, e la chiave non compare mai nello store Relate né in un'esportazione.
- T29-A3 — Dato Ollama senza URL, quando si prova la connessione, allora la richiesta va a `http://localhost:11434/v1` in formato JSON e la UI dice se ha funzionato.
- T29-A4 — Data una risposta che contiene id non presenti tra i candidati inviati, quando il client la restituisce, allora quegli id sono scartati.
  Fuori scope: tentativi ed errori (T30); WebLLM (T31); consenso (T32).
  Registro:
  - base: 221dca1
  - caratterizzazione: `llm.ts` non esiste; Impostazioni e barra laterale sono DOM senza test in Node e T29 ne cambia proprio provider e campi; `persistenceText` e lo stato del catalogo restano fissati dai test di T12 e T25. Nessun test in più.
  - test congelati: f3a6d93 — web/src/core/llm.test.ts, web/src/app/privacyState.test.ts, web/src/screens/settingsProviders.test.ts (interfacce: `loadLlmSettings`, `saveLlmSettings`, `endpointOf`, `createLlmClient().chatJson`, `testConnection`; `privacyState({provider, baseUrl})`; `PROVIDERS` esportato con 4 voci; `.sb-choice--4`)
  - D12 (accettata): il test della media query ora riconosce la media query dalla regola a una colonna di `.sb-choice--3`.
  - esecutore: claude
  - Scelte: `state.llm` tiene le impostazioni lette da `localStorage` (`sottobanco.llm`) e `state.provider` è un getter/setter su di esse; `setLlmSettings` salva. Un utente nuovo parte da `none` (il prototipo partiva da OpenRouter con una chiave finta). Cambiare provider azzera URL e chiave e propone il modello di default del provider; i campi si salvano a ogni battuta. L'onboarding non precompila più la chiave finta e salva quella inserita. Il test di connessione è vero (`testConnection`). Il dialog del consenso resta com'era (T32).
  - Prova in Chromium headless (`vite preview`): 4 provider con "Custom endpoint", 4 colonne a 1400 px e 1 a 600 px; URL, modello e chiave del Custom endpoint dopo il ricaricamento ancora lì, in `localStorage` solo `sottobanco.llm`; barra laterale "LLM on · Custom endpoint"; "Test connection" con Ollama senza URL manda `POST http://localhost:11434/v1/chat/completions` in JSON mode senza `Authorization` e, senza Ollama in ascolto, mostra "Nothing is answering on http://localhost:11434/v1."; nessun errore JS.
  - review: correttezza con 1 BLOCCANTE ("Forget everything" lasciava la chiave in `localStorage`) e 4 IMPORTANTE (endpoint vuoto: POST all'origine dell'app con la chiave; controllo degli id legato ai nomi dei campi; il cambio di provider cancellava la chiave; test della chiave deboli); conformità con 1 IMPORTANTE (lo stesso dell'endpoint vuoto).
  - fix(T29): "Forget everything" chiama `forgetLlmSettings` (toglie `sottobanco.llm`); `chatJson` non chiama `fetch` se l'endpoint non è un URL http(s) assoluto e `testConnection` dice "Set the endpoint URL first"; per WebLLM niente test di connessione fino a T31; lo scarto degli id riconosce le chiavi del catalogo dalla forma (`OL…W/A/M`, `author:`, `subject:`, `list:`) in qualsiasi campo, toglie gli oggetti con `id` sconosciuto e lascia stare gli altri id (cammini) e i testi; cambiare provider ricorda i valori di ciascuno per la sessione e "Turn the model off" non cancella la chiave; un risultato del test arrivato dopo un cambio non si mostra; la sezione privacy si aggiorna al `change` dell'URL. Test nuovi: `web/src/core/llmSafety.test.ts`, `web/src/app/forgetLlm.test.ts`. Prova in Chromium: chiave conservata dopo spento/acceso e dopo il giro tra provider, Custom endpoint senza URL nessuna richiesta, WebLLM senza pulsante di test.
  - verifica del fix: endpoint vuoto e controllo degli id chiusi; aperti 1 BLOCCANTE (la memoria dei provider in `settings.ts` sopravviveva a "Forget everything" e poteva riportare la chiave) e 2 IMPORTANTE (ramo morto in `switchProvider`, chiave persa dopo un ricaricamento con il modello spento; nessun test su `switchProvider`).
  - Rilievi aperti chiusi con l'approvazione anticipata dell'autore (2026-11-28, decisioni consigliate non di design): `switchProvider` è una funzione pura in `state.ts` con la sua memoria, che `forgetLlmSettings` svuota; tolto il ramo morto; test nuovi in `web/src/app/switchProvider.test.ts` (spento e riacceso, giro tra provider, forget e riscelta). Limite accettato: la memoria dei provider vale per la sessione; dopo un ricaricamento con il modello spento, riaccendendolo i campi ripartono dai default, perché il record di D14 (`{provider, baseUrl, model, apiKey}`) non dice a quale provider appartenevano. Conservarli richiederebbe un campo in più in D14: decisione di design lasciata all'autore.
  - verifica dei punti aperti: OK (revisore di correttezza).
  - sha finale: dba771b
  - Decisione dell'autore (2026-11-28) sul limite accettato: risolverlo con campi appositi. `sottobanco.llm` ora ha `saved` con `{baseUrl, model, apiKey}` per ogni provider usato; `switchProvider` legge e scrive lì (la memoria di sessione non serve più), quindi spegnere e riaccendere il modello, anche dopo un ricaricamento, e il giro tra provider ritrovano i valori di ciascuno; "Forget everything" cancella tutto il record. D14 aggiornato. I test di `web/src/app/switchProvider.test.ts` (scritti nel fix di T29) adattati alla nuova firma, con due casi nuovi sul ricaricamento.
  - Verifica della decisione: OK (revisore di correttezza); corretto anche il suo MINORE: tornando a un provider i suoi campi escono da `saved`, così una chiave cancellata dal campo attivo non resta salvata (test aggiunto).
  - MINORE: nessun test verifica che il dialogo "Forget everything" di `profile.ts` chiami `forgetLlmSettings`; una stringa libera che inizia con `subject:` o `author:` e non è tra i candidati viene scartata come id; la sezione privacy si aggiorna al `change` dell'URL, non a ogni battuta.

## T30 · Errori e nuovi tentativi del client LLM [fatto]

Tipo: fetta verticale
Fonte: Rischi (endpoint che fallisce); D15; casi di Test "`llm`" (429, 503 o timeout)
Dipende da: T29
Codice esistente toccato: `web/src/core/llm.ts`
Esecutore: agy
Obiettivo: Un errore momentaneo del servizio LLM costa al massimo un nuovo tentativo, e un servizio che non risponde non blocca l'app più di 30 secondi.
Accettazione:

- T30-A1 — Data una risposta 429 con attesa di 1 secondo e poi una valida, quando il client chiama, allora riprova una volta dopo 1 secondo e restituisce il risultato normale.
- T30-A2 — Dati due 503 di fila, oppure nessuna risposta per 30 secondi, quando il client chiama, allora dopo un solo nuovo tentativo restituisce un errore, e la richiesta senza risposta viene annullata.
- T30-A3 — Dato un run con un tentativo ripetuto, quando si legge il risultato, allora il conteggio delle chiamate include anche il tentativo, e ogni richiesta chiede al massimo 1.500 token.
  Fuori scope: cosa fanno explainer e ToG dopo l'errore (T34, T37).
  Registro:
  - base: 2c3d46a
  - caratterizzazione: il comportamento del client senza errori (URL, header, JSON mode, scarto degli id, endpoint vuoto) è fissato dai test di T29 (`web/src/core/llm.test.ts`, `llmSafety.test.ts`); nessun test in più.
  - test congelati: 8fac2d3 — web/src/core/llmRetry.test.ts (interfacce: terzo argomento `{sleep, timeoutMs}` di `createLlmClient`, `client.calls`, `signal` e `max_tokens` nelle richieste)
  - agy: tentativo 1 avviato
  - agy: conversation a37760e2-80a4-4f4d-ab8c-7f44a08e32c6, status ERROR (quota individuale di Antigravity esaurita, `RESOURCE_EXHAUSTED` 429, si riattiva dopo circa un'ora), nessuna modifica; un nuovo tentativo subito sarebbe fallito allo stesso modo.
  - esecutore: claude (fallback: Antigravity senza quota)
  - Scelte: ogni richiesta ha il suo `AbortController` con timeout; si ritentano una volta rete/timeout, 429 (attesa `Retry-After` o 2 s, tramite `sleep`), 5xx e contenuto non JSON o assente; gli altri 4xx no; al secondo errore si rilancia l'errore originale (così `testConnection` dà gli stessi messaggi di T29). `calls` è un getter cumulato sul client.
  - review: correttezza con 1 IMPORTANTE (`Retry-After` senza limite: con 3600 l'app aspettava un'ora; vuoto → nessuna attesa), conformità OK con lo stesso punto come MINORE. Corretto in fix(T30): attesa limitata a 30 s (`LLM_TIMEOUT_MS`), 2 s per valori mancanti, vuoti o non validi; test nuovo `web/src/core/llmRetryAfter.test.ts`.
  - verifica del fix: OK (revisore di correttezza).
  - sha finale: e0e114b
  - MINORE: un corpo 200 che non è JSON (`response.json()`) o un timeout durante la lettura del corpo non si ritentano; i test di T30 controllano solo che arrivi un `Error`, non `LlmHttpError` con lo stato; con contenuto mancante `testConnection` dice "did not answer in JSON" invece di "Nothing is answering".

## T31 · WebLLM come provider locale [fatto]

Tipo: fetta verticale
Fonte: Decisioni fissate (LLM sopra Pixie); Architettura (Cosa esce dal dispositivo); D14 (WebLLM); caso di Test "`llm`" (provider webllm)
Dipende da: T29
Codice esistente toccato: `web/src/core/llm.ts`, `web/src/screens/settings.ts`, `web/package.json`
Esecutore: claude
Obiettivo: Si possono usare explainer e ToG con un modello che gira nel browser, senza mandare dati a nessun servizio.
Accettazione:

- T31-A1 — Dato il provider WebLLM con un motore finto, quando il client chiama, allora richiesta e risposta hanno la stessa forma degli altri provider.
- T31-A2 — Dato WebLLM scelto nelle Impostazioni, quando si lancia una funzione LLM, allora l'indicatore privacy dice che il modello è locale e nessuna richiesta parte verso un endpoint LLM remoto.
- T31-A3 — Dati i modelli della lista di WebLLM dal più piccolo, quando l'autore li prova con i prompt reali, allora vince il primo con JSON valido in almeno 19 risposte su 20, ed è annotato in D14. _manuale_
  Fuori scope: —
  Registro:
  - base: 795e691
  - caratterizzazione: il client HTTP (OpenRouter, Ollama, Custom endpoint), i nuovi tentativi e lo stato privacy sono fissati dai test di T29 e T30; nessun test in più.
  - test congelati: d87c102 — web/src/core/llmWebllm.test.ts (interfacce: `WebLlmEngine`, opzione `webllm` di `createLlmClient`, quarto argomento di `testConnection`)
  - esecutore: claude
  - Dipendenza `@mlc-ai/web-llm` ^0.2.89 (D14), caricata solo al primo uso con un import dinamico (chunk a parte nella build). Con WebLLM `chatJson` chiama `engine.chat.completions.create` con la stessa richiesta degli altri provider (messaggi, temperatura, `max_tokens`, JSON mode), mai `fetch`; stessi nuovi tentativi per contenuto non JSON, stesso scarto degli id, `calls` incluso; un motore per modello. In Impostazioni WebLLM ha solo il campo del modello (default provvisorio `Qwen2.5-1.5B-Instruct-q4f16_1-MLC`, da confermare con T31-A3) e "Test connection" carica il modello.
  - Prova in Chromium headless (`vite preview`): barra laterale "Local LLM · WebLLM"; senza WebGPU "Test connection" dice "WebLLM could not start in this browser: Unable to find a compatible GPU…"; le sole richieste esterne sono i file del modello (Hugging Face, GitHub di mlc-ai), nessuna verso un endpoint LLM; nessun errore JS.
  - review: correttezza con 2 IMPORTANTE (nessun timeout sulla generazione WebLLM; un motore per ogni modello provato senza `unload`, rischio di esaurire la memoria GPU); conformità con 1 IMPORTANTE (lo stesso timeout, deviazione da D15 non dichiarata).
  - fix(T31): timeout di 30 s sulla sola generazione (il caricamento dei pesi resta fuori), con `interruptGenerate` e un nuovo tentativo come per gli altri provider; un solo motore attivo per tutta la pagina: cambiando modello si fa `unload` del precedente. Test nuovo `web/src/core/llmWebllmLimits.test.ts`.
  - verifica del fix: OK da entrambi i revisori.
  - sha finale (parte automatica): af764a1
  - MINORE: con un solo motore per la pagina, chiedere un altro modello (es. "Test connection") mentre un run sta generando scarica il motore in uso e il run fallisce con un errore poco chiaro; dopo il timeout la `create` bloccata resta pendente e il nuovo tentativo conta su `interruptGenerate`; con WebLLM ogni errore che non è JSON diventa "WebLLM could not start in this browser"; nessun avanzamento del download del modello in UI; un vecchio id di modello WebLLM salvato non viene migrato.
  - In attesa (T31-A3, manuale): con un Chrome che ha WebGPU, provare i modelli della lista di WebLLM dal più piccolo (`SmolLM2-135M` in `q0f16`, poi `SmolLM2-360M`, `Qwen2.5-0.5B`, `Llama-3.2-1B`, `Qwen2.5-1.5B` in `q4f16_1-MLC`) con i prompt reali (arrivano con T33/T35) e annotare in D14 il primo con JSON valido in almeno 19 risposte su 20; poi aggiornare il default in `PROVIDERS` di `settings.ts`.
  - Decisione dell'autore (2026-11-28): per A3 si prepara una pagina di sviluppo `web/webllm-check.html` che prova i modelli dal più piccolo con il prompt vero dell'explainer (T33) su 20 casi del catalogo reale e si ferma al primo con almeno 19 risposte JSON valide; l'implementazione la fa Antigravity (`Esecutore: agy` per questa parte), il master controlla. La prova la lancia l'autore nel suo Chrome con WebGPU.
  - test congelati (pagina di prova): 5464325 — web/src/check/webllmCheck.test.ts (interfacce: `WEBLLM_CANDIDATES`, `CHECK_RUNS`, `CHECK_THRESHOLD`, `checkPrompts`, `isValidExplainerReply`, `checkModel`, `pickModel`)
  - agy: tentativo 1 avviato (pagina di prova)
  - agy: conversation efd19712-5836-48fc-a090-94d1592d0d15, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo `web/src/check/webllmCheck.ts`, `webllmCheckPage.ts`, `web/webllm-check.html`, `web/vite.config.ts` e l'estrazione di `buildExplainerView` in `explainer.ts` (stesso comportamento), test congelato invariato, nessun commento, suite verde (vitest 363, build web ok). In Chromium headless prepara 20 casi da 10 libri e la tabella dei 5 modelli; difetto: "WebGPU: Available" anche senza un adapter GPU, e il pulsante tenta tutti i download.
  - agy: tentativo 2 avviato (correzione: controllo dell'adapter)
  - agy: conversation efd19712-5836-48fc-a090-94d1592d0d15, status SUCCESS, esito FATTO; verificato da me: nessun commit di Antigravity, solo `webllmCheckPage.ts` e `webllm-check.html`, suite verde (vitest 363, build web ok); in Chromium headless ora "WebGPU: No adapter", pulsante disabilitato, nessuna richiesta esterna.
  - esecutore (pagina di prova): agy (tentativi 2)
  - review (pagina di prova): conformità OK (solo MINORE); correttezza con 1 IMPORTANTE (`checkModel` senza timeout per richiesta né `interruptGenerate`: una generazione che non finisce blocca la prova, e una risposta oltre 30 s conta come valida mentre nell'app scade).
  - agy: tentativo 3 avviato (giro di fix, `AGY_CONV`)
  - agy: status SUCCESS, esito FATTO; verificato da me: nessun commit di Antigravity, solo `webllmCheck.ts` e `webllmCheckPage.ts`, test congelato invariato, nessun commento, suite verde (vitest 363, build web ok). `checkModel` mette ogni richiesta in corsa con `LLM_TIMEOUT_MS` (parametro opzionale in fondo), alla scadenza chiama `interruptGenerate` e la conta non valida; con meno di 20 casi il pulsante resta disabilitato.
  - verifica del fix (pagina di prova): OK (revisore di correttezza); test congelato invariato.
  - sha finale (pagina di prova): 72a69e8
  - MINORE (pagina di prova): il timeout per richiesta di `checkModel` (`timeoutMs`, `interruptGenerate`) non ha un test dedicato.
  - In attesa dell'autore (T31-A3): lanciare `web/webllm-check.html` nel proprio Chrome con WebGPU, annotare in D14 il primo modello con almeno 19 risposte JSON valide su 20 e aggiornare il default in `PROVIDERS` di `settings.ts`.
  - Esito dell'autore (2026-12-03): con `webllm-check.html` nel suo Chrome (M1 Pro) nessuno dei 5 modelli della lista arriva a 19 risposte JSON valide su 20. Criterio di D14 non soddisfatto: decisione aperta su cosa fare di WebLLM.
  - Decisione dell'autore (2026-12-03): WebLLM si toglie dal progetto (T53). T31 si chiude senza A3.

## T32 · Avviso privacy prima delle chiamate LLM [fatto]

Tipo: fetta verticale
Fonte: Decisioni fissate (LLM sopra Pixie: avviso in UI); Architettura › Cosa esce dal dispositivo; Rischi (LLM in cloud); D35; casi di Test "`state`", "`counter`"; Piano › Fase 3 (Avviso privacy)
Dipende da: T29
Codice esistente toccato: `web/src/app/state.ts`, `web/src/screens/counter.ts`, `web/src/app/shell.ts`
Esecutore: claude
Obiettivo: Prima che un dato esca verso un servizio remoto l'utente lo sa e acconsente, e può sempre scegliere Pixie senza chiamate.
Accettazione:

- T32-A1 — Dato un endpoint compatibile con URL `https://api.example.com/v1`, poi `http://localhost:8080/v1`, quando si legge lo stato privacy, allora è prima "remoto" e poi "LLM locale"; Ollama e WebLLM sono locali, nessun provider vuol dire "sul dispositivo".
- T32-A2 — Dato OpenRouter senza consenso, quando l'utente lancia Pixie con explainer LLM o ToG, allora prima di ogni chiamata si apre il dialog, che dice che le richieste passano anche al fornitore del modello scelto; "Use Pixie only" lancia Pixie con il template e nessuna chiamata.
- T32-A3 — Dato il consenso dato per OpenRouter, quando l'utente passa a un endpoint compatibile remoto e lancia un run con LLM, allora il dialog si riapre.
  Fuori scope: —
  Registro:
  - base: b9f25fe
  - caratterizzazione: `privacyState` è fissato dai test di T29 (`web/src/app/privacyState.test.ts`); il dialog del bancone è DOM e T32 ne cambia proprio regola e testo. Nessun test in più.
  - test congelati: 12b86b4 — web/src/app/consent.test.ts, web/src/screens/consentNote.test.ts (interfacce: `CONSENT_KEY`, `loadConsent`, `saveConsent`, `runUsesLlm`, `needsConsent`; `CONSENT_NOTE`)
  - esecutore: claude
  - Scelte: `state.consent` (letto da `sottobanco.consent`) sostituisce `state.llmConsented`; il dialog vale in entrambe le modalità (prima "dai miei libri" lo saltava) e il titolo nomina la funzione (ToG o le note su Pixie) e il servizio; "Continue" salva il consenso per il provider attuale; "Use Pixie only" lancia Pixie con `explainer: "template"` (campo nuovo di `PendingRun`, che userà T33); "Forget everything" cancella anche il consenso (`forgetConsent`).
  - Prova in Chromium headless (`vite preview`, catalogo reale): OpenRouter senza consenso, Pixie "dai miei libri" → dialog "For the bookseller's notes on Pixie, a few things go to OpenRouter" con la nota sul fornitore; "Use Pixie only" → 10 raccomandazioni, nessuna richiesta LLM, nessun consenso salvato; "Continue" → consenso `{accepted_at, provider: "openrouter"}`; stesso provider, nessun dialog; Custom endpoint remoto → il dialog si riapre; nessun errore JS.
  - review: OK da entrambi i revisori, nessun BLOCCANTE o IMPORTANTE. Design doc allineato: `state.llmConsented` → `state.consent` (Piano › Fase 3 e D14).
  - sha finale: 82836b6
  - MINORE: la barra sotto gli algoritmi dice ancora "everything on this device" con Pixie e un provider remoto (da sistemare con T33, quando Pixie chiamerà l'LLM); la riga "Leaves" del dialog è quella di ToG anche per le note di Pixie; in Impostazioni non c'è un pulsante per ritirare il consenso, che il dialog promette; il consenso dipende dal provider e non dall'URL, quindi due endpoint remoti diversi non riaprono il dialog (conforme a D35: eventuale cambio di design lasciato all'autore); `CONSENT_NOTE` è verificato solo per la parola "provider" e il cablaggio del dialog non ha test DOM.

## T33 · Spiegazioni LLM per Pixie [fatto]

Tipo: fetta verticale
Fonte: Fondamenta comuni › Spiegazione (LLM); Architettura › Sicurezza; Cosa esce dal dispositivo (Explainer LLM); D16, D23 (Risposta, Id); caso di Test "`explainer`" (sessione per gusto)
Dipende da: T20, T30, T32
Codice esistente toccato: `web/src/core/explainer.ts`, `web/src/core/prompts.ts`, `web/src/core/pipeline.ts`, `web/src/screens/run.ts`
Esecutore: agy
Obiettivo: Con un servizio LLM configurato, le raccomandazioni di Pixie hanno una spiegazione più naturale, scritta con una sola chiamata e basata solo sulle prove del grafo.
Accettazione:

- T33-A1 — Dati 10 consigli di Pixie e un servizio LLM configurato, quando si chiude il run, allora parte una sola chiamata, che contiene solo titoli, autori, inizio della descrizione, seed e affermazioni di ogni libro, con i dati del catalogo in un blocco separato dalle istruzioni.
- T33-A2 — Data una sessione per gusto, quando parte la chiamata dell'explainer, allora il prompt non contiene il testo scritto dall'utente.
- T33-A3 — Data una risposta dell'LLM che contiene markup HTML, quando la UI la mostra, allora appare come testo semplice, con i richiami alle prove cliccabili.
  Fuori scope: controlli delle citazioni (T34).
  Registro:
  - base: 8733f63
  - caratterizzazione: la spiegazione a template, la pipeline di Pixie e `explanationHTML` sono fissati dai test di T1, T19, T20 (`web/src/core/explainer.test.ts`, `pipeline.test.ts`, `evidence.test.ts`); nessun test in più.
  - test congelati: cf85409 — web/src/core/prompts.test.ts, web/src/core/explainerLlm.test.ts, web/src/lib/explainHtml.test.ts (interfacce: `pixieExplainerMessages`, `ExplainerBook`, `explainWithLlm`, `ExplainerClient`; `explanationHTML` per A3, già verde: non regressione)
  - agy: tentativo 1 avviato
  - agy: conversation d0485f18-2b49-4ed3-a1bd-f860ed707725, status ERROR (quota individuale ancora esaurita, si riattiva dopo circa 49 minuti), nessuna modifica.
  - esecutore: claude (fallback: Antigravity senza quota)
  - Scelte: l'explainer gira nel worker degli algoritmi dopo `runPipeline` (D38): la richiesta `run` porta `llm` (le impostazioni) solo quando il bancone ha scelto `explainer: "llm"` (T32); `explainWithLlm` usa `createLlmClient` con i nuovi tentativi di T30. I titoli dei seed nel prompt vengono da `profile.seeds`. Nel run reale il badge della spiegazione segue `explanation.source` (prima diceva sempre "template") e c'è la nota quando l'LLM non ha risposto (`fallback`).
  - Prova in Chromium headless (`vite preview`, catalogo reale, finto endpoint OpenAI-compatibile su `http://localhost:8099/v1` che risponde con `<b>Bold</b> pick for you [r<rank>c1].`): endpoint locale, quindi nessun dialog; una richiesta con `max_tokens` 1.500, `system` + `user` e i libri nel blocco `<data>`; il consiglio selezionato ha il badge "the bookseller's note · LLM", l'HTML appare come testo e il richiamo è un pulsante; nessun errore JS.
  - review: correttezza con 2 IMPORTANTE (un richiamo con più id, `[c1, c2]`, non diventava cliccabile; la barra del bancone diceva "everything on this device" anche con Pixie e un provider remoto, rimandato da T32); conformità OK (solo MINORE).
  - fix(T33): ogni id del richiamo va nella sua parentesi (`[r2c1, r2c2]` → `[c1][c2]`) e il prompt lo chiede così; la barra del bancone e la riga "Leaves" del dialog seguono `runUsesLlm` e `privacyState` e dicono cosa esce per Pixie e per ToG; D11 (campo `llm` del messaggio `run`) e D38 (explainer LLM nel worker dopo `runPipeline`) aggiornati nel design doc. Test nuovo `web/src/core/explainerCitations.test.ts`.
  - verifica del fix: OK (revisore di correttezza).
  - sha finale: cc50257
  - MINORE: una parentesi qualsiasi nella prosa dell'LLM viene spezzata (`[a novel]` → `[a][novel]`); con "Both" la riga "Leaves" del dialog descrive solo ToG; con WebLLM il motore dell'explainer si carica nel worker degli algoritmi, separato da quello del test di connessione (memoria GPU doppia se restano entrambi); `via` non va nel prompt (la tabella "Cosa esce dal dispositivo" e il ticket non lo elencano, il punto 1 di Spiegazione sì); il cablaggio worker → `explainWithLlm` non ha test; il test congelato non verifica i titoli dei seed né il blurb nel prompt.

## T34 · Controllo delle citazioni [fatto]

Tipo: fetta verticale
Fonte: Fondamenta comuni › Spiegazione (Controlli); D15 (explainer), D23 (Controllo, Frasi); casi di Test "`explainer`" (frase senza id, prova di un altro libro, libro mancante), "`llm`" (due errori di rete)
Dipende da: T33
Codice esistente toccato: `web/src/core/explainer.ts`
Esecutore: agy
Obiettivo: Nessuna spiegazione LLM arriva all'utente se non cita prove vere del libro di cui parla; in quel caso si vede il template.
Accettazione:

- T34-A1 — Data una risposta con una frase senza id o con un id inesistente, quando si controlla, allora quel libro mostra il template, segnato come ripiego.
- T34-A2 — Data una frase sul libro P che cita una prova del libro Q nella stessa chiamata, quando si controlla, allora P mostra il template.
- T34-A3 — Data una risposta senza uno dei libri, quando si controlla, allora quel libro ha il template e gli altri la spiegazione LLM.
- T34-A4 — Dati due errori di rete di fila, quando si chiude il run, allora tutti i libri hanno il template, segnato come ripiego, e il run conta 2 chiamate.
  Fuori scope: —
  Registro:
  - base: 9bfbd20
  - caratterizzazione: la risposta a lotti, il rinomino degli id, il ripiego su errore e i richiami con più id sono fissati dai test di T33 (`web/src/core/explainerLlm.test.ts`, `explainerCitations.test.ts`); nessun test in più.
  - test congelati: c7636e3 — web/src/core/explainerChecks.test.ts (A3 e A4 già verdi: non regressione; il test di A4 usa `createLlmClient` con due errori di rete)
  - agy: tentativo 1 avviato
  - agy: conversation 1f2fc4b1-0e0d-4913-a625-77db496c00b1, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo `web/src/core/explainer.ts`, test congelato invariato, nessun commento, suite verde (vitest 372, build web ok, pytest 146).
  - esecutore: agy (tentativi 1)
  - Scelte: ogni id di `cited` e di ogni richiamo nel testo deve essere un'affermazione di quel libro; le frasi si separano con `(?<=[.!?])\s+` dopo aver spostato prima della punteggiatura i richiami che la seguono; un controllo fallito dà il template con `fallback: true`; un libro mancante resta template senza `fallback` (come in T33).
  - review: correttezza OK, conformità OK (solo MINORE).
  - sha finale: 9a50d3f
  - MINORE: il separatore di frase spezza anche abbreviazioni come "e.g. " e una prosa tra parentesi (`[a novel]`) non passa il controllo: in entrambi i casi il libro prende il template (prudente, coerente con D23); un libro assente dalla risposta prende il template senza `fallback: true`, mentre un controllo fallito lo segna: non si distinguono i due casi nelle misure di fedeltà. Il test congelato di T33 (`explainerLlm.test.ts`, libro mancante con explanation invariata) fissa questo comportamento.

## T35 · ToG: esplorazione del grafo a meta-hop [fatto]

Tipo: fetta verticale
Fonte: Agente ToG (intro, Da ToG originale, Algoritmo: Ingresso, Ogni meta-hop, Stop), Query Cypher, Chiamate LLM, Costi; Decisioni fissate (Passo di ToG); D11 (Query dal worker), D16, D18; casi di Test "ToG" (|Q| = 3, |Q| = 5, sufficient, id sconosciuto)
Dipende da: T30, T19
Codice esistente toccato: `web/src/algo/tog.ts`, `web/src/core/prompts.ts`, `web/src/workers/algo.worker.ts`, `web/src/app/runController.ts`
Esecutore: agy
Obiettivo: ToG parte dagli stessi seed di Pixie, esplora il grafo con l'LLM che sceglie ponti e libri a ogni passo, interrogando Relate, e raccoglie un pool di candidati con i loro cammini.
Accettazione:

- T35-A1 — Dati 3 seed e beam 3, quando ToG gira senza errori, allora non c'è la chiamata di scelta dei seed, parte dagli stessi seed di Pixie e fa al massimo 5 chiamate LLM.
- T35-A2 — Dati 5 seed e beam 3, quando ToG gira senza errori, allora fa una chiamata in più per scegliere i seed, al massimo 6 in tutto.
- T35-A3 — Data la potatura dei libri che risponde "sufficient" al primo passo, quando ToG prosegue, allora non fa il secondo passo.
- T35-A4 — Data una risposta di potatura con un id che non era tra i candidati, quando ToG la legge, allora lo scarta senza errori; le query a Relate passano dal main thread e i libri già valutati non tornano candidati.
  Fuori scope: punteggi dei cammini (T36); chiusura del run (T37); UI (T38).
  Registro:
  - base: 2cdbefb
  - caratterizzazione: worker degli algoritmi (messaggi `run`, `neighborhood`, `tasteSeeds`), `runController` e prompt dell'explainer sono fissati dai test esistenti (`pipeline.test.ts`, `prompts.test.ts`, `explainerLlm.test.ts`); il modulo `tog.ts` è nuovo; nessun test in più.
  - test congelati: d5f8a13 — web/src/algo/tog.test.ts, web/src/core/algoQuery.test.ts (interfacce: `runTog(input, ctx)` con `ToGContext {graphIndex, query, llm, vectors?, emit?}` che restituisce il pool di `Candidate` senza la chiamata finale di T37; `createWorkerQuery`, `forwardRelateQuery` per l'inoltro `relateQuery`/`relateResult` con priorità `algo`). Il cablaggio in `algo.worker.ts` e `runController.ts` non ha test (serve un Worker reale).
  - agy: tentativo 1 avviato
  - agy: conversation ebb329f9-4ce3-43cb-b043-260ef66c0179, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo file di produzione (`algo/tog.ts`, `core/algoQuery.ts` nuovi; `prompts.ts`, `protocol.ts`, `explainer.ts` per l'opzione `temperature` di `ExplainerClient`, `algo.worker.ts`, `runController.ts`), test congelati invariati, nessun commento, suite verde (vitest 393, build web ok, pytest 146).
  - esecutore: agy (tentativi 1)
  - Scelte: punteggio provvisorio del cammino = prodotto dei punteggi grezzi (T36 lo sostituisce); i prompt di ToG (`togSeedsMessages`, `togBridgesMessages`, `togBooksMessages`) hanno lo stesso schema di D16; eventi `frontier` e `prune` emessi con `ctx.emit` e tipi aggiunti in `AlgoEvent`, senza consumatore per ora (T38).
  - review: correttezza OK, conformità OK (solo MINORE).
  - sha finale: 5aced0c
  - MINORE: le query in attesa nel worker (`createWorkerQuery`) non hanno timeout e `forwardRelateQuery` non intercetta un'eccezione sincrona di `request`: se il main thread non risponde, `runTog` aspetta per sempre (da valutare con i ripieghi di T37); un errore di Relate o dell'LLM esce da `runTog` senza ripiego (T37); `togBridgesMessages` accetta `memory` ma `tog.ts` non lo passa (T47); i tre prompt di ToG non hanno un test sulla forma D16; gli eventi emessi hanno la forma `{kind, hop, …}`, da adattare agli eventi `viz` in T38.

## T36 · ToG: punteggi confrontabili tra cammini [fatto]

Tipo: fetta verticale
Fonte: Agente ToG › Algoritmo (Perché la media geometrica), Chiamate LLM (riscalatura); Interfaccia degli algoritmi (`Candidate` di ToG); D18; casi di Test "ToG" (media geometrica, riscalatura)
Dipende da: T35
Codice esistente toccato: `web/src/algo/tog.ts`
Esecutore: agy
Obiettivo: Un buon libro a due passi dal seed non è penalizzato rispetto a uno a un passo, e i punteggi di chiamate diverse si possono confrontare.
Accettazione:

- T36-A1 — Data una potatura con 4 candidati e punteggi 0,4, 0,3, 0,2, 0,1, quando ToG li riscala, allora diventano 1,6, 1,2, 0,8, 0,4; punteggi che non sommano a 1 vengono prima riportati a somma 1.
- T36-A2 — Dati un cammino di un passo con punteggi 0,5 e 0,5 e uno di due passi con 0,5 quattro volte, quando ToG calcola il punteggio, allora valgono entrambi 0,5.
- T36-A3 — Dato un cammino il cui id manca nella risposta, quando ToG calcola i punteggi, allora vale 0 e cade; un libro senza cammini sopra 0 esce dal pool.
  Fuori scope: —
  Registro:
  - base: 7aac3a9
  - caratterizzazione: esplorazione, chiamate, `seen`, stop e scarto degli id di `runTog` sono fissati dai test di T35 (`web/src/algo/tog.test.ts`); nessun test in più.
  - test congelati: 109a6b4 — web/src/algo/togScores.test.ts (interfacce: `rescaleScores(scores, sent)`, `pathScore(rescaled)`; i due test di A3 su `runTog` erano già verdi: non regressione)
  - agy: tentativo 1 avviato
  - agy: conversation 1dcaa4f4-abb5-4c27-9301-946ddd2263ba, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo `web/src/algo/tog.ts`, test congelato invariato, nessun commento, suite verde (vitest 405, build web ok, pytest 146).
  - esecutore: agy (tentativi 1)
  - Scelte: ogni cammino tiene la lista dei punteggi riscalati di ponti e libri; per i ponti la riscalatura usa il numero di ponti offerti e si fa prima di tenere i primi N; un punteggio non positivo o mancante dà 0 e il cammino cade.
  - review: correttezza OK, conformità OK.
  - sha finale: 381deea
  - MINORE: `BeamPath.score` del beam iniziale vale 1 ma non entra più nel calcolo (serve solo a ordinare).

## T37 · ToG: chiusura del run e ripieghi [fatto]

Tipo: fetta verticale
Fonte: Agente ToG › Algoritmo (Uscita); Post-filtro comune (punto 4 per ToG); Spiegazione (ToG nella chiamata finale); D15, D18 (meno di k id), D23, D26, D38 (ripiego); casi di Test "ToG" (modalità hard, pool vuoto, ranking fallito, errori con pool, pool vuoto senza Pixie)
Dipende da: T36, T34, T18
Codice esistente toccato: `web/src/algo/tog.ts`, `web/src/core/pipeline.ts`, `web/src/app/runController.ts`, `web/src/screens/run.ts`
Esecutore: agy
Obiettivo: ToG chiude ogni run con 10 raccomandazioni spiegate, o con un ripiego chiaro, anche quando l'LLM sbaglia o il grafo non offre nulla.
Accettazione:

- T37-A1 — Dato un pool per metà fuori dalle lingue scelte in modalità vincolante, quando parte la chiamata finale, allora riceve solo libri nelle lingue scelte, al massimo 20 e diversi tra loro.
- T37-A2 — Dato il ranking finale fallito due volte con il pool non vuoto, o con meno di 10 id validi, quando si chiude il run, allora la lista si completa con i libri del pool in ordine di punteggio, con il template segnato come ripiego, e non parte nessun run di Pixie in più.
- T37-A3 — Dato un pool vuoto, quando si chiude il run, allora ToG non ha raccomandazioni e la UI mostra quelle di Pixie con l'avviso "ToG found no books on this graph; showing Pixie instead."; se nella sessione Pixie non aveva girato, l'app lo lancia con lo stesso ingresso.
- T37-A4 — Data una risposta del ranking con citazioni non valide per un libro, quando si controlla, allora quel libro prende il template.
  Fuori scope: —
  Registro:
  - base: 4ab1a66
  - caratterizzazione: `runTog` (T35, T36), `runPipeline` di Pixie, explainer e controlli delle citazioni sono fissati dai test esistenti (`tog.test.ts`, `togScores.test.ts`, `pipeline.test.ts`, `explainer*.test.ts`); nessun test in più.
  - test congelati: a1b31fe — web/src/core/togClose.test.ts, web/src/app/togSession.test.ts, web/src/lib/togNotice.test.ts (interfacce: `closeTogRun(input, pool, params, runId, ctx)` in `pipeline.ts`, asincrona, fuori da `runTog`; `pixieForEmptyTog(tog, input, sessionRuns, launchPixie)`; `togFallbackNotice(tog, pixie)`). Il cablaggio nel worker, in `runController.startTog` e in `run.ts` non ha test (serve un Worker o un DOM); il lancio di ToG dal bancone resta a T38.
  - agy: tentativo 1 avviato
  - agy: conversation d8c2ea23-02f4-4322-a932-a2a05cd3a981, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo file di produzione (`pipeline.ts`, `tog.ts`, `explainer.ts` per esporre i controlli, `prompts.ts`, `protocol.ts`, `algo.worker.ts`, `runController.ts`, `run.ts`, nuovi `app/togSession.ts` e `lib/togNotice.ts`), test congelati invariati, nessun commento, suite verde (vitest 427, build web ok, pytest 146).
  - esecutore: agy (tentativi 1)
  - Scelte: `closeTogRun` in `pipeline.ts` riusa `checkAndRewrite` e `buildExplainerViewFor` di `explainer.ts`; `runTog` intercetta gli errori dell'LLM: con la scelta dei seed fallita restituisce un pool vuoto, con una potatura fallita si ferma e tiene il pool raccolto; `startTog` in `runController` tiene i run in memoria per ingresso e lancia Pixie con `pixieForEmptyTog`; `run.ts` mostra il run di Pixie con l'avviso quando ToG è vuoto.
  - review: correttezza con 1 IMPORTANTE (se il Pixie di ripiego fallisce, il run di ToG va perso e la UI mostra un errore); conformità con 2 IMPORTANTE (lo stesso; gli errori dell'LLM nell'esplorazione non hanno test e, contro D15, dopo un errore la chiusura fa comunque la chiamata finale invece di chiudere con il template).
  - test nuovo per il giro di fix: 780446e — web/src/algo/togErrors.test.ts (interfacce: `ToGContext.onLlmError`, `TogCloseContext.llmFailed`), rosso prima del fix.
  - agy: tentativo 2 avviato (giro di fix, `AGY_CONV`)
  - agy: status SUCCESS, esito FATTO; verificato da me: nessun commit di Antigravity, solo `tog.ts`, `pipeline.ts`, `runController.ts`, `run.ts`, `algo.worker.ts`, test congelati invariati, nessun commento, suite verde (vitest 433, build web ok, pytest 146).
  - fix(T37): il ripiego su Pixie è isolato (se fallisce, il run di ToG resta e la UI mostra lo stato vuoto); `runTog` segnala gli errori dell'LLM con `onLlmError` e il worker chiude con `llmFailed: true`: niente chiamata finale, pool in ordine di punteggio con il template e `fallback: true` (D15); la barra di replay compare solo per un run di Pixie.
  - verifica del fix: OK da entrambi i revisori.
  - sha finale: 05a4963
  - MINORE: `run.params` di ToG ha solo `k`, `lambda`, `tau`, mentre D19 elenca anche `N`, `D`, `M`, `temp_prune`, `temp_rank`; il Pixie di ripiego parte con l'explainer a template anche se c'è un endpoint LLM; la chiave dei run per ingresso in `runController` non include l'intento; con il ripiego su Pixie i chip dei seed e "Technical details" descrivono il run di ToG; il cablaggio worker (`onLlmError` → `llmFailed`), `startTog` e l'avviso in `run.ts` non hanno test (serve un Worker o un DOM).

## T38 · ToG passo per passo nella UI [fatto]

Tipo: fetta verticale
Fonte: Problema (rami potati in UI); Visualizzazione (frontiera e potature); Query Cypher (mostrate accanto al passo); D11 (eventi), D38 (Scelta "entrambi"); caso di Test "`runController`"; Piano › Fase 3 (UI)
Dipende da: T37, T23
Codice esistente toccato: `web/src/screens/run.ts`, `web/src/screens/counter.ts`, `web/src/app/runController.ts`, `web/src/lib/graph-sigma.ts`
Esecutore: agy
Obiettivo: Mentre ToG lavora, l'utente vede a ogni passo la frontiera, i rami potati e le query eseguite, e può lanciare Pixie e ToG insieme.
Accettazione:

- T38-A1 — Dato un run ToG in corso, quando finisce un passo, allora il pannello dei passi mostra frontiera, ponti e libri scelti, rami potati e le query Cypher eseguite.
- T38-A2 — Dato lo stesso run, quando finisce un passo, allora il grafo evidenzia la frontiera e sbiadisce i rami potati.
- T38-A3 — Data la scelta "entrambi", quando l'utente lancia la sessione, allora gira prima Pixie e poi ToG, sugli stessi seed, nella stessa sessione.
  Fuori scope: salvataggio della sessione (T40).
  Registro:
  - base: df32a32
  - caratterizzazione: schermata del run di Pixie, stato del grafo e bancone sono fissati dai test esistenti (`graph-state.test.ts`, `graph-sigma.test.ts`, `app/*.test.ts`); nessun test in più.
  - test congelati: 3383c03 — web/src/app/togSteps.test.ts, web/src/screens/togNotebook.test.ts, web/src/lib/graph-state-tog.test.ts, web/src/app/runBoth.test.ts (interfacce: `createTogSteps`, `togNotebookHTML`, `buildGraphState(..., {tog})`, `runBoth`; l'evento `prune` porta anche `pruned`). Il cablaggio in worker, `runController`, `run.ts`, `counter.ts` e sigma non ha test (serve un DOM o un Worker).
  - agy: tentativo 1 avviato
  - agy: conversation 655eb81d-bec2-4d2c-8602-0f8e66a82e34, status ERROR (quota individuale esaurita a metà lavoro, si riattiva dopo circa 3 ore), nessun esito. Il lavoro parziale (tracker dei passi in `core/togSteps.ts`, `togNotebookHTML`, `buildGraphState` con `tog`, `runBoth`, evento `prune` con `pruned`: i 21 test congelati passavano) più l'inizio del cablaggio fatto dal master (worker, `runController`, `run.ts`) è salvato in `.egm/relate-hackaton/agy/T38-parziale.patch`; working tree riportato a HEAD.
  - Fermato su richiesta dell'autore (2026-11-28): piano settimanale di Claude quasi esaurito; si riprende quando torna la quota di Antigravity. Alla ripresa: rilanciare il tentativo 1 di Antigravity sullo stesso task (può partire dalla patch con `git apply`); restano da fare il cablaggio in `run.ts` (pannello dei passi in corso e a fine run, grafo con frontiera e potati, schede per "entrambi") e in `counter.ts` (lancio di `startTog` e di "entrambi").
  - Ripresa (2026-11-28, 13:35 UTC): quota di Antigravity tornata; applicata la patch parziale (i 21 test congelati passano), aggiunta al task la sezione "Ripresa dopo l'interruzione".
  - agy: tentativo 1 avviato (ripresa, stessa conversation)
  - agy: conversation 655eb81d-bec2-4d2c-8602-0f8e66a82e34, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo file di produzione in `web/src/` (in più `run.ts` completato e `counter.ts`), test congelati invariati, nessun commento, suite verde (vitest 454, build web ok, pytest 146). Letto il cablaggio non coperto dai test: `counter.ts` lancia `startTog`/`startBoth` secondo la scelta; `run.ts` aggiorna pannello dei passi e grafo a ogni evento ToG, a fine run ricostruisce i passi dal `trace` se mancano quelli dal vivo, con "entrambi" mostra le schede Pixie/ToG (ToG attiva quando il suo run è pronto).
  - esecutore: agy (tentativi 1)
  - review: correttezza con 2 IMPORTANTE (grafo incompleto durante il run ToG; con "entrambi" ToG non parte se Pixie fallisce); conformità con 2 IMPORTANTE (passo lasciato aperto quando ToG esce prima di `prune`; stesso rilievo su "entrambi"). Giro di fix affidato ad Antigravity.
  - agy: tentativo 2 avviato (rilievi della review)
  - agy: conversation 655eb81d-bec2-4d2c-8602-0f8e66a82e34, status SUCCESS, esito FATTO; verificato da me: HEAD invariato, solo `tog.ts`, `runBoth.ts`, `core/togSteps.ts`, `run.ts`, `togNotebook.ts`; `runTog` emette sempre `prune` (anche vuoto) prima di uscire da un hop aperto, il passo aperto è marcato `pending` e a fine run non resta "In progress…"; ToG parte anche se Pixie fallisce; durante il run il grafo ricarica il vicinato quando un passo porta nodi mancanti. Test congelati invariati, nessun commento, suite verde (vitest 454, build ok, pytest 146).
  - verifica del fix: OK da entrambi i revisori.
  - sha finale: 811c919
  - MINORE: se `graphNeighborhood` fallisce durante il run, i nodi restano segnati come richiesti e non si riprovano (grafo incompleto solo in caso di errore); le query `relateQuery` sono attribuite al run tramite il valore globale `activeTogRunId` (con un solo run alla volta va bene; se il run fallisce senza `done` l'id resta fino al `frontier` successivo); `startBoth` usa due mappe globali dei partner mai svuotate e dopo un reload la scheda "Both" sparisce (da considerare in T40); gli eventi `frontier`/`prune` portano `runId` e `prune` anche `pruned`, in più rispetto alla forma di D11 (da riportare nel design doc); le correzioni del giro di fix non hanno test di regressione nuovi.

## T39 · Prova reale di ToG su OpenRouter [fatto]

Tipo: fetta verticale (_manuale_)
Fonte: Punti aperti (modello OpenRouter); D14 (Criterio sul JSON, Modello OpenRouter); Piano › Fase 3 (Uscita)
Dipende da: T38
Codice esistente toccato: `web/src/core/llm.ts` (solo il modello di default)
Esecutore: claude
Obiettivo: Si sceglie il modello OpenRouter della demo e si verifica che un run vero di ToG rispetta costi e controlli.
Accettazione:

- T39-A1 — Dati i modelli OpenRouter con JSON mode dal più economico, quando l'autore li prova con i prompt reali, allora vince il primo con JSON valido in almeno 19 risposte su 20, annotato in D14.
- T39-A2 — Dato il modello scelto e i parametri di default, quando l'autore lancia un run ToG reale, allora fa al massimo 5 chiamate senza errori e ogni spiegazione passa i controlli o mostra il template.
  Fuori scope: —
  Registro:
  - base: 065700d
  - In attesa dell'autore (2026-11-28): il ticket è manuale e serve una chiave OpenRouter con credito, che in questa sessione non c'è; ogni prova costa (20 risposte per modello, più un run ToG reale). Opzioni: (a) l'autore prova a mano i modelli con JSON mode dal più economico con i prompt di ToG, annota in D14 il primo con almeno 19 JSON validi su 20 e lancia un run ToG reale controllando che faccia al massimo 5 chiamate; (b) come per T31, si prepara una pagina di sviluppo che con la sua chiave prova i modelli in ordine sui prompt veri e si ferma al primo che supera la soglia, e poi l'autore la lancia; (c) si rimanda e si tiene il modello di default attuale.
  - Decisione dell'autore (2026-12-03): chiave in `.env.local` (fuori da git), il master sceglie il modello; va bene anche Gemma 4.
  - Prova del master (2026-12-03): script temporaneo in Node (vitest, non versionato) che importa lo snapshot reale in Relate WASM e fa girare `runTog` e `closeTogRun` veri, con `createLlmClient` su OpenRouter e i default; 5 run per modello con 3 seed del catalogo (Fourth Wing, The Housemaid, Demon Copperhead, Legends & Lattes, Twisted Hate). JSON valido contato sulla risposta grezza (`JSON.parse` del `content`, senza togliere recinti di codice).
    - `google/gemma-3-27b-it`: 23/23 JSON validi; due run con 6 richieste (nuovo tentativo dopo il timeout di 30 s), run da 18 a 74 s.
    - `google/gemma-4-26b-a4b-it`: 19/20 JSON validi; un run con 6 richieste; in un run tutte e 10 le spiegazioni sono finite sul template.
    - `google/gemma-4-31b-it`: 17/17, poi altri 9 run (4 set in più): 33/33 JSON validi, ogni run da 3 a 5 chiamate, nessun errore, nessuna spiegazione sul template, 4–21 s per run.
    - `openai/gpt-4.1-mini` (il default di prima): 15/15 JSON validi ma 10 spiegazioni su 19 finite sul template (citazioni scartate dai controlli).
  - A1: vince `google/gemma-4-31b-it` (0,20 $/M token in ingresso, 0,40 in uscita): passa il criterio di D14 e A2. Non è il più economico in assoluto: i modelli sotto (Gemma 3 27B, Gemma 4 26B A4B) passano il JSON ma sforano le 5 richieste o cadono sul template. Annotato in D14. Default di OpenRouter aggiornato in `web/src/screens/settings.ts` e `web/src/screens/onboarding.ts`.
  - A2: OK con `google/gemma-4-31b-it` (al massimo 5 chiamate, nessun errore, ogni spiegazione passa i controlli).
  - MINORE: ToG restituisce spesso meno di 10 raccomandazioni (da 3 a 9 con Gemma 4 31B, mediana 5): il pool raccolto in 2 meta-hop è piccolo. Non è un criterio di T39; da guardare con la valutazione di ToG (T50).

## T40 · Sessioni e run salvati in Relate [fatto]

Tipo: fetta verticale
Fonte: Memoria delle sessioni (schema, Dettagli tecnici); Fondamenta › Moduli (`runWriter`); D13 (Identificatori, Scrittura di un run), D38; caso di Test "`runWriter`"; Piano › Fase 4 (`runWriter`)
Dipende da: T17, T37, T2
Codice esistente toccato: `web/src/core/runWriter.ts`, `web/src/app/runController.ts`, `web/src/core/userStore.ts`
Esecutore: claude
Obiettivo: Ogni sessione e ogni run, con raccomandazioni, prove e passi di ToG, restano nello store, scritti in modo che un errore non lasci run a metà.
Accettazione:

- T40-A1 — Dato un run con 10 raccomandazioni, quando si salva, allora parte un solo statement con 10 raccomandazioni e i loro cammini; la sessione e i suoi seed sono salvati all'avvio del run, con id nel formato previsto.
- T40-A2 — Dato un run salvato, quando si apre `relate-check.html`, allora gli archi di prova di ogni raccomandazione corrispondono ai nodi dei suoi cammini. _manuale_
- T40-A3 — Dato un run ToG senza raccomandazioni, quando si salva, allora il run c'è con i suoi passi e senza raccomandazioni.
- T40-A4 — Data una sessione "entrambi", quando finisce, allora nello store ci sono due run nella stessa sessione.
  Fuori scope: lettura dello storico (T41).
  Registro:
  - base: abdf488
  - caratterizzazione: `userStore` (profilo, libreria, esclusioni) è fissato da `web/src/core/userStore.test.ts` su Relate WASM reale; `runWriter.ts` è nuovo; il resto di `runController` (worker, mappe dei run) non ha superficie testabile in Node; nessun test in più.
  - test congelati: 85ff10a — web/src/core/runWriter.test.ts, web/src/check/runWriterCases.test.ts (interfacce: `createRunWriter(relate, now)` con `startSession`, `nextRunId`, `writeRun`; `runWriterCases(execute)` in `web/src/check/runWriterCases.ts`, caso a parte da `runRelateCases` perché il test di T2 vuole esattamente i 13 casi di D10). Il cablaggio in `runController`, `counter.ts` e nel worker di `relate-check.html` non ha test (serve un Worker).
  - esecutore: claude. Implementazione: `core/runWriter.ts` (statement di sessione e di run costruiti da funzioni pure; run, `Step` con `FOREACH`, `Rec` con `OF`, `EVIDENCE` per label dal prefisso con un `CALL` per label, tutto in uno statement; id del run dal numero dei run del giorno nello store), `check/runWriterCases.ts` e il caso nel worker di `relate-check.html`, `runController` (sessione all'avvio, id dallo store, run scritto a fine run, "entrambi" e ripiego di Pixie nella stessa sessione), `counter.ts` (attende l'avvio). Suite dopo D13: vitest 466, build ok, pytest 146.
  - Fermo su D13: il test congelato costruiva 9 Rec invece di 10; la correzione del test era stata bloccata dal controllo dei permessi.
  - D13 accettata dall'autore (2026-11-28): `withTenRecs` prende i primi 10 work della fixture; test congelato di nuovo.
  - review: correttezza OK, conformità OK (solo MINORE).
  - Design doc: D13, punto 4 della Scrittura di un run, aggiornato con gli `EVIDENCE` divisi per label (rilievo MINORE della conformità).
  - sha finale: bd60efe
  - MINORE: se la scrittura del run fallisce resta solo un `console.warn` e il run non comparirà nello storico (da valutare in T41 un avviso in UI); dopo un ricaricamento, se un run intermedio del giorno non è stato salvato, `nextRunId` (conteggio dei run del giorno + 1, come da D13) può riemettere un id già presente; il test "statement che fallisce" rifiuta la scrittura prima di eseguirla, l'atomicità reale poggia sullo spike D10.
  - In attesa dell'autore (T40-A2, manuale): aprire `web/relate-check.html` in Chrome e controllare che il caso "runWriter: EVIDENCE edges match the nodes of each path" dia "pass" (in Node lo stesso caso passa). Non blocca i ticket seguenti.
  - Confermato dall'autore (2026-12-03): T40-A2 "pass" nel suo Chrome, insieme a tutti gli altri casi di `relate-check.html`.

## T41 · Storico delle sessioni [fatto]

Tipo: fetta verticale
Fonte: Obiettivi (sessioni riviste nel tempo); D13 (Letture: Storico), D30 (history in Fase 4); Piano › Fase 4 (Storico, Uscita)
Dipende da: T40
Codice esistente toccato: `web/src/screens/history.ts`, `web/src/core/userStore.ts`
Esecutore: agy
Obiettivo: Dopo un ricaricamento della pagina l'utente rivede le sue sessioni passate, con i libri di partenza e quanti consigli gli sono piaciuti.
Accettazione:

- T41-A1 — Date due sessioni salvate, quando si ricarica la pagina e si apre lo storico, allora le vede dalla più recente, con modalità, frase (se per gusto) e algoritmi usati.
- T41-A2 — Data una sessione, quando la si vede nello storico, allora mostra le copertine dei seed e il numero di "mi piace".
- T41-A3 — Date più di 50 sessioni, quando si apre lo storico, allora ne mostra 50.
  Fuori scope: confronto (T43).
  Registro:
  - base: c4c6e8a
  - caratterizzazione: `userStore` è fissato da `web/src/core/userStore.test.ts` (Relate WASM reale); `history.ts` è DOM senza test in Node e T41 ne cambia proprio i dati; nessun test in più.
  - test congelati: af272f2 — web/src/core/history.test.ts (interfacce: `createUserStore(relate).history()` → `HistorySession {id, at, mode, query, seeds: {work_key, rank, w}[], algos, liked}[]`; `historyHTML(sessions, titleOf)` esportata da `web/src/screens/history.ts`, pura). Il montaggio di `mountHistory` (lettura asincrona e render) non ha test (serve un DOM).
  - Deviazione D14 (limite di 50 sulle sessioni, non sulle righe), accettata: D13 aggiornato nel design doc.
  - agy: tentativo 1 avviato
  - agy: conversation 5854ec1f-9cad-465d-88a1-a0f47c3b0328, status ERROR (quota individuale esaurita, si riattiva fra circa 116 ore), nessuna modifica: HEAD invariato, working tree pulito.
  - Fermato su richiesta dell'autore (2026-11-28): si aspetta la quota di Antigravity (circa 2026-12-03 10:16 UTC) invece di passare a Claude. Alla ripresa: rilanciare il tentativo 1 con `.claude/bin/gr-agy .egm/relate-hackaton/agy/T41-task.md .egm/relate-hackaton/agy/T41-r1b.json` (task già scritto, test congelati in af272f2).
  - Ripresa (2026-12-03): quota di Antigravity tornata (prova del preflight ok); agy: tentativo 1 avviato di nuovo (T41-r1b), HEAD 30e788d.
  - agy: conversation 38cc53b1-f460-42c2-ae53-2d8a1edfdd75, status SUCCESS, esito FATTO. Verifica del master: HEAD invariato, toccati solo `core/userStore.ts` e `screens/history.ts`, test congelati invariati, nessun commento aggiunto, suite verde (vitest 475, build ok, pytest 146).
  - esecutore: agy (tentativi 1)
  - review: correttezza OK, conformità OK (solo MINORE).
  - sha finale: b40bb51
  - MINORE: i chip dei seed mostrano uno swatch del genere e il titolo, non la copertina vera (come il prototipo); l'errore di `getBooks` è ignorato con `catch { void 0; }` (i titoli ripiegano sulla chiave); la riga dello storico non è più un link e non si apre (apertura di una sessione passata: T43), la classe `sb-hist__row` resta su un elemento non cliccabile.

## T42 · "Mi piace" e "non mi piace" [fatto]

Tipo: fetta verticale
Fonte: Decisioni fissate ("Non mi piace"); Memoria delle sessioni › Ciclo dei seed (punto 3); D13 (Valori, Esclusioni); casi di Test "`userStore`" (non mi piace, onboarding e mi piace)
Dipende da: T40
Codice esistente toccato: `web/src/core/userStore.ts`, `web/src/screens/run.ts`, `web/src/screens/library.ts`
Esecutore: claude
Obiettivo: L'utente giudica i consigli: quelli che gli piacciono entrano in libreria, quelli che non gli piacciono non tornano più; la sessione in corso non cambia.
Accettazione:

- T42-A1 — Dato un "mi piace" su un consiglio, quando l'utente apre la libreria, allora il libro c'è; nella sessione seguente non viene raccomandato.
- T42-A2 — Dato un "non mi piace" su un consiglio, quando parte la sessione seguente, allora quel libro non viene raccomandato da nessuno dei due algoritmi.
- T42-A3 — Dato un giudizio dato a metà sessione, quando si guarda la sessione in corso, allora seed e risultati non sono cambiati.
  Fuori scope: profilo (T46).
  Registro:
  - base: 1f9a3d7
  - caratterizzazione: `userStore` (profilo, libreria, esclusioni dalla libreria) è fissato da `web/src/core/userStore.test.ts` su Relate WASM reale; `run.ts` e `library.ts` sono DOM senza test in Node e T42 ne cambia proprio i dati di like ed esclusi; nessun test in più.
  - test congelati: a7bb04f — web/src/core/feedback.test.ts (interfaccia: `createUserStore(relate).addFeedback(recId, "like" | "dislike")`, con `recId` = `<Run.id>_<rank>`; `exclusions()` = libreria più work dei `Rec` con `dislike`, senza doppioni). Il cablaggio DOM (bottoni in `run.ts`, sezioni Liked ed Excluded in `library.ts`) non ha test (serve un DOM).
  - esecutore: claude. Implementazione: `userStore` con `addFeedback` (un solo statement: `FEEDBACK` con `MERGE` e, se `like`, `CANDIDATE` con `source: "like"` verso il work del `Rec`), `exclusions()` con i `work_key` dei `Rec` con `dislike`, `load()` con `disliked` (facoltativo: un test di `userState` costruisce `UserData` a mano), `clearDislike(workKey)` per "Undo" e "Restore" (toglie gli archi `dislike` verso i `Rec` di quel work; provato con un test temporaneo poi tolto). `userState`: `giveFeedback`, `restoreExcluded`, `liked` ed `excluded` letti dallo store (non più dai dati finti). `run.ts`: bottoni "I like it" e "Not for me" nella raccomandazione aperta, la lista resta uguale e si ridisegna solo lei (il grafo non si tocca). `library.ts`: Liked ed Excluded dai dati reali con `bookView`. Suite: vitest 490, build ok, pytest 146.
  - review: correttezza DA SISTEMARE (IMPORTANTE: "Undo" e "Restore" cancellavano gli archi `dislike`, cosa che il design non prevede e che toglie la storia all'export), conformità DA SISTEMARE (IMPORTANTE: un giudizio su un `Rec` non salvato andava perso in silenzio mentre la UI lo dava per fatto).
  - fix: `addFeedback` lancia un errore se il `Rec` non è nello store (la UI mostra "Your choice could not be saved" e lo stato in memoria non cambia); tolti `clearDislike`, "Undo" nei risultati e "Restore" in libreria: il design non prevede l'annullamento di un "non mi piace". Suite: vitest 490, build ok, pytest 146.
  - verifica dei revisori sul fix: correttezza OK, conformità OK.
  - sha finale: 1b66441
  - MINORE: dopo "I like it" si può ancora premere "Not for me" e il libro finisce sia in libreria sia tra gli esclusi; un "mi piace" su un libro già in libreria (per esempio dall'onboarding) lo mostra tra i "Liked" solo fino al ricaricamento, perché l'origine resta quella di prima; controllo del `Rec` e scrittura sono due statement separati; bottoni, `paintList` e cablaggio DOM senza test.
  - Per l'autore (domanda, non blocca): prima un "non mi piace" si poteva annullare ("Undo" nei risultati, "Restore" in libreria), ma il design non prevede l'annullamento e cancellare gli archi toglieva storia all'export. Ora un "non mi piace" è definitivo. Se lo vuoi annullabile, va deciso come registrarlo (per esempio un nuovo valore di `FEEDBACK`) e aggiunto a D13.
  - Decisione dell'autore (2026-12-03): per ora il "non mi piace" resta definitivo; l'annullamento è annotato come passo successivo.

## T43 · Confronto Pixie/ToG [fatto]

Tipo: fetta verticale
Fonte: Obiettivi (confronto sullo stesso grafo e seed); Memoria delle sessioni › A cosa serve (Confronto); D13 (Letture: Confronto), D36 (Confronto); Piano › Fase 4 (vista di confronto)
Dipende da: T40, T23, T54
Codice esistente toccato: `web/src/screens/compare.ts`, `web/src/lib/graph-sigma.ts`
Esecutore: agy
Obiettivo: Per una sessione con entrambi gli algoritmi, l'utente vede quali libri trovano tutti e due, quali solo uno, e su che tipo di prove si appoggiano.
Accettazione:

- T43-A1 — Data una sessione con Pixie e ToG, quando si apre il confronto, allora vede i libri in comune e quelli esclusivi di ciascun algoritmo, letti dallo store anche dopo un ricaricamento.
- T43-A2 — Dati gli stessi run, quando si guarda il confronto, allora per ogni algoritmo si vede quanti consigli si appoggiano a ciascun tipo di prova (stesso autore, subject, lista, indiretto).
- T43-A3 — Dato un libro selezionato nel confronto, quando si guarda il grafo, allora mostra solo i cammini di quel libro, quelli di Pixie e quelli di ToG, in colonne come in T54, con gli archi di ToG più sottili e chiari, stesso colore.
  Fuori scope: —
  Registro:
  - base: d6aa458
  - caratterizzazione: `compare.ts` oggi mostra solo dati finti, non c'è comportamento reale da fissare; `graph-sigma.ts` è fissato da `graph-sigma.test.ts` (T23) e `graph-path.test.ts` (T54); nessun test in più.
  - test congelati: e2abce7 — web/src/core/compareSession.test.ts, web/src/lib/graph-compare.test.ts (interfaccia: `compareSession(sid)` nello userStore; `compareSummary`, `compareGraphState` in `lib/graph-compare.ts`; `algo` su nodi e archi; modalità `compare` in `edgeLook`). Due fixture sbagliate (conteggio archi, libro "solo ToG" che era anche di Pixie) corrette dall'agente dei test prima del congelamento, dopo una prova con un'implementazione usa e getta del master.
  - agy: tentativo 1 avviato
  - agy: conversation 1040ae6b-94f9-4bea-b629-c6f1925e84b7, status SUCCESS, esito FATTO (13 minuti). Verifica del master: HEAD invariato, solo file di produzione, test congelati intatti, nessun commento, suite verde (vitest 573, build ok, pytest 166).
  - esecutore: agy (tentativi 1)
  - sha finale (codice): 8ea08ef
  - review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: in `graph-sigma.ts`, modalità `compare`, gli archi di lista si assottigliano anche per Pixie, quindi un arco di lista di Pixie e un arco autore/subject di ToG risultano quasi uguali; se titoli o etichette dei ponti non si caricano, la schermata mostra le chiavi senza avviso; dopo un ricaricamento della pagina del run il tab "Compare" resta disabilitato (la route `#/compare/<sid>` invece funziona); il cablaggio della schermata non ha test automatici, va guardato a mano.

## T44 · Aggiornamento a una nuova versione del catalogo [fatto]

Tipo: fetta verticale
Fonte: Il grafo › Build e consegna (Nuova versione); Memoria delle sessioni › Dettagli tecnici; D24, D27, D30 (Check for updates); casi di Test "Nuova versione"
Dipende da: T40, T12
Codice esistente toccato: `web/src/workers/relate.worker.ts`, `web/src/core/relateSchema.ts`, `web/src/screens/settings.ts`, `web/src/core/userStore.ts`
Esecutore: claude
Obiettivo: Quando esce un catalogo nuovo l'utente lo installa senza perdere libreria, sessioni e prove, anche se l'aggiornamento si interrompe.
Accettazione:

- T44-A1 — Dato un catalogo nuovo pubblicato, quando l'utente preme "Check for updates", allora il pulsante diventa "Update to <versione>" e, premuto, installa la nuova versione.
- T44-A2 — Dato un catalogo nuovo senza uno dei gruppi citati nelle prove, quando l'aggiornamento finisce, allora libreria e sessioni restano, le prove puntano ai nodi rimasti e i cammini salvati nei consigli non cambiano. _manuale_ (`relate-check.html`)
- T44-A3 — Dato un aggiornamento interrotto dopo la cancellazione del catalogo, anche due volte di fila, quando si riapre l'app, allora libreria e sessioni tornano intere dal backup, che non si rigenera. _manuale_
- T44-A4 — Dato un aggiornamento interrotto mentre ricollega l'utente al catalogo, quando si riapre l'app, allora non ci sono archi utente doppi. _manuale_
  Fuori scope: —
  Registro:
  - base: 3d8e5d2
  - caratterizzazione: l'import e il servizio Relate sono fissati da `web/src/core/relateService.test.ts` e `relateImport.test.ts` (Relate WASM reale), `userStore` da `userStore.test.ts`, `runWriter` da `runWriter.test.ts`; T44 cambia proprio il flusso di import (backup e ricollegamento); nessun test in più.
  - test congelati: 78de8f4 — web/src/core/relateReimport.test.ts, web/src/app/catalogueUpdate.test.ts, web/src/check/reimportCases.test.ts, più `BackupStorage` (`read`, `write`, `rename`, `remove`) in web/src/test/memStorage.ts (interfacce: campo facoltativo `backup` in `RelateServiceDeps`; `catalogueUpdateLabel(fetched, installedVersion)` e `installCatalogueUpdate(fetched)` in `app/catalogue.ts`; `reimportCases(execute, backup)` in `check/reimportCases.ts`). Il cablaggio del pulsante in `settings.ts` non ha test (serve un DOM).
  - esecutore: claude. Implementazione: `core/relateReimport.ts` (`exportUser` in formato `ExportV1`, `prepareBackup` con `user-backup.tmp.json` poi rinominato, `relinkUser` con `MERGE`: `CANDIDATE` e `SEEDED_BY` dal backup, `OF` e `EVIDENCE` dai `Rec`), `importSnapshot` diviso in `importCatalog` e `writeCatalogVersion`, handler `import` con backup, cancellazione, import, ricollegamento, `CatalogVersion` per ultimo e backup cancellato; `ExportV1` in `types.ts`; backup su OPFS nel worker (`opfsBackupStorage`); pulsante "Update to <versione>" in Impostazioni; casi di `relate-check.html` in `check/reimportCases.ts` con store e file di backup separati. Vitest 514 verdi, compreso il test che interrompe l'import a ogni statement.
  - Precisazione su D24 passo 1: il backup esistente si tiene solo se manca `CatalogVersion` (import interrotto); se `CatalogVersion` c'è, un backup rimasto è vecchio (interruzione tra la scrittura della versione e la cancellazione del backup) e si rigenera.
  - Fermo su D15: il test congelato non compila (`intent` mancante), quindi `npm run build` fallisce; la correzione del test è stata bloccata dal controllo dei permessi. Il lavoro è in `git stash` ("T44 wip") e in `.egm/relate-hackaton/T44-wip.patch`.
  - D15 accettata dall'autore (2026-12-03): test congelati di nuovo in 293e553; lavoro ripreso dallo stash. Suite: vitest 514, build ok, pytest 146.
  - review: correttezza OK, conformità OK (solo MINORE).
  - sha finale: 8395105
  - MINORE: il pulsante "Update to" in `settings.ts` non ha test (serve un DOM); un backup illeggibile con `CatalogVersion` mancante si rigenera dallo store già svuotato (stesso ripiego di D24 passo 1); una scrittura dell'utente che arriva tra il backup e la cancellazione del catalogo non entra nel backup; snapshot e `graphindex` delle versioni vecchie restano in OPFS (nessun ticket ne prevede la pulizia); le query di export e ricollegamento stanno in `core/relateReimport.ts` e non in `relateSchema.ts`/`userStore.ts` come nella tabella dei file del design (T45 riusa `exportUser` da lì); la precisazione su D24 passo 1 è ora anche nel testo di D24 del design doc.
  - Da provare a mano (T44-A2, A3, A4): aprire `web/relate-check.html` in Chrome e controllare che i 4 casi di reimport ("reimport without a cited subject…", "update interrupted after deleting…", "update interrupted twice…", "update interrupted while relinking…") diano "pass".
  - Prova a mano superata (2026-12-03): in Chrome tutti i casi di `relate-check.html` danno "pass", compresi i 4 di reimport.

## T45 · "Dimentica tutto" ed "Esporta" [fatto]

Tipo: fetta verticale
Fonte: Memoria delle sessioni › A cosa serve (Controllo); D13 (Esporta, Dimentica tutto), D14 (Dimentica tutto cancella le impostazioni); Piano › Fase 4 (Uscita)
Dipende da: T42, T29
Codice esistente toccato: `web/src/core/userStore.ts`, `web/src/screens/settings.ts`, `web/src/types.ts`
Esecutore: claude
Obiettivo: L'utente può scaricare tutti i suoi dati in un file e cancellarli tutti con un pulsante.
Accettazione:

- T45-A1 — Dati libreria, sessioni, run e giudizi, quando l'utente preme "Esporta", allora scarica un file JSON nel formato `sottobanco-export-v1` con tutti questi dati e senza la chiave LLM.
- T45-A2 — Dati gli stessi dati, quando l'utente preme "Dimentica tutto", allora nello store resta solo il catalogo, e impostazioni LLM, consenso e backup sono cancellati.
- T45-A3 — Dopo "Dimentica tutto", quando si ricarica la pagina, allora l'app riparte dall'onboarding senza reimportare il catalogo.
  Fuori scope: —
  Registro:
  - base: 2e7a841
  - caratterizzazione: `userStore` è fissato da `userStore.test.ts`, `feedback.test.ts` e `history.test.ts`, l'export dello store da `relateReimport.test.ts` (backup di T44), le impostazioni LLM e il consenso da `llm.test.ts` e `consent.test.ts`; T45 cambia proprio Esporta e Dimentica tutto; nessun test in più.
  - test congelati: 477a373 — web/src/core/relateForget.test.ts, web/src/app/forget.test.ts (interfacce: richieste `export` e `forget` del servizio Relate; `exportFile(relate)` in `app/exportData.ts`; `forgetEverything(relate, storage)` in `app/forget.ts`); poi 16aa801 per D16 (accettata dall'autore). Download, dialog di conferma e ritorno all'onboarding non hanno test (serve un DOM).
  - esecutore: claude. Implementazione: richieste `export` (`exportUser` di T44) e `forget` (`forgetUser`: `DETACH DELETE` a lotti di `Step`, `Rec`, `Run`, `Session`, `User`, poi `user-backup.json` e il file temporaneo) nel servizio e nel protocollo; `exportFile` (nome `sottobanco-export-<data>.json`); `forgetEverything` (richiesta `forget`, poi `sottobanco.llm`, `sottobanco.consent` e stato utente in memoria); pulsanti "Export my data (JSON)" e "Forget everything" collegati in `profile.ts`, dove li mette il prototipo (il ticket nomina `settings.ts`). Suite: vitest 521, build ok, pytest 146.
  - review: correttezza OK (solo MINORE), conformità IMPORTANTE: dopo "Dimentica tutto" senza ricaricare, lingue, generi e scelte del banco restavano in memoria e l'onboarding li avrebbe riscritti nello store.
  - fix: `resetPreferences()` in `state.ts` riporta lingue, modalità lingua, generi e banco ai valori iniziali; `forgetEverything` lo chiama. Suite: vitest 521, build ok, pytest 146.
  - verifica dei revisori sul fix: correttezza OK, conformità OK.
  - sha finale: 6f416f9
  - MINORE: i pulsanti sono in `profile.ts` (come nel prototipo) e non in `settings.ts` come dice il ticket; `state.pool` (dati finti, T48) e `state.removedProfile` non si azzerano; download, dialog e ritorno all'onboarding senza test (serve un DOM).

## T46 · Profilo dalle prove dei consigli piaciuti [fatto]

Tipo: fetta verticale (_taglio_)
Fonte: Memoria delle sessioni › A cosa serve (Profilo); D13 (Letture: Profilo, `hidden`); Piano › Regola di taglio
Dipende da: T42
Codice esistente toccato: `web/src/screens/profile.ts`, `web/src/core/userStore.ts`
Esecutore: agy
Obiettivo: L'utente vede quali autori e subject ricorrono nei consigli che gli sono piaciuti e può nasconderli.
Accettazione:

- T46-A1 — Dati tre consigli piaciuti con lo stesso autore nelle prove, quando si apre il profilo, allora quell'autore compare con conteggio 3.
- T46-A2 — Dato un subject nascosto dal profilo, quando si riapre il profilo, allora non compare più, e i risultati degli algoritmi non cambiano.
  Fuori scope: —
  Registro:
  - base: 1f353d2
  - caratterizzazione: `userStore` è fissato da `userStore.test.ts`, `feedback.test.ts`, `history.test.ts` (Relate WASM reale), gli algoritmi da `pipeline.test.ts` e dai test di Pixie; `profile.ts` è DOM senza test in Node e T46 ne cambia proprio i dati del profilo; nessun test in più.
  - test congelati: c586dd8 — web/src/core/profileEvidence.test.ts (interfacce: `createUserStore(relate).profileEvidence()` → `{key, label, type, count}[]`; `hideFromProfile(key)` su `User.hidden`). Il cablaggio in `profile.ts` non ha test (serve un DOM).
  - agy: tentativo 1 avviato
  - agy: conversation cad6717f-1f8a-4c24-94d6-0fcc7b1b5b50, status SUCCESS, esito DEVIAZIONE (fondata: due test congelati sbagliati, vedi D17). Verifica del master: HEAD invariato, toccati solo `core/userStore.ts` e `screens/profile.ts`; 4 test su 6 verdi, build verde. Modifiche salvate in `.egm/relate-hackaton/agy/T46-r1.patch` e working tree riportato a HEAD.
  - D17 accettata dall'autore (2026-12-03): test congelati di nuovo in 2e14422; riapplicate le modifiche del tentativo 1 di Antigravity (stesso codice, non rilanciato) e verificate dal master: test congelati invariati, nessun commento aggiunto (aggiornato solo quello in testa a `profile.ts`), suite verde (vitest 527, build ok, pytest 146).
  - esecutore: agy (tentativi 1)
  - review: correttezza OK, conformità OK (solo MINORE).
  - sha finale: 74611c5
  - MINORE: `profileEvidence()` restituisce anche `List` e `Work` (la schermata mostra solo `Subject` e `Author`; D13 parla dei B) e conta per nodo invece che "per label"; `state.removedProfile`, `PROFILE_SUBJECTS` e `PROFILE_AUTHORS` non li usa più nessuno (la pulizia dei dati finti è in T48); `group()` riordina una lista già ordinata; il commento in testa a `profile.ts` è stato aggiornato.

## T47 · Memoria dell'agente ToG [fatto]

Tipo: fetta verticale (_taglio_)
Fonte: Architettura (Memoria dell'agente esce verso l'endpoint); Memoria delle sessioni › A cosa serve (Memoria dell'agente); D16 (riassunto nel prompt), D18 (riassunto)
Dipende da: T42, T37
Codice esistente toccato: `web/src/algo/tog.ts`, `web/src/core/prompts.ts`, `web/src/core/userStore.ts`
Esecutore: agy
Obiettivo: ToG tiene conto delle sessioni passate (libri piaciuti, scartati e subject ricorrenti) senza chiamate LLM in più.
Accettazione:

- T47-A1 — Date sessioni passate con giudizi, quando parte ToG, allora i prompt della potatura dei ponti e del ranking contengono un riassunto con al massimo 5 libri piaciuti, 5 scartati e 5 subject ricorrenti, e il numero di chiamate non cambia.
- T47-A2 — Data la pagina di valutazione, quando ToG gira lì, allora i prompt non contengono il riassunto.
  Fuori scope: —
  Registro:
  - base: 5a7709a
  - caratterizzazione: ToG è fissato dai suoi test (`web/src/algo/tog*.test.ts`, `togClose.test.ts`), i prompt da `prompts.test.ts`, `userStore` da `userStore.test.ts`, `feedback.test.ts`, `profileEvidence.test.ts`; T47 aggiunge il riassunto ai prompt, che oggi senza memoria restano uguali; nessun test in più.
  - test congelati: be4f05f — web/src/core/togMemory.test.ts, web/src/algo/togMemory.test.ts (interfacce: `createUserStore(relate).memorySummary()`; `ToGContext.memory` passato alla potatura dei ponti; `closeTogRun` con `ctx.memory` al ranking). Il cablaggio in `runController`, protocollo e worker non ha test (serve un Worker); la valutazione di ToG senza memoria resta a T50.
  - agy: tentativo 1 avviato
  - agy: conversation e36b307e-fd23-4214-b77b-996f0482dfd1, status SUCCESS, esito FATTO. Verifica del master: HEAD invariato, toccati solo file di produzione (`userStore.ts`, `tog.ts`, `prompts.ts`, `protocol.ts`, `runController.ts`, `algo.worker.ts`), test congelati invariati, nessun commento aggiunto, suite verde (vitest 539, build ok, pytest 146).
  - esecutore: agy (tentativi 1)
  - review: correttezza OK, conformità OK (solo MINORE).
  - sha finale: 819f71a
  - MINORE: i subject ricorrenti si contano solo sui consigli piaciuti (scelta d'implementazione, il design dice solo "subject ricorrenti"); la query dei subject duplica quella del profilo (`EVIDENCE_QUERIES`); nel riassunto titoli separati da ", " e sezioni da "; " (un titolo con virgole è ambiguo per l'LLM); cablaggio in `runController`, protocollo e worker senza test (serve un Worker); che la valutazione di ToG non passi la memoria va garantito in T50.

## T48 · Il prototipo senza dati finti [fatto]

Tipo: fetta verticale
Fonte: Struttura del repo (`data/mock.ts`…, `graph-svg.ts`); D30 (Quando si spostano); Piano › Fase 4 (Uscita)
Dipende da: T41, T43, T46
Codice esistente toccato: `web/src/data/mock.ts`, `session-a.ts`, `history.ts`, `web/src/gallery.ts`, `web/src/lib/graph-svg.ts`
Esecutore: agy
Obiettivo: Nessuna schermata dell'app usa più dati inventati; la galleria del design system funziona ancora con i suoi esempi.
Accettazione:

- T48-A1 — Dato il codice dell'app, quando si cercano gli import dei dati finti, allora li usa solo la galleria, che li trova nella sua cartella.
- T48-A2 — Dato il grafo SVG provvisorio, quando si cerca, allora non esiste più e la build passa.
- T48-A3 — Data la galleria e la pagina degli stati, quando si aprono, allora mostrano i componenti come prima.
  Fuori scope: —
  Registro:
  - base: a3b2409
  - caratterizzazione: galleria e pagina degli stati non hanno test automatici (servono il DOM); il loro aspetto si controlla a mano (A3). Le schermate reali sono fissate dai test esistenti; nessun test in più.
  - test congelati: ee1b93a — web/src/noMockData.test.ts (i tre file in `web/src/gallery/`, importati solo da `gallery.ts`; `graph-svg.ts` assente; `gallery.html` presente).
  - agy: tentativo 1 avviato
  - agy: conversation 4dfe80ed-5ce3-46cc-84a5-9289d2dbcb0f, status SUCCESS, esito FATTO (17 minuti). Verifica del master: HEAD invariato, solo file di produzione, test congelati intatti, nessun commento, suite verde (vitest 578, build ok, pytest 166).
  - esecutore: agy (tentativi 1)
  - sha finale (codice): 8340c4f
  - review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: `mountRun` tiene il parametro `_params` che non usa più; nello stato vuoto del run il titolo e il sottotitolo dicono quasi la stessa cosa ("This run is no longer open" / "This run is not open on this device").
  - In attesa dell'autore (parte manuale, A3): aprire `gallery.html` e `#/states` con `npm run dev` e controllare che i componenti si vedano come prima.
  - Parte manuale fatta dall'autore (2026-12-04): galleria e pagina degli stati controllate, i componenti si vedono come prima.
  - Esito: fatto.

## T49 · Store `.rl` con le sessioni demo [fatto]

Tipo: fetta verticale (_manuale_ in parte)
Fonte: Obiettivi (sessioni ispezionabili dai giudici); Il grafo (`.rl` con sessioni demo); Memoria delle sessioni › Dettagli tecnici; D17
Dipende da: T11, T45, T38
Codice esistente toccato: `build/olbuild/make_rl.py`, `demo/sessions.json`
Esecutore: claude
Obiettivo: I giudici trovano nel repo uno store con catalogo e tre sessioni demo vere, con run, prove e giudizi.
Accettazione:

- T49-A1 — Date tre sessioni registrate nell'app (una per gusto, una dai miei libri con Pixie e ToG, una con giudizi) ed esportate, quando l'autore salva l'esportazione nel repo, allora il file contiene le tre sessioni. _manuale_
- T49-A2 — Data l'esportazione, quando si lancia lo script del `.rl`, allora le query di Memoria delle sessioni sul file restituiscono quelle sessioni, i loro run, le prove e i giudizi.
- T49-A3 — Dato che lo strumento nativo non esiste, quando si lancia lo script, allora il repo ha snapshot ed esportazione, e il README spiega come caricarli e ispezionarli.
  Fuori scope: —
  Registro:
  - base: df193e8
  - caratterizzazione: il comportamento di `write_rl` e della build che T49 non deve cambiare è fissato dai test congelati di T11 (`build/tests/test_make_rl.py`) e di T1, T3–T10; nessun test in più.
  - test congelati: 151d0ad — build/tests/test_demo_sessions_rl.py (interfaccia: `write_rl(snapshot, rl_out, sessions=None)`; sottocomando `olbuild rl --snapshot <snapshot.json.gz> --sessions <export.json> --rl-out <dir>` che stampa una riga JSON con l'esito; A1 manuale non testato; README di A3 rimandato a T52)
  - esecutore: claude. `make_rl.py` scrive dopo il catalogo il sottografo utente dell'esportazione con lo schema di D13 (User, libreria, sessioni, seed, run, step, rec, OF, EVIDENCE per label dal prefisso della chiave, feedback); gli archi verso chiavi assenti dal catalogo si saltano. `cli.py`: nuovo sottocomando `rl`; il modello di embedding si carica solo per `build`. Prova sul catalogo reale con un'esportazione vuota: 16 s, `ol-2022-2026-v1.rl.gz` da 24,6 MB.
  - sha finale (codice): d4cf8d5
  - review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: se `cypher`, `params`, `claims` o `paths` arrivano già come stringa si scrivono così come sono, mentre il browser fa sempre `JSON.stringify` (la lettura accetta entrambe le forme); `Rec.explanation_meta` non si scrive perché l'esportazione non lo contiene; un'esportazione malformata (id mancanti, cammini non oggetti) fa uscire il comando con un traceback invece di un errore chiaro.
  - In attesa dell'autore (parte manuale, A1): registrare nell'app tre sessioni (una per gusto, una dai miei libri con Pixie e ToG, una con "mi piace"/"non mi piace"), premere "Esporta" e salvare il file come `demo/sessions.json`. Poi, da `build/`: `uv run python -m olbuild.cli rl --snapshot ../web/public/data/ol-2022-2026-v1/snapshot.json.gz --sessions ../demo/sessions.json --rl-out ../data`, che riscrive `data/ol-2022-2026-v1.rl.gz` con catalogo e sessioni. Il master committa i due file e chiude il ticket.
  - Parte manuale fatta dall'autore (2026-12-03): esportazione salvata come `demo/demo-session.json` (il design dice `demo/sessions.json`: nome diverso, stesso contenuto `sottobanco-export-v1`), con 8 sessioni invece di 3: per gusto, dai miei libri con Pixie e ToG, e con 3 "mi piace" e 3 "non mi piace"; nessuna chiave API nel file. Il comando `rl` ha riscritto `data/ol-2022-2026-v1.rl.gz` (24,6 MB); riaperto dal master con `relate-db`: 10.452 `Work`, 8 sessioni, 8 run Pixie e 5 ToG, 809 archi `EVIDENCE`, 6 `FEEDBACK`.
  - Esito: fatto. sha finale nel commit `chore(T49): fatto`.

## T50 · Valutazione di ToG [fatto]

Tipo: fetta verticale (_taglio_)
Fonte: Obiettivi (confronto); Valutazione (punti 3, 4, 6); D9 (ToG in valutazione), D19 (Grafi, Liste, Uscita); caso di Test "Schede" (app ed eval insieme); Piano › Fase 5
Dipende da: T27, T39
Codice esistente toccato: `web/eval.html`, `web/src/eval/runEval.ts`, `web/src/workers/relate.worker.ts`
Esecutore: agy
Obiettivo: La pagina di valutazione misura anche ToG sulle prime 50 liste, accanto a Pixie e baseline sulle stesse liste, con la fedeltà delle spiegazioni.
Accettazione:

- T50-A1 — Data la pagina di valutazione, quando la si apre la prima volta, allora importa il grafo di valutazione in uno store separato dalla demo; dalla volta dopo non lo reimporta.
- T50-A2 — Date l'app e la pagina di valutazione aperte insieme, quando entrambe partono, allora ognuna apre il proprio store senza conflitti. _manuale_ (`relate-check.html`)
- T50-A3 — Dato il lancio della valutazione di ToG, quando finisce, allora la tabella principale mostra Pixie, ToG e baseline sulle stesse liste (al massimo 50) con intervalli e citazioni valide, e una riga in più con Pixie e baseline su tutte; prima di partire la pagina mostra la stima delle chiamate.
  Fuori scope: —
  Registro:
  - base: 1e9ece4
  - caratterizzazione: il comportamento che T50 non deve cambiare (valutazione sincrona di Pixie, Pixie senza taglio e baseline; metriche; lock per store) è fissato dai test congelati di T27 (`web/src/eval/*.test.ts`) e T12 (`storeLock.test.ts`); nessun test in più.
  - test congelati: 78b6256 — web/src/eval/evalStore.test.ts, web/src/eval/togEval.test.ts (interfaccia: `ensureEvalStore`/`EVAL_STORE_NAME`; `togEvalLists`, `evaluateAsync`, `runCitations`, `togCallEstimate`, `evalReportMarkdown`). Citazioni valide misurate per spiegazione: quota delle spiegazioni LLM tentate che passano i controlli (quelle che non li passano diventano template con `fallback`).
  - agy: tentativo 1 avviato
  - agy: conversation 57c1ae71-8cd1-4497-bcaa-a11d1f0a7445, status SUCCESS, esito FATTO (11 minuti). Verifica del master: HEAD invariato, solo file di produzione, test congelati intatti, nessun commento, suite verde (vitest 558, build ok, pytest 166).
  - esecutore: agy (tentativi 1)
  - review: correttezza OK (2 MINORE); conformità con 3 IMPORTANTE: (1) righe del Registro di T50 finite per errore del master nel ticket T7, corrette dal master; (2) in `eval-results.json` `params.tog` ha solo `k`, `lambda`, `tau`, mentre D19 chiede anche `N`, `D`, `M`, `temp_prune`, `temp_rank`; (3) nella tabella principale Pixie non ha la misura delle citazioni valide, mentre il design la vuole misurata uguale per i due algoritmi. (2) e (3) accettati, più il MINORE su `k` (le due tabelle devono usare lo stesso `k`): giro di fix ad Antigravity.
  - agy: tentativo 2 avviato (giro di fix)
  - agy: conversation 57c1ae71-8cd1-4497-bcaa-a11d1f0a7445, status SUCCESS, esito FATTO (21 minuti). Verifica del master: solo file di produzione, test congelati intatti, nessun commento, suite verde. `TOG_DEFAULTS` ora ha tutte le chiavi di D19 (N, D, M, temp_prune, temp_rank, k, tau, lambda) ed è la fonte delle costanti di `tog.ts`; anche i run ToG dell'app salvano questi `params`.
  - verifica del fix: correttezza OK, conformità OK; tutti i rilievi chiusi, nessun rilievo nuovo.
  - sha finale (codice): 6544ffc
  - MINORE: i due rami di `eval-results.json` (con e senza ToG) ripetono quasi tutti i campi; un errore fatale dell'LLM a metà ferma tutta la valutazione e perde i risultati parziali; l'import in `books-eval` crea anche l'indice vettoriale, che D19 non chiede (primo import più lento); `temp_rank ?? TOG_DEFAULTS.temp_rank` ripete il default; il campo "Codice esistente toccato" cita `relate.worker.ts`, che non è cambiato (usa già `self.name`).
  - In attesa dell'autore (parte manuale, A2): in Chrome aprire insieme l'app e `eval.html` e controllare che entrambe partano, ognuna con il suo store (la valutazione importa il grafo di valutazione la prima volta, poi no). Poi, se si vuole la tabella per il README (T52), lanciare la valutazione di ToG: 34 liste, circa 170 chiamate di ToG più 34 per le spiegazioni di Pixie, con il provider configurato nell'app.
  - Parte manuale fatta dall'autore (2026-12-03): app e `eval.html` aperte insieme in Chrome. Valutazione completa con ToG su 34 liste (Recall@10 [IC 95%]): Pixie 0,406 [0,273; 0,549], ToG 0,156 [0,092; 0,226], baseline 0,175 [0,103; 0,257]; hit rate@10: 0,706, 0,559, 0,500; citazioni valide: Pixie 0,582, ToG 0,667; Pixie senza taglio degli hub 0,415. Le 34 liste sono tutte le liste di test, quindi la tabella principale e le righe "all lists" coincidono. La tabella dell'autore è in `demo/eval.md` (non versionato: va nel README con T52).
  - Esito: fatto.

## T51 · Deploy dell'app [fatto]

Tipo: fetta verticale
Fonte: Vincoli (Concorso, Browser); D4; Rischi (isolamento cross-origin); Piano › Fase 5 (deploy, Uscita)
Dipende da: T2, T48, T62
Codice esistente toccato: `web/vite.config.ts`, `.github/workflows/pages.yml` o `web/vercel.json`
Esecutore: claude
Obiettivo: L'app è pubblicata come sito statico e si apre da un profilo Chrome pulito.
Accettazione:

- T51-A1 — Dato un push sul ramo principale, quando parte il deploy, allora l'app viene costruita e pubblicata con i dati del catalogo, su GitHub Pages o, se lo spike lo ha richiesto, su Vercel con le intestazioni necessarie.
- T51-A2 — Dato l'indirizzo pubblicato, quando l'autore lo apre su Chrome da un profilo pulito, allora l'app importa il catalogo e un run di Pixie funziona. _manuale_
- T51-A3 — Dato un browser diverso da Chrome, quando apre l'app, allora vede la schermata "unsupported browser" del prototipo.
  Fuori scope: —
  Registro:
  - base: a683a21
  - caratterizzazione: 3966bd7 — web/src/screens/browserSupportKeep.test.ts
  - test congelati: e557125 — web/src/app/startRoute.test.ts
  - esecutore: claude
  - nota: `web/vite.config.ts` non è cambiato (il `base` viene già da `VITE_BASE`, che il workflow imposta al nome del repo); toccato in più `web/src/app/main.ts`, che ora usa `routeFor` così un browser non supportato vede "unsupported" anche aprendo un link diretto (`#/new`, `#/run/…`).
  - sha finale (codice): 3218b6b
  - review: correttezza OK, conformità OK; nessun BLOCCANTE o IMPORTANTE, niente giro di fix.
  - MINORE: il workflow non lancia i test prima della build (la build fa solo il controllo dei tipi).
  - Build come in CI (`VITE_BASE=/relate-hackaton/`): `dist` di 81 MB con `data/ol-2022-2026-v1/` e `ort/`, nessun file sopra i 50 MB.
  - In attesa dell'autore (parte manuale, A1 e A2): il repo locale non ha ancora un remote GitHub. Serve: creare il repo pubblico su GitHub, in Settings › Pages scegliere "GitHub Actions" come sorgente, fare il push e portare il lavoro su `main` (il deploy parte dal push su `main`, oppure a mano da Actions con "Run workflow"). Poi aprire l'indirizzo `https://<utente>.github.io/<nome repo>/` da un profilo Chrome pulito, controllare che il catalogo si importi e che un run di Pixie funzioni, e aprirlo anche da Firefox o Safari per vedere la schermata "Sottobanco needs Chrome".
  - Deploy (2026-12-04, con l'ok dell'autore): remote `origin` = github.com/vivri161803/sottobanco (pubblico, Pages da GitHub Actions); `main` portato avanti in fast-forward fino a `feat/relate-hackaton` e pushato insieme al branch. Run "Deploy to GitHub Pages" 47301814154 riuscito (avviso di GitHub: le azioni v4/v5 girano su Node 24 perché Node 20 è deprecato). Su https://vivri161803.github.io/sottobanco/ rispondono 200 la pagina, `data/current.json`, lo snapshot (6,0 MB) e il runtime ONNX; gli asset usano il base `/sottobanco/`. A1 verificato; restano A2 e la prova da Firefox o Safari (A3), a mano.
  - Parte manuale fatta dall'autore (2026-12-04): da un profilo Chrome pulito l'app importa il catalogo e un run di Pixie funziona; da un browser diverso da Chrome compare la schermata "unsupported".
  - Esito: fatto.

## T52 · README del progetto [fatto]

Tipo: fetta verticale
Fonte: Vincoli (Concorso, Browser, Lingua); Architettura (privacy, Ollama); Similarità tra grafi (lavoro futuro); Considerati e scartati; D9 (misure), D17, D19, D25; Piano › Fase 5 (README)
Dipende da: T28, T49, T50, T51
Codice esistente toccato: `README.md` (nuovo)
Esecutore: claude
Obiettivo: Chi apre il repo capisce in inglese storage, modello del grafo, come avviare tutto, cosa esce dal dispositivo e come sono andati i confronti.
Accettazione:

- T52-A1 — Dato il README, quando lo si legge, allora spiega in inglese storage e modello del grafo, setup di build e app, dove stanno i dati e il `.rl`, e che l'app gira solo su Chrome.
- T52-A2 — Dato il README, quando si legge "Privacy and local mode", allora spiega cosa esce verso quale servizio, come usare Ollama in locale (con `OLLAMA_ORIGINS`) e il download del modello di embedding.
- T52-A3 — Dato il README, quando si arriva in fondo, allora riporta dimensione misurata dello snapshot, tempi del primo avvio, tabella della valutazione e lavoro futuro (similarità tra grafi e varianti scartate).
  Fuori scope: video demo, topic del repo e invio su Devpost (attività manuali dell'autore).
  Registro:
  - base: fbdbf71
  - test congelati: 110958d — build/tests/test_readme.py
  - esecutore: claude
  - sha finale: 75d713b
  - review: correttezza OK, conformità OK; nessun BLOCCANTE o IMPORTANTE, niente giro di fix.
  - MINORE: i tempi di un run Pixie (49 ms e 84 ms) sono misurati in Node, e il README non lo dice; "Getting started" cita solo il `VITE_BASE` di default `/relate-hackaton/`, mentre il workflow pubblica sotto `/sottobanco/`; "Your query never leaves the device" vale per la scelta dei seed, ma con ToG il testo va nel prompt (la tabella sopra lo dice); "After the first launch … the search … work offline" vale per la ricerca per gusto solo dopo il primo download del modello.
  - Dopo la chiusura, su richiesta dell'autore (2026-12-04): corretti nel README i quattro rilievi MINORE.
  - Esito: fatto.

## T53 · Via WebLLM dal progetto [fatto]

Tipo: fetta verticale
Fonte: D14 (WebLLM, Impostazioni), D35; Architettura (Cosa esce dal dispositivo); esito di T31-A3 (3 dicembre)
Dipende da: T31
Codice esistente toccato: `web/src/core/llm.ts`, `web/src/screens/settings.ts`, `web/src/screens/onboarding.ts`, `web/src/screens/counter.ts`, `web/src/screens/states.ts`, `web/src/app/state.ts`, `web/src/app/shell.ts`, `web/src/check/webllmCheck.ts`, `web/src/check/webllmCheckPage.ts`, `web/webllm-check.html`, `web/vite.config.ts`, `web/package.json`
Esecutore: claude
Obiettivo: L'app offre solo i provider che funzionano (OpenRouter, Ollama, endpoint compatibile, nessuno); WebLLM, la sua pagina di prova e la dipendenza spariscono, e chi l'aveva scelto non resta bloccato.
Accettazione:

- T53-A1 — Dati Impostazioni e onboarding, quando l'utente sceglie il servizio LLM, allora vede OpenRouter, Ollama, "Custom endpoint" e "nessuno", e WebLLM non c'è.
- T53-A2 — Dato un browser con `webllm` salvato come provider, quando si apre l'app, allora il provider vale "nessuno", Pixie gira con la spiegazione a template e la chiave salvata degli altri provider resta.
- T53-A3 — Data la build dell'app, quando si guarda cosa contiene, allora non c'è più la pagina `webllm-check.html` né un chunk di `@mlc-ai/web-llm`, e la dipendenza non è più in `package.json`.
  Fuori scope: Ollama e gli altri provider, che restano come sono.
  Registro:
  - base: 483be6f
  - caratterizzazione: il comportamento che T53 non deve cambiare (provider OpenRouter, Ollama ed endpoint compatibile, consenso, impostazioni salvate) è fissato dai test congelati di T29, T30, T32 (`llm*.test.ts`, `consent.test.ts`, `privacyState.test.ts`, `settingsProviders.test.ts`); nessun test in più.
  - test congelati: 4d23d6f — web/src/core/noWebllm.test.ts (interfaccia: `PROVIDERS` di `settings.ts` e `ONBOARDING_LLM_OPTIONS` di `onboarding.ts` con id `openrouter, ollama, openai-compatible, none`; A3 verificato sui sorgenti: `package.json`, `vite.config.ts`, `webllm-check.html`, nessun `webllm` in `web/src` fuori dai test; anche `web/src/workers/eval.worker.ts` cita `webllm` e va ripulito).
  - Fermo prima dell'implementazione per la deviazione D18 (test vecchi che verificano WebLLM): serve la decisione dell'autore. Scelte: accettare la proposta di D18 / indicare un'altra correzione dei test / rimandare T53.
  - D18 accettata dall'autore (2026-12-03): test vecchi aggiornati; si riprende dal passo 4 (implementazione).
  - esecutore: claude. `llm.ts` senza provider `webllm` né motore locale (un `webllm` salvato si legge come `none` perché non è più tra i provider validi); Impostazioni e onboarding con quattro scelte OpenRouter, Ollama, Custom endpoint e "nessuno" (`sb-choice--4`); nell'onboarding "Custom endpoint" chiede URL e chiave facoltativa, il modello si imposta poi nelle Impostazioni; tolti `webllm-check.html`, `check/webllmCheck*.ts`, l'input in `vite.config.ts` e la dipendenza `@mlc-ai/web-llm` (anche da `package-lock.json`); ripulito anche `eval.worker.ts`. Suite verde: vitest 556, build ok (in `dist` niente pagina né chunk di WebLLM), pytest 166.
  - sha finale (codice): ce79d46
  - review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: nell'onboarding "Custom endpoint" si può finire senza URL (le chiamate falliscono con "Set the endpoint URL first" e l'indicatore dice comunque "LLM on") e senza modello (molti endpoint rifiutano un modello vuoto finché non lo si imposta nelle Impostazioni); l'assenza di WebLLM nel `dist` è verificata a mano, non da un test.

## T54 · Grafo del solo cammino della raccomandazione [fatto]

Tipo: fetta verticale
Fonte: Fondamenta comuni › Visualizzazione; D22 (Dopo il run, Layout, Cosa si toglie, Stile), D31, D36; decisione dell'autore del 3 dicembre
Dipende da: T23, T24, T38
Codice esistente toccato: `web/src/screens/run.ts`, `web/src/lib/graph-sigma.ts`, `web/src/lib/graph-state.ts`, `web/src/lib/graph-style.ts`, `web/src/core/neighborhood.ts`, `web/src/workers/algo.worker.ts`, `web/src/app/runController.ts`
Esecutore: agy
Obiettivo: A run finito il grafo è piccolo e leggibile: mostra solo il cammino che porta dalla raccomandazione selezionata ai libri di partenza, ordinato da sinistra a destra, e nient'altro.
Accettazione:

- T54-A1 — Dato un run Pixie finito, quando il grafo compare, allora è selezionata la prima raccomandazione e il grafo contiene solo i nodi e gli archi dei suoi cammini (seed, autori, subject o liste, eventuali libri intermedi e il libro consigliato), senza altri libri, ponti o rami potati.
- T54-A2 — Dato il grafo di una raccomandazione, quando lo si guarda, allora i nodi sono in colonne da sinistra a destra nell'ordine del cammino (seed a sinistra, consiglio a destra) e le posizioni sono le stesse rifacendo lo stesso run.
- T54-A3 — Dato un run finito, quando l'utente seleziona un'altra raccomandazione, allora il grafo mostra solo i cammini di quella; quando seleziona un'affermazione citata, allora il suo ponte si evidenzia insieme alla frase.
- T54-A4 — Dato un run ToG finito, quando il grafo compare, allora segue le stesse regole di Pixie, e il pannello dei passi (frontiera, scelte, potature, query) resta visibile in testo.
  Fuori scope: animazione di caricamento (T55); grafo del confronto (T43, vedi Q4).
  Registro:
  - base: 9dc9cb4
  - caratterizzazione: le parti di `run.ts` che T54 non deve cambiare (lista dei consigli, spiegazioni, giudizi, pannello dei passi di ToG) sono fissate dai test congelati di T38, T42 (`togNotebook.test.ts`, `togSteps.test.ts`, `feedback.test.ts`) e da `graph-sigma.test.ts` (montaggio, zoom, nessun ricalcolo del layout); nessun test in più. I moduli `core/neighborhood.ts` e `core/vizEvents.ts` restano con i loro test congelati di T23 e T24: T54 smette solo di usarli nell'app.
  - test congelati: 3ec095f — web/src/lib/graph-path.test.ts (interfaccia: `pathGraphState(rec, { seeds, claim, label })` in `web/src/lib/graph-path.ts`; colonna = posizione nel cammino, la più piccola se il nodo compare più volte; il consiglio sempre nell'ultima colonna). Una fixture incoerente (cammino che non finiva nel libro consigliato) è stata corretta dall'agente dei test prima del congelamento.
  - agy: tentativo 1 avviato
  - agy: conversation b0997988-ed78-4f4d-926c-1b5b7a65f965, status SUCCESS, esito BLOCCATO (12 minuti). Motivo fondato ma esterno a T54: i test rossi di T53 (`noWebllm.test.ts`, congelati in 4d23d6f mentre T53 aspetta D18) rendono rossa la suite e il typecheck. Il lavoro di T54 è completo; verifica del master: HEAD invariato, solo file di produzione, test congelati intatti, nessun commento; escluso `noWebllm.test.ts`, vitest 576 verdi, typecheck con il solo errore di `noWebllm.test.ts`, vite build ok, pytest 166.
  - esecutore: agy (tentativi 1)
  - sha finale (codice): ac26834
  - review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE (suite verificata escludendo `noWebllm.test.ts` di T53).
  - MINORE: `MAX_GRAPH_BOOKS = 300` ora è sia in `graph-sigma.ts` sia in `core/neighborhood.ts` (che resta per i test di T23/T24); cliccare la raccomandazione già selezionata la deseleziona e svuota il grafo (comportamento di prima); il collegamento con la schermata (prima raccomandazione selezionata, cambio di selezione, clic su un'affermazione) non ha test automatici, va guardato nella prova a mano. `neighborhood.ts`, `vizEvents.ts` e `buildGraphState` non sono più usati dall'app: toglierli vuol dire cancellare test congelati di T23 e T24, decisione dell'autore.
  - In attesa: non può andare `fatto` finché la suite non è verde. È rossa solo per `web/src/core/noWebllm.test.ts`, i test congelati di T53 (4d23d6f), che aspettano la decisione su D18. Errore del master: quei test sono stati committati prima di sapere che T53 si sarebbe fermato. Appena la suite è verde (D18 decisa, oppure revert di 4d23d6f), T54 si chiude senza altro lavoro.
  - Suite verde dopo D18 e T53 (ce79d46): vitest 556, build ok, pytest 166. Esito: fatto.

## T55 · Animazione di caricamento al posto dell'esplorazione [fatto]

Tipo: fetta verticale
Fonte: Fondamenta comuni › Visualizzazione; D22 (Durante il run); decisione dell'autore del 3 dicembre
Dipende da: T54
Codice esistente toccato: `web/src/screens/run.ts`, `web/src/styles/`
Esecutore: agy
Obiettivo: Mentre l'algoritmo lavora l'utente vede l'animazione dell'autore al posto del grafo; quando il run finisce l'animazione sparisce e compare il grafo del cammino.
Accettazione:

- T55-A1 — Dato un run in corso, quando si guarda l'area del grafo, allora gira il video di caricamento, muto, in loop e senza controlli, servito dall'app senza richieste verso altri siti.
- T55-A2 — Dato il video in corso, quando il run finisce, allora il video sparisce e compare il grafo della prima raccomandazione (T54); se il run fallisce o si annulla, il video sparisce e si vede il messaggio di errore o di annullamento.
- T55-A3 — Data la scelta "entrambi", quando finisce Pixie ma ToG lavora ancora, allora il run mostrato decide: il grafo di Pixie compare appena Pixie finisce, mentre la scheda di ToG mostra il video finché ToG non finisce.
- T55-A4 — Dato Chrome con la riduzione del movimento attiva, quando un run è in corso, allora al posto del video si vede un fotogramma fermo.
  Fuori scope: produzione del video; il file lo fornisce l'autore (`gemini_generated_video_7d18f2ec.mp4`, 3 MB) e il master lo copia in `web/public/` nel preflight.
  Registro:
  - base: 21fb773
  - preflight: video dell'autore (`gemini_generated_video_7d18f2ec.mp4`, 3,0 MB) copiato in `web/public/media/loading.mp4`.
  - caratterizzazione: la schermata di attesa e il passaggio al risultato sono fissati da `graph-path.test.ts` (T54) e dai test del pannello dei passi di ToG (T38); nessun test in più. L'app non ha un comando per annullare un run: "si annulla" in A2 vale per i run che finiscono con errore.
  - test congelati: 9bf5362 — web/src/screens/runLoading.test.ts (interfaccia: `LOADING_VIDEO_PATH`, `loadingAreaHTML({ state, reducedMotion, base })`, `showsLoading` in `web/src/screens/runLoading.ts`); validati dal master con un'implementazione usa e getta.
  - agy: tentativo 1 avviato
  - agy: conversation b7da1c36-64c7-47bc-8c85-26b6d3d02fdc, status SUCCESS, esito FATTO (4 minuti). Verifica del master: HEAD invariato, solo file di produzione, test congelati intatti, nessun commento, suite verde (vitest 588, build ok con `media/loading.mp4` nel `dist`, pytest 166).
  - esecutore: agy (tentativi 1)
  - sha finale (codice): 9de7bd6
  - review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: la schermata di attesa riscrive tutto il markup quando arriva il run partner di "entrambi" o quando il run fallisce, quindi il video riparte una volta; in `mountRun` la chiamata a `showsLoading` è ridondante e `mountRunEmpty` in fondo non si raggiunge; il cablaggio in `run.ts` (video nell'area, errore, riduzione del movimento) non ha test automatici. Consigliata una prova a mano in Chrome con la riduzione del movimento attiva (fotogramma fermo).

## T56 · Libri suggeriti all'onboarding [fatto]

Tipo: fetta verticale
Fonte: Memoria delle sessioni (punto 1, onboarding); D40; decisione dell'autore del 3 dicembre
Dipende da: T17
Codice esistente toccato: `web/src/screens/onboarding.ts`, `web/src/core/labels.ts`, `web/src/workers/algo.worker.ts` o `web/src/core/relateService.ts` (dove si calcolano i suggerimenti)
Esecutore: agy
Obiettivo: Nel primo passo dell'onboarding l'utente, o un giudice di fretta, trova sotto la ricerca i libri più collegati del catalogo e ne sceglie tre con tre clic, senza doverli ricordare.
Accettazione:

- T56-A1 — Dato il primo passo dell'onboarding con il campo di ricerca vuoto, quando si apre, allora sotto la ricerca compaiono i 10 libri con più collegamenti nel catalogo, dal più collegato, con copertina, titolo e autore.
- T56-A2 — Dati i suggerimenti, quando l'utente ne clicca uno, allora il libro entra tra quelli scelti, come un risultato di ricerca e sparisce dai suggerimenti; con tre clic il pulsante "Next" si abilita.
- T56-A3 — Dato del testo nella ricerca, quando arrivano i risultati, allora si vedono come prima e i suggerimenti restano sotto; cancellando il testo restano solo i suggerimenti.
- T56-A4 — Data la rete staccata dopo il primo avvio, quando si apre il primo passo, allora i suggerimenti compaiono lo stesso.
  Fuori scope: suggerimenti nella ricerca "dai miei libri" e nella Libreria.
  Registro:
  - base: c49d2a4
  - caratterizzazione: la ricerca dell'onboarding e la scelta dei libri sono fissate dai test esistenti di T14 e T17 (`labels`, `userState`, `noWebllm`); nessun test in più.
  - test congelati: 0f8cb63 — web/src/core/suggestions.test.ts (interfaccia: `topConnectedWorks(query, limit)` con una query sullo store, `visibleSuggestions`, `canContinue` in `web/src/core/suggestions.ts`); validati dal master con un'implementazione usa e getta.
  - agy: tentativo 1 avviato
  - agy: conversation 6a72df51-cd86-4886-ad8f-384041d95c73, status SUCCESS, esito FATTO (8 minuti). Verifica del master: HEAD invariato, solo file di produzione, test congelati intatti, nessun commento, suite verde (vitest 597, build ok, pytest 166).
  - esecutore: agy (tentativi 1)
  - review: conformità OK (2 MINORE); correttezza con 1 IMPORTANTE: se il catalogo non è ancora pronto all'apertura dell'onboarding i suggerimenti non vengono più richiesti. Costo della query sul catalogo reale misurato dal revisore: 410 ms, una volta all'apertura. Giro di fix ad Antigravity.
  - agy: tentativo 2 avviato (giro di fix)
  - agy: conversation 6a72df51-cd86-4886-ad8f-384041d95c73, status SUCCESS, esito FATTO (16 minuti). Verifica del master: solo `onboarding.ts`, test congelati intatti, nessun commento, suite verde (vitest 597, build ok, pytest 166). Se il catalogo non è pronto i suggerimenti si caricano con `onCatalogueChange` quando lo diventa; se la query fallisce, un nuovo tentativo.
  - verifica del fix: correttezza OK, conformità OK; rilievo chiuso, nessun rilievo nuovo.
  - sha finale (codice): de550b1
  - MINORE: il cablaggio nella schermata (suggerimenti sotto i risultati, attesa del catalogo, nuovo tentativo) non ha test automatici; il `catch` dei suggerimenti non segnala gli errori; il listener `hashchange` resta registrato se la schermata viene sostituita senza cambio di hash (effetto trascurabile); il diff toglie il commento di testa di `onboarding.ts`. Consigliata una prova a mano in Chrome: tre clic sui suggerimenti, testo nella ricerca e poi cancellato, prova offline.

## T57 · Giudizi coerenti e "Not for me" annullabile [fatto]

Tipo: fetta verticale
Fonte: Memoria delle sessioni (schema, Ciclo dei seed punto 3); D13 (Valori); rilievo MINORE di T42; nota dell'autore in `passisuccessivi` (punto 3)
Dipende da: T42
Codice esistente toccato: `web/src/core/userStore.ts`, `web/src/app/userState.ts`, `web/src/screens/run.ts`
Esecutore: claude
Obiettivo: Un consiglio ha un solo giudizio alla volta: dopo "I like it" non si può più premere "Not for me", e un "Not for me" dato per sbaglio si annulla senza cancellare la storia dei giudizi.
Accettazione:

- T57-A1 — Dato un consiglio con "I like it", quando lo si guarda, allora il libro risulta in libreria e "Not for me" non c'è più; il libro non finisce tra gli esclusi.
- T57-A2 — Dato un consiglio con "Not for me", quando l'utente preme "Undo", allora nello store resta l'arco `FEEDBACK` del "non mi piace" e se ne aggiunge uno con `value: "undo"`; il libro non è più tra gli esclusi delle sessioni seguenti né tra i "dislikes" della memoria di ToG, e il consiglio mostra di nuovo "I like it" e "Not for me".
- T57-A3 — Dato un consiglio con "Not for me" annullato, quando l'utente preme di nuovo "Not for me", allora conta l'ultimo giudizio: il libro torna tra gli esclusi, anche dopo un ricaricamento.
  Fuori scope: annullare un "mi piace" (il libro si toglie già dalla Libreria); cambiare pesi o seed.
  Registro:
  - base: 837f1c5
  - caratterizzazione: il comportamento dei giudizi che T57 non deve cambiare (mi piace in libreria, non mi piace in exclude, storico, memoria, sessione in corso invariata) è fissato dai test congelati di T42, T46, T47 (`web/src/core/feedback.test.ts`, `profileEvidence.test.ts`, `togMemory.test.ts`); nessun test in più.
  - test congelati: aa777d9 — web/src/core/feedbackUndo.test.ts, web/src/screens/feedbackActions.test.ts (interfaccia: `FeedbackValue` con `undo`; `giveFeedback(recId, key, "undo")`; `feedbackActions({ liked, excluded })` in `web/src/screens/feedbackActions.ts` con `like`, `in-library`, `exclude`, `undo`). Il markup di `run.ts` non ha test (niente DOM): usa `feedbackActions`.
  - esecutore: claude. Lo store legge tutti i `FEEDBACK` dell'utente e tiene per ogni `Rec` quello con l'`at` più recente (in TypeScript, senza sottoquery Cypher); esclusi e "dislikes" della memoria vengono da lì. `ADD_FEEDBACK` aggiorna sempre `at` (prima solo alla creazione). Dopo "Undo" lo stato rilegge gli esclusi dallo store. Nella schermata del run: dopo "mi piace" solo "In your library"; dopo "non mi piace" il testo di prima e il pulsante "Undo". Suite verde: vitest 611, build ok, pytest 166.
  - sha finale (codice): 3192854
  - review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: se due giudizi sullo stesso `Rec` avessero lo stesso `at` al millisecondo, vince quello letto per primo (ordine non definito); dopo "Undo" lo stato rilegge tutto l'utente con `load()` solo per ricalcolare gli esclusi; il file nuovo `feedbackActions.ts` non era tra quelli elencati nel ticket (lo chiedono i test). Da provare a mano in Chrome: "Not for me", "Undo", di nuovo "Not for me", ricaricamento.
  - Esito: fatto.

## T58 · Ritirare il consenso dalle Impostazioni [fatto]

Tipo: fetta verticale
Fonte: D35 (Consenso); Architettura › Cosa esce dal dispositivo; rilievo MINORE di T32
Dipende da: T32
Codice esistente toccato: `web/src/screens/settings.ts`, `web/src/app/state.ts`
Esecutore: claude
Obiettivo: Il dialog del bancone dice "You can change your mind in Settings › Privacy": in quella sezione l'utente vede il consenso dato e lo ritira con un clic.
Accettazione:

- T58-A1 — Dato un consenso salvato per il provider attuale, quando si apre Impostazioni › Privacy, allora la sezione dice a quale servizio e in che data è stato dato e offre un pulsante "Withdraw consent".
- T58-A2 — Dato il pulsante, quando l'utente lo preme, allora `sottobanco.consent` sparisce da localStorage e dallo stato, e il prossimo run che chiama un LLM remoto riapre il dialog.
- T58-A3 — Dato nessun consenso salvato, oppure un provider che non è remoto, quando si apre la sezione, allora il pulsante non c'è.
  Fuori scope: un consenso per ogni URL di endpoint (D35 lo lega al provider).
  Registro:
  - base: c15dbb8
  - caratterizzazione: regola del consenso e dialog fissati dai test congelati di T32 e T29 (`consent.test.ts`, `consentNote.test.ts`, `privacyState.test.ts`, `settings.test.ts`); nessun test in più.
  - test congelati: 1e72ae7 — web/src/screens/consentWithdraw.test.ts (interfaccia: `withdrawConsentView(consent, settings)` in `settings.ts`, `{ text, button: "Withdraw consent" }` oppure `null`). Il clic sul pulsante non ha test (niente DOM).
  - esecutore: claude. In Impostazioni › Privacy, sotto la tabella, la riga "You allowed sending text to <servizio> on <data>. Withdraw it and I will ask again before the next call." con il pulsante, che chiama `forgetConsent()` e ridisegna la sezione. Nessuna modifica a `state.ts` (bastava `forgetConsent`). Suite verde: vitest 617, build ok, pytest 166.
  - sha finale (codice): d30fd47
  - review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: due import separati da `core/llm` in `settings.ts`; dopo "Withdraw consent" la sezione si ridisegna senza un messaggio di conferma e il focus da tastiera torna in cima alla pagina.
  - Esito: fatto.

## T59 · Endpoint personalizzato completo nell'onboarding [fatto]

Tipo: fetta verticale
Fonte: D14 (Impostazioni), D35 (Nomi); rilievo MINORE di T53
Dipende da: T53
Codice esistente toccato: `web/src/screens/onboarding.ts`
Esecutore: claude
Obiettivo: Chi sceglie "Custom endpoint" all'onboarding non può partire con una configurazione che fallirà alla prima chiamata.
Accettazione:

- T59-A1 — Dato l'ultimo passo dell'onboarding con "Custom endpoint", quando l'URL è vuoto o non inizia con `http://` o `https://`, allora "Start" è disabilitato e un testo dice cosa manca.
- T59-A2 — Dato "Custom endpoint", quando si guarda il passo, allora oltre a URL e chiave c'è il campo del modello (facoltativo), e quello che l'utente scrive finisce nelle impostazioni salvate.
- T59-A3 — Dati OpenRouter, Ollama o "nessuno", quando si arriva all'ultimo passo, allora "Start" funziona come prima.
  Fuori scope: il test di connessione nell'onboarding (resta nelle Impostazioni).
  Registro:
  - base: ea4e06d
  - caratterizzazione: scelte dei provider e impostazioni salvate fissate dai test congelati di T29, T53 (`noWebllm.test.ts`, `settingsProviders.test.ts`, `switchProvider.test.ts`); nessun test in più.
  - test congelati: f68b2f4 — web/src/screens/onboardingEndpoint.test.ts (interfaccia: `onboardingStartState(provider, { url, key, model })` → `{ enabled, hint }` e `buildOnboardingLlmSettings(provider, fields)` in `onboarding.ts`; campo `#onb-model` nel sorgente). Il cablaggio nel DOM non ha test.
  - esecutore: claude. I campi del passo 4 tengono i valori in memoria (cambiare provider non li perde); "Start" si abilita e il testo accanto ("Write the endpoint URL to start." / "The endpoint URL must start with http:// or https://.") si aggiorna mentre si scrive, senza ridisegnare; `finish()` salva con `buildOnboardingLlmSettings`. La descrizione di "Custom endpoint" ora dice "…with the model you name." Suite verde: vitest 633, build ok, pytest 166.
  - review: correttezza e conformità con lo stesso IMPORTANTE: la chiave scritta per OpenRouter restava nel campo passando a "Custom endpoint" e poteva essere salvata come chiave dell'endpoint, cioè mandata a un server di terzi. Corretto in fix(T59) (77f1360): la chiave si azzera quando si cambia provider. Verifica: correttezza OK, conformità OK; rilievo chiuso, nessun rilievo nuovo.
  - sha finale (codice): 77f1360
  - MINORE: `^https?://` accetta anche `https://` senza host; il test del campo del modello cerca solo la stringa `onb-model` nel sorgente; tornando al provider di prima la chiave va riscritta. Da provare a mano in Chrome: onboarding con "Custom endpoint", URL vuoto, sbagliato e giusto.
  - Esito: fatto.

## T60 · Il grafo del run si chiude quando si lascia la schermata [fatto]

Tipo: fetta verticale
Fonte: D36 (Ciclo di vita); rilievi MINORE di T23 e T55
Dipende da: T54, T55
Codice esistente toccato: `web/src/screens/run.ts`
Esecutore: claude
Obiettivo: Una demo lunga non accumula contesti WebGL: uscendo dalla schermata di un run il suo grafo sigma si distrugge sempre.
Accettazione:

- T60-A1 — Data la schermata di un run con il grafo, quando l'utente va su un'altra schermata (barra laterale, storico, nuova sessione), allora il renderer del grafo viene distrutto.
- T60-A2 — Dato un risultato che arriva dopo che l'utente ha lasciato la schermata, quando arriva, allora non si crea nessun grafo nuovo.
- T60-A3 — Dati venti passaggi tra un run e un'altra schermata, quando si torna al run, allora c'è un solo renderer attivo e il grafo si vede.
  Fuori scope: la schermata del confronto, che distrugge già il grafo all'uscita.
  Registro:
  - base: 523e1ec
  - caratterizzazione: montaggio, aggiornamento e distruzione del grafo sono fissati da `graph-sigma.test.ts`; schermata d'attesa e grafo del cammino da `runLoading.test.ts` e `graph-path.test.ts` (T54, T55); nessun test in più.
  - test congelati: 13c561c — web/src/screens/runGraph.test.ts (interfaccia: `createRunGraph({ mountGraph, findCanvas, onLeave })` in `web/src/screens/runGraph.ts`, con `show`, `resetView`, `destroy`, `zoom`). Il collegamento a `hashchange` in `run.ts` non ha test (niente DOM).
  - esecutore: claude. La logica di `runGraph` di `run.ts` è passata in `runGraph.ts`; alla creazione ascolta l'uscita dalla schermata (`hashchange` in `run.ts`), che distrugge il renderer e toglie l'ascolto; dopo l'uscita `show` non monta più nulla. Suite verde: vitest 638, build ok, pytest 166.
  - sha finale (codice): c4d199d
  - review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: in `runGraph.ts` `close` usa `stopListening` dichiarato dopo (funziona perché l'uscita arriva sempre dopo la creazione); l'ascolto di `hashchange` sta nella schermata e non nel router. Da provare a mano in Chrome: una ventina di passaggi tra un run e altre schermate, senza l'avviso "Too many active WebGL contexts" nella console.
  - Esito: fatto.

## T61 · Avviso quando un run non si salva [fatto]

Tipo: fetta verticale
Fonte: Memoria delle sessioni (Scrittura di un run); D13; rilievo MINORE di T40
Dipende da: T40, T42
Codice esistente toccato: `web/src/app/runController.ts`, `web/src/screens/run.ts`
Esecutore: claude
Obiettivo: Se la scrittura di un run nello store fallisce, l'utente lo sa invece di scoprirlo dopo nello storico o premendo "I like it".
Accettazione:

- T61-A1 — Dato un run la cui scrittura fallisce, quando la schermata del run è aperta, allora compare un avviso: il run non è stato salvato, non sarà nello storico e i giudizi non si possono registrare.
- T61-A2 — Dato un run salvato bene, quando si guarda la schermata, allora l'avviso non c'è.
- T61-A3 — Dato un run non salvato, quando l'utente lo guarda, allora "I like it" e "Not for me" non ci sono.
  Fuori scope: un nuovo tentativo automatico di scrittura.
  Registro:
  - base: ed4eb5d
  - caratterizzazione: scrittura dei run e giudizi fissati dai test congelati di T40, T42, T57 (`runWriter.test.ts`, `feedback.test.ts`, `feedbackUndo.test.ts`, `feedbackActions.test.ts`); nessun test in più.
  - test congelati: 13b5cfb — web/src/app/runSaveStatus.test.ts (interfaccia: `trackRunSave`, `getRunSaveStatus`, `saveWarningText`, `judgementActionsForRun` in `web/src/app/runSaveStatus.ts`). Il collegamento in `runController.ts` e `run.ts` non ha test (niente DOM).
  - esecutore: claude. `saveRun` registra l'esito con `trackRunSave` (salvato o fallito, con il `console.warn` di prima); la schermata del risultato legge l'esito del run mostrato (anche il Pixie di ripiego di ToG) e, se è fallito, mostra in cima alla lista l'avviso "This run was not saved on this device: it won't appear in your history, and feedback on these books can't be recorded." e nessun pulsante di giudizio. Suite verde: vitest 645, build ok, pytest 166.
  - sha finale (codice): 072424e
  - review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - MINORE: avviso e pulsanti in `run.ts` senza test di rendering (niente DOM); con un ToG vuoto e il Pixie di ripiego mostrato, conta solo il salvataggio del Pixie: se fallisce solo la scrittura del ToG vuoto (che non ha consigli da giudicare) l'avviso non compare, ma quel run manca nello storico.
  - Esito: fatto.

## T62 · Memoria del libraio e taccuino di ToG più compatto [fatto]

Tipo: fetta verticale
Fonte: Memoria delle sessioni (A cosa serve › Memoria dell'agente); Fondamenta comuni › Visualizzazione (pannello dei passi di ToG); D22; decisione dell'autore del 4 dicembre
Dipende da: T47, T38, T57
Codice esistente toccato: `web/src/screens/togNotebook.ts`, `web/src/screens/run.ts`, `web/src/app/runController.ts`, `web/src/styles/`
Esecutore: claude
Obiettivo: Nella schermata di un run ToG si vede cosa ricorda il libraio delle sessioni passate e come lo usa, e "The bookseller's notebook" mostra per ogni passo solo l'essenziale, con il resto in una finestra a richiesta.
Accettazione:

- T62-A1 — Dato un run ToG con una memoria non vuota, quando si apre "The bookseller's notebook", allora prima dei passi c'è un riquadro "The bookseller remembers…" con il riassunto usato in quel run (libri piaciuti, libri scartati, subject ricorrenti), lo stesso testo che è entrato nei prompt.
- T62-A2 — Dato un run ToG senza giudizi passati (memoria vuota), quando si apre il taccuino, allora il riquadro c'è e dice che il libraio non ricorda ancora niente e che i "mi piace" e "non mi piace" daranno la memoria.
- T62-A3 — Dato il riquadro della memoria, quando l'utente preme il pulsante info, allora una spiegazione dice che la memoria è un riassunto delle sessioni passate costruito senza LLM e che ToG la usa in due punti: nella potatura dei ponti a ogni salto e nel ranking finale.
- T62-A4 — Dato un passo di ToG, quando lo si guarda, allora mostra solo "Step n" e i libri scelti, più un pulsante per il resto.
- T62-A5 — Dato il pulsante di un passo, quando l'utente lo preme, allora si apre una finestra con il resto del passo: frontiera, ponti scelti, elementi messi da parte e query Cypher eseguite; la finestra si chiude con un pulsante e con Esc.
- T62-A6 — Dato un run Pixie, quando si apre la schermata, allora il riquadro della memoria non c'è.
  Fuori scope: mostrare la memoria dei run riaperti dopo un ricaricamento (la pagina del run è vuota, T48); cambiare come si costruisce il riassunto (T47) o come ToG lo usa.
  Registro:
  - base: 477ef7f
  - caratterizzazione: ef94751 — web/src/screens/togNotebookKeep.test.ts
  - test congelati: 5cf59a4 — web/src/screens/togNotebookMemory.test.ts
  - esecutore: claude
  - sha finale (codice): 4c3a605
  - review: correttezza OK, conformità OK; nessun BLOCCANTE o IMPORTANTE, niente giro di fix.
  - MINORE: la memoria dei run ToG resta in una mappa per tutta la sessione; `activeStep` e `sb-step--active` ora evidenziano sempre l'ultimo passo (il passo non si apre più cliccandolo); mentre la memoria si sta ancora leggendo, o per un run ToG senza memoria registrata, il riquadro dice per un attimo "doesn't remember anything yet"; quando arriva un nuovo passo con una finestra aperta, la finestra si ridisegna e torna in cima; il passaggio della memoria nel controller (`getTogMemory`) non ha test automatici.
  - Da guardare a mano in Chrome: le finestre dei passi e dell'info si aprono con i pulsanti e si chiudono con "Close" ed Esc.
  - Esito: fatto.


## T63 · Importare un export nell'app   [fatto]

Tipo: fetta verticale
Fonte: D41; Memoria delle sessioni; D13 (esporta, dimentica); D24 (ricollegamento per chiave)
Dipende da: T45, T46
Codice esistente toccato: `web/src/core/userStore.ts`, `web/src/core/protocol.ts`, `web/src/core/relateService.ts`, `web/src/screens/profile.ts`, `web/src/types.ts`
Esecutore: claude
Obiettivo: Dal Profilo, con il pulsante "Import my data" accanto a "Export my data", l'utente carica un file esportato da Sottobanco e ritrova sessioni, run, prove, passi di ToG e giudizi nello storico, nel confronto e nel profilo, sullo stesso dispositivo o su un altro.
Accettazione:

- T63-A1 — Dato un file `sottobanco-export-v1` della stessa versione del catalogo, quando l'utente lo importa dal Profilo, allora lo storico mostra le sue sessioni, il confronto le legge da Relate e il profilo conta i suoi giudizi, come se le sessioni fossero state fatte qui.
- T63-A2 — Dato lo stesso file importato due volte, quando si guarda lo storico, allora ogni sessione, run, raccomandazione e giudizio compare una volta sola.
- T63-A3 — Dato un file che non è un export di Sottobanco (JSON non valido, `format` diverso, campi mancanti), quando l'utente lo importa, allora l'app dice che il file non è valido e lo store non cambia.
- T63-A4 — Dato un export di un'altra versione del catalogo, quando l'utente lo importa, allora le sessioni entrano lo stesso, gli archi verso libri e nodi B si ricreano per chiave solo dove esistono ancora (come nel reimport, D24) e l'app dice quanti libri non ha trovato.
- T63-A5 — Dato un import riuscito, quando l'utente preme "Forget everything", allora anche i dati importati spariscono.
  Fuori scope: importare preferenze e libreria in sostituzione di quelle presenti (vedi Q5); riaprire la pagina di un run importato (T65); file di altri servizi (scartato, vedi Considerati e scartati).
  Registro:
  - base: f613078
  - caratterizzazione: nessun test nuovo; export, "Forget everything", reimport e storico sono già fissati da `relateReimport.test.ts`, `relateForget.test.ts`, `history.test.ts`, `userStore.test.ts`.
  - test congelati: c6021f7 — `web/src/core/relateImportUser.test.ts`
  - esecutore: claude
  - feat: 5e9a8e6. File: nuovi `web/src/core/relateImportUser.ts` (validazione e import) e `web/src/app/importData.ts` (messaggi per l'utente); toccati `relateService.ts`, `protocol.ts`, `relateClient.ts` (priorità della richiesta `importUser`), `screens/profile.ts`. `userStore.ts` e `types.ts`, elencati nel ticket, non sono serviti. Il file reale `demo/demo-session.json` passa la validazione (8 sessioni).
  - Review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - Rilievi MINORE (non corretti): (1) `score` e `duration_ms` non sono validati: un file scritto a mano senza questi campi salva NaN; (2) un errore a metà import lascia un import parziale, che un secondo import completa senza doppioni; (3) `FEEDBACK.value` non è limitato a like/dislike/undo; (4) se l'import riesce ma il ricaricamento del profilo fallisce, il messaggio dice "could not be imported"; (5) aggiornato il commento di intestazione già esistente di `profile.ts`.
  - Da guardare a mano in Chrome: "Import my data" accanto a "Export my data" apre la scelta del file e mostra l'esito.

## T64 · Sessioni demo con un clic   [fatto]

Tipo: fetta verticale
Fonte: D42; D17 (sessioni demo)
Dipende da: T63
Codice esistente toccato: `web/src/screens/history.ts`, `web/src/screens/profile.ts`, `web/public/data/` (copia di `demo/demo-session.json`)
Esecutore: agy
Obiettivo: Chi apre la demo senza una chiave LLM vede subito le 8 sessioni registrate, con i run di ToG, i loro passi e il confronto con Pixie, premendo un pulsante.
Accettazione:

- T64-A1 — Dato uno storico vuoto, quando l'utente lo apre, allora oltre a "Go to the counter" c'è un pulsante "Load demo sessions" con una riga che spiega che sono sessioni registrate dagli autori, ToG compreso.
- T64-A2 — Dato il pulsante, quando l'utente lo preme, allora l'app carica il file demo servito con l'app (nessuna richiesta a servizi esterni) con lo stesso import di T63, e lo storico mostra le 8 sessioni, 5 delle quali con un run ToG.
- T64-A3 — Date le sessioni demo già caricate, quando l'utente preme di nuovo il pulsante (dal Profilo), allora non compaiono doppioni.
- T64-A4 — Dato un caricamento fallito (file non raggiungibile, offline al primo avvio), quando l'utente preme il pulsante, allora vede un messaggio con "Try again" e lo storico resta com'era.
  Fuori scope: aggiornare il file demo; contrassegnare le sessioni demo come diverse dalle proprie (vedi Q6).
  Registro:
  - base: 9e12c01
  - caratterizzazione: nessun test nuovo; lo storico con sessioni è già fissato da `web/src/core/history.test.ts`.
  - test congelati: 5983176 — `web/src/app/demoSessions.test.ts`
  - agy: tentativo 1 avviato
  - agy: conversation 600bb67c-c741-4a96-b2c3-80f2544b99c0, status SUCCESS, esito FATTO
  - verifica: HEAD invariato, solo file di produzione e la copia `web/public/data/demo-session.json` (identica a `demo/demo-session.json`), test congelati intatti, nessun commento, suite verde (698 vitest, build, 183 pytest).
  - esecutore: agy (tentativi 1)
  - feat: 9c77186. File: nuovo `web/src/app/demoSessions.ts`, copia `web/public/data/demo-session.json`, toccati `screens/history.ts` e `screens/profile.ts`.
  - Review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - Rilievi MINORE (non corretti): (1) nello storico vuoto, mentre carica, "Loading demo sessions…" compare due volte (riga di stato e pulsante); (2) se il caricamento fallisce, il messaggio con "Try again" sta sopra il riquadro vuoto e il pulsante resta anche dentro il riquadro; (3) se l'import riesce ma il ricaricamento dello stato fallisce, l'errore appare come errore di caricamento (come il MINORE 4 di T63). Il rilievo sulle righe di Registro finite sotto T7 è corretto.
  - Nota: caricare le demo prima dell'onboarding crea l'utente con la libreria demo e senza lingue, quindi l'app lo considera già "onboarded" (conseguenza di D41: libreria aggiunta, preferenze del file ignorate).
  - Da guardare a mano in Chrome: "Load demo sessions" nello storico vuoto e nel Profilo, e il messaggio con "Try again" offline.
  - Decisione dell'autore (2026-12-04) sulla nota dell'onboarding: va bene così (caricare le demo prima dell'onboarding lascia l'utente "onboarded" con la libreria demo).

## T65 · Riaprire un run salvato   [fatto]

Tipo: fetta verticale
Fonte: D43; Fondamenta comuni › Visualizzazione; D22; storico ("with its graph and the bookseller's notebook to replay"); limite di T48 e T62 (la pagina del run è vuota dopo un ricaricamento)
Dipende da: T63
Codice esistente toccato: `web/src/screens/run.ts`, `web/src/app/runController.ts`, `web/src/core/userStore.ts`
Esecutore: agy
Obiettivo: Un run dello storico, anche importato o dopo un ricaricamento, si riapre con le raccomandazioni, le spiegazioni, il grafo dei cammini e, per ToG, il taccuino con i passi, letti da Relate.
Accettazione:

- T65-A1 — Dato un run Pixie salvato e la pagina ricaricata, quando l'utente lo apre dallo storico, allora vede le raccomandazioni in ordine, con spiegazione e affermazioni citate, e selezionandone una il grafo mostra i suoi cammini.
- T65-A2 — Dato un run ToG salvato, quando l'utente lo apre, allora "The bookseller's notebook" mostra i passi con i libri scelti, e la finestra di ogni passo mostra frontiera, ponti, elementi messi da parte e query Cypher salvati.
- T65-A3 — Dato un run salvato di cui un libro non è più nel catalogo, quando l'utente lo apre, allora la raccomandazione si vede col titolo salvato e il grafo mostra solo i nodi che esistono ancora.
- T65-A4 — Dato un id di run che non esiste, quando l'utente apre il suo indirizzo, allora vede ancora "This run is not open on this device".
  Fuori scope: rieseguire il run; il riquadro della memoria per i run riaperti (la memoria non è salvata nel run).
  Registro:
  - base: 7abf92d
  - caratterizzazione: nessun test nuovo; la pagina del run non ha test con DOM nel repo, e storico e scrittura dei run sono già fissati da `history.test.ts`, `runWriter.test.ts`, `userStore.test.ts`.
  - nota: lo storico oggi non ha link ai run; T65-A1 ("lo apre dallo storico") richiede di aggiungerli, quindi si tocca anche `web/src/screens/history.ts`.
  - test congelati: adf5aaf — `web/src/core/reopenRun.test.ts`
  - nota: l'export (D13) non contiene `Rec.explanation_meta`, quindi un run importato riaperto non ha `cited` e `fallback` della spiegazione; i test lo verificano su un run rimasto nello store (ricaricamento) e, sui run importati, solo testo e fonte della spiegazione.
  - agy: tentativo 1 avviato
  - agy: conversation e987bdc1-fc29-4c91-b6e3-13335c2361d5, status SUCCESS, esito FATTO
  - verifica: HEAD invariato, solo file di produzione in `web/src` (le modifiche a `docs/` presenti nel working tree, D45/T69/T70, non sono di Antigravity: risalgono alle 11:27, prima della sua risposta, e vengono da un'altra sessione), test congelati intatti, nessun commento, suite verde (711 vitest, build, 183 pytest).
  - esecutore: agy (tentativi 1)
  - feat: 9bc418e
  - Review: correttezza OK; conformità DA SISTEMARE: 1 IMPORTANTE (un run riaperto mostra "0 LLM calls" e "steps 0", valori che il run non salva), 2 MINORE. Giro di fix affidato ad Antigravity.
  - agy: tentativo 2 avviato (giro di fix)
  - agy: conversation e987bdc1-fc29-4c91-b6e3-13335c2361d5, status SUCCESS, esito FATTO; verifica superata (solo `userStore.ts` e `run.ts`, suite verde, test congelati intatti)
  - fix: 563c46d. Verifica dei due revisori: OK, rilievo IMPORTANTE risolto (un run riaperto mostra "—" al posto di chiamate LLM, modello e passi totali di Pixie; i run in memoria non cambiano).
  - Rilievi MINORE (non corretti): (1) il testo sotto "This run is not open on this device" dice ancora che i run restano solo in memoria; (2) `existingKeys` dello store non ha un test proprio (A3 è coperto sul filtro del grafo); (3) il passaggio da run inesistente alla schermata vuota e il link dallo storico non hanno test con DOM; (4) per un run riaperto la scheda "Compare" resta disattivata, perché il legame run-sessione è solo in memoria; lo storico non ha un link al confronto, quindi per le sessioni riaperte o importate il confronto Pixie/ToG non è raggiungibile dall'interfaccia.
  - Da guardare a mano in Chrome: dallo storico, dopo un ricaricamento e con le sessioni demo, aprire un run Pixie e uno ToG (taccuino, finestra dei passi, grafo).
  - Decisione dell'autore (2026-12-04) sul MINORE (4): il link dallo storico al confronto Pixie/ToG non si aggiunge.

## T66 · Esplorare il grafo con Cypher   [fatto]

Tipo: fetta verticale
Fonte: D44; Architettura (un solo worker apre lo store); D11
Dipende da: —
Codice esistente toccato: `web/src/app/shell.ts`, `web/src/app/main.ts` (rotta nuova), `web/src/core/relateService.ts`, `web/src/core/protocol.ts`
Esecutore: agy
Obiettivo: Una schermata "Explore the graph" permette di eseguire query Cypher di sola lettura sullo store del browser, con le query di esempio del README già pronte, e mostra il risultato in tabella.
Accettazione:

- T66-A1 — Dato lo store pronto, quando l'utente apre "Explore the graph", sceglie una query di esempio e la esegue, allora vede le righe in una tabella con i nomi delle colonne e il numero di righe.
- T66-A2 — Data una query che modifica lo store (CREATE, MERGE, SET, DELETE, REMOVE, DROP, o un indice), quando l'utente la esegue, allora l'app la rifiuta con un messaggio, senza eseguirla, e lo store non cambia.
- T66-A3 — Data una query con un errore di sintassi, quando l'utente la esegue, allora vede l'errore di Relate e può correggerla.
- T66-A4 — Data una query che restituisce più di 200 righe, quando l'utente la esegue, allora vede le prime 200 e una riga che dice che il risultato è stato tagliato.
- T66-A5 — Date le query di esempio, quando si eseguono su uno store con le sessioni demo (T64), allora ognuna restituisce almeno una riga.
  Fuori scope: query di scrittura; salvare le query; disegnare il risultato come grafo.
  Registro:
  - base: 58025db
  - caratterizzazione: nessun test nuovo; servizio Relate e menu già fissati da `relateService.test.ts` e `welcome.test.ts`.
  - test congelati: 5c10aca — `web/src/app/explore.test.ts` (le query di esempio sono confrontate con i blocchi Cypher del README: se T68 le cambia, va aggiornata anche la lista dell'app)
  - agy: tentativo 1 avviato
  - agy: conversation 1342519c-89d3-4afd-b1c7-09da2816520e, status SUCCESS, esito FATTO
  - verifica: HEAD invariato, solo file di produzione e CSS (`web/src/app/explore.ts`, `web/src/screens/explore.ts`, `shell.ts`, `main.ts`, `styles/app.css`), test congelati intatti, unico commento toccato è l'elenco delle rotte già esistente in `main.ts`, suite verde (741 vitest, build, 183 pytest). Servizio Relate, `protocol.ts` e `relateClient.ts` non sono serviti: si usa la richiesta `query` esistente, con il controllo di sola lettura e il taglio a 200 righe nell'app.
  - esecutore: agy (tentativi 1)
  - feat: adfc5ff. Review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - Rilievi MINORE (non corretti): (1) il controllo di sola lettura è una lista di parole: non conosce altre istruzioni di scrittura che Relate potesse avere (CALL di procedure, LOAD, ALTER); una protezione vera richiederebbe una connessione in sola lettura nel worker; (2) rifiuta per errore query di lettura con proprietà o alias chiamati `set`, `remove` e simili; (3) aggiornato il commento esistente con l'elenco delle rotte in `main.ts`.
  - Da guardare a mano in Chrome: voce "Explore the graph" nel menu, esempi, Ctrl/Cmd+Enter, tabella con le sessioni demo caricate.

## T68 · README: diagramma del grafo e risultato di ToG   [fatto]

Tipo: fetta verticale
Fonte: Valutazione; README (T52); decisione dell'autore del 4 dicembre (requisito "what connects to what")
Dipende da: T63, T64, T65, T66 (il README descrive le funzioni nuove)
Codice esistente toccato: `README.md`
Esecutore: claude
Obiettivo: Il README mostra in un diagramma come si collegano catalogo e sottografo utente, spiega perché ToG non supera la baseline e cita le funzioni nuove.
Accettazione:

- T68-A1 — Dato il README su GitHub, quando lo si apre, allora un diagramma Mermaid in "Graph model" mostra `Work`, `Author`, `Subject`, `List` con le loro relazioni e il sottografo utente (`User`, `Session`, `Run`, `Rec`, `Step` e gli archi `CANDIDATE`, `HAD`, `SEEDED_BY`, `RAN`, `PRODUCED`, `OF`, `EVIDENCE`, `STEP`, `FEEDBACK`), con gli stessi nomi dello schema.
- T68-A2 — Dato "Evaluation", quando lo si legge, allora spiega perché ToG non supera la baseline (2 salti con 3 cammini: vede meno candidati di Pixie) e che le sue citazioni sono valide più spesso, senza numeri diversi da quelli della tabella.
- T68-A3 — Dato "Try it", quando lo si legge, allora cita "Load demo sessions" per vedere ToG senza chiave, "Import my data" e "Explore the graph", con i nomi che compaiono nell'app.
  Fuori scope: la storia su Devpost e il video (attività dell'autore, Q2).
  Registro:
  - base: f4bfebc
  - caratterizzazione: nessun test nuovo; le parti del README da non cambiare sono già fissate da `build/tests/test_readme.py` e dal confronto delle query di esempio in `web/src/app/explore.test.ts`.
  - test congelati: 6044053 — `build/tests/test_readme_t68.py`
  - esecutore: claude
  - feat: 83e264a. Review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - Rilievi MINORE (non corretti): (1) la frase "ToG's citations are valid more often than Pixie's" (0.667 contro 0.582) è chiesta da T68-A2, ma gli intervalli al 95% si sovrappongono e la stessa sezione dice di leggere come reali solo le differenze fuori dagli intervalli: conviene aggiungere "in this sample, though the intervals overlap"; (2) in History "Load demo sessions" compare solo a storico vuoto (nel Profilo sempre); (3) il README scrive "Export my data", il pulsante è "Export my data (JSON)".
  - Da guardare a mano: il diagramma Mermaid su GitHub (nessun renderer Mermaid in locale).
  - Decisione dell'autore (2026-12-04) sul MINORE (1): attenuare la frase. README aggiornato: "in this sample ToG's citations are valid more often than Pixie's, though the two intervals overlap"; test di T68 verdi.

## T69 · Sfogliare il catalogo all'onboarding, con filtri per lingua e genere   [fatto]

Tipo: fetta verticale
Fonte: D45; D40 (libri suggeriti all'onboarding); Memoria delle sessioni (punto 1, onboarding); richiesta dell'autore del 4 dicembre (filtri per lingua e genere, lista da scorrere)
Dipende da: T56
Codice esistente toccato: `web/src/screens/onboarding.ts`, `web/src/core/suggestions.ts`, `web/src/core/labels.ts`
Esecutore: agy
Obiettivo: Nel primo passo dell'onboarding, al posto dei 10 libri suggeriti, l'utente sfoglia il catalogo filtrato per lingua e per genere, vede quanti libri ci sono e ne sceglie tre senza doverli conoscere già.
Accettazione:

- T69-A1 — Dato il primo passo dell'onboarding, quando si apre, allora sopra la lista ci sono i filtri per lingua (English, Italian, French, German, Spanish) e per genere (i generi dell'app), nessuno attivo, e sotto la ricerca compare la lista dei libri del catalogo, dal più collegato, con copertina, titolo, autore, anno e la sigla della lingua (EN, DE…).
- T69-A2 — Dati i filtri, quando l'utente attiva una o più lingue e uno o più generi, allora la lista mostra solo i libri disponibili in almeno una delle lingue scelte e di uno dei generi scelti, e una riga dice quanti sono (es. "214 books · German · Crime & thriller").
- T69-A3 — Data una lista con più libri di quelli mostrati, quando l'utente preme "Show more", allora sotto compaiono i libri successivi nello stesso ordine, senza perdere quelli già visti né i filtri; quando non ce ne sono altri il pulsante sparisce.
- T69-A4 — Dati filtri che non trovano nessun libro, quando si applicano, allora la lista dice che non c'è nessun libro con questi filtri e offre di toglierli.
- T69-A5 — Dato un libro della lista, quando l'utente lo clicca, allora entra tra quelli scelti come prima (T56-A2) e resta nella lista segnato come "Added"; con tre libri "Next" si abilita, anche con la rete staccata dopo il primo avvio.
  Fuori scope: filtri nella ricerca (T70); filtri nella Libreria e nella modalità "dai miei libri"; altri filtri (anno, autore).
  Registro:
  - base: ffda190
  - caratterizzazione: nessun test nuovo; scelta dei libri e "Next" con tre libri già fissati da `web/src/core/suggestions.test.ts` (T56).
  - test congelati: c96ca10 — `web/src/core/suggestions.catalogue.test.ts`
  - agy: tentativo 1 avviato
  - agy: conversation c7505caa-616c-49bf-8d4e-87676cbf3cf2, status SUCCESS, esito DEVIAZIONE (fondata, vedi D19 in Deviazioni): 23 test su 24 verdi, l'unico rosso è un errore del test congelato. Lavoro salvato in `.egm/relate-hackaton/agy/T69-r1.patch`, working tree riportato a HEAD.
  - D19 accettata dall'autore (2026-12-04): corretta la riga del test ("DE" e "IT" al posto di "EN"). Test congelati ora: 6a6e819 — `web/src/core/suggestions.catalogue.test.ts`.
  - riapplicato `T69-r1.patch` (lavoro di Antigravity, tentativo 1); verifica: solo file di produzione e CSS (`suggestions.ts`, nuovo `screens/catalogueBrowser.ts`, `onboarding.ts`, `styles/app.css`), test congelati intatti, nessun commento, suite verde (765 vitest, build, 210 pytest).
  - esecutore: agy (tentativi 1)
  - feat: b7c8142. Review: correttezza OK, conformità OK, nessun BLOCCANTE o IMPORTANTE.
  - Rilievi MINORE (non corretti): (1) se "Show more" fallisce, l'avviso prende il posto della lista già vista e non c'è un pulsante per riprovare (si riprova cambiando un filtro); (2) dopo un clic su un filtro, finché la query non risponde, la riga del conteggio mostra per un attimo i filtri nuovi con il totale vecchio; (3) l'offset di "Show more" conta i libri caricati, non le chiavi chieste (diverso solo se `getBooks` perdesse un libro); (4) `SUGGESTED_BOOKS`, `topConnectedWorks` e `visibleSuggestions` restano solo per i test di T56; (5) il collegamento dei clic nell'onboarding non ha test con DOM.
  - Da guardare a mano in Chrome: filtri, "Show more", "Clear filters", "Added" e "Next" con tre libri, anche offline dopo il primo avvio.

## T70 · Ricerca con i filtri e preferenze precompilate   [fatto]

Tipo: fetta verticale
Fonte: D45; Memoria delle sessioni (punto 1: lingue, modalità e generi); Q9, Q10
Dipende da: T69
Codice esistente toccato: `web/src/screens/onboarding.ts`, `web/src/core/labels.ts`
Esecutore: agy
Obiettivo: La ricerca per titolo o autore resta e rispetta i filtri attivi; lingue e generi scelti nei filtri arrivano già selezionati nei passi 2 e 3, così l'utente non li sceglie due volte.
Accettazione:

- T70-A1 — Dati dei filtri attivi, quando l'utente cerca un titolo o un autore, allora vede solo i risultati che rispettano i filtri, fino a 8.
- T70-A2 — Dati dei filtri attivi e una ricerca che con i filtri non trova nulla ma senza filtri sì, quando arrivano i risultati, allora l'app lo dice e offre "Search all languages and genres", che mostra i risultati senza filtri.
- T70-A3 — Date delle lingue attive nei filtri e nessuna lingua scelta prima, quando l'utente arriva al passo 2, allora quelle lingue sono già selezionate e può cambiarle; lo stesso vale per i generi al passo 3.
- T70-A4 — Dato un utente che torna al passo 1 e cambia i filtri dopo aver già scelto lingue o generi nei passi 2 e 3, quando avanza di nuovo, allora le scelte fatte nei passi 2 e 3 restano le sue.
  Fuori scope: togliere i passi 2 e 3; filtri nella ricerca della modalità "dai miei libri".
  Registro:
  - base: 6766b92
  - caratterizzazione: nessun test nuovo; la ricerca (`searchBooks`) e i passi 2 e 3 dell'onboarding non hanno test con DOM, e i loro comportamenti da cambiare sono proprio quelli dei criteri; restano verdi i test esistenti di onboarding e suggerimenti.
  - test congelati: 1261512 — `web/src/core/suggestions.search.test.ts`
  - nota: lingue e generi hanno valori iniziali non vuoti (`eng`; `literary`, `scifi`, `poetry` in `state.ts`), quindi "nessuna scelta fatta" si riconosce con un segno nell'onboarding (l'utente ha già cambiato o confermato il passo), non da liste vuote.
  - agy: tentativo 1 avviato
  - agy: conversation 14f6c3b5-839e-42ce-b756-32ec28d2ae53, status SUCCESS, esito FATTO
  - verifica: HEAD invariato, solo `suggestions.ts`, `catalogueBrowser.ts`, `onboarding.ts`; `labels.ts` non è servito; test congelati intatti, nessun commento, suite verde. La ricerca ora mostra fino a 8 risultati (prima 5), come chiede T70-A1.
  - esecutore: agy (tentativi 1)
  - feat: 6c7987a
  - Review: correttezza OK; conformità DA SISTEMARE: 1 IMPORTANTE (la logica dei passi 2 e 3 che decide se precompilare, con i segni "già scelto", sta nella schermata e nessun test la copre, quindi T70-A4 non è davvero verificato), 3 MINORE. Giro di fix affidato ad Antigravity (estrarre una funzione pura); il test della funzione lo scrive Claude.
  - agy: tentativo 2 avviato (giro di fix)
  - agy: conversation 14f6c3b5-839e-42ce-b756-32ec28d2ae53, status SUCCESS, esito FATTO; verifica superata (solo `suggestions.ts` e `onboarding.ts`: nuova funzione pura `navigatePreferences`, usata dalla schermata; suite verde, test congelati intatti). Claude ha aggiunto il test non congelato `web/src/core/suggestions.navigate.test.ts` (percorso passo 2 → passo 1 → filtri cambiati → passo 2, A3 e A4).
  - file toccati in tutto da T70: `suggestions.ts`, `catalogueBrowser.ts`, `onboarding.ts` (`labels.ts` non è servito).
  - fix: 8d63c4a. Verifica dei due revisori: OK, rilievo IMPORTANTE risolto.
  - Rilievi MINORE (non corretti): (1) con i filtri attivi la ricerca guarda i primi 80 risultati del testo e li filtra: se i libri giusti sono più in basso, l'app dice che non c'è nulla con i filtri; (2) aprendo direttamente `#/onboarding?step=2` o `step=3` non c'è precompilazione (i filtri partono comunque vuoti); (3) il controllo "ci sono filtri attivi" è scritto due volte (`suggestions.ts` e `catalogueBrowser.ts`).
  - Da guardare a mano in Chrome: ricerca con filtri attivi, "Search all languages and genres", lingue e generi già selezionati ai passi 2 e 3, e scelte che restano tornando al passo 1.

---

## Copertura

| Sezione del doc                           | Requisito                                                                                                                                       | Ticket                                                              |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Problema e obiettivi                      | Raccomandazioni di libri recenti spiegate, calcolo nel browser                                                                                  | T1, T15, T20                                                        |
| Problema e obiettivi                      | Due modi di partire (per gusto, dai miei libri)                                                                                                 | T1, T17, T22                                                        |
| Problema e obiettivi                      | UI mostra archi percorsi, nodi visitati, rami potati                                                                                            | T23, T24, T38                                                       |
| Obiettivi                                 | Confronto Pixie/ToG sugli stessi seed                                                                                                           | T35, T38, T43                                                       |
| Obiettivi                                 | Il grafo aggiunge qualcosa alla similarità testuale?                                                                                            | T27, T50                                                            |
| Obiettivi                                 | Sessioni conservate in Relate                                                                                                                   | T40, T41, T49                                                       |
| Vincoli                                   | Scadenza, Regola di taglio                                                                                                                      | ordine dei ticket; T46, T47, T50 marcati _taglio_                   |
| Vincoli                                   | Un solo utente, nessun collaborative filtering                                                                                                  | T17 (un solo `User`)                                                |
| Vincoli                                   | Relate WASM: OPFS, worker unico, import da JSON                                                                                                 | T1, T2, T12                                                         |
| Vincoli                                   | Solo Chrome                                                                                                                                     | T51, T52                                                            |
| Vincoli                                   | Tutto il prodotto in inglese                                                                                                                    | T20, T25, T33, T52 (e tutti i ticket di UI)                         |
| Vincoli                                   | Concorso: repo pubblico, README, store ispezionabile, video                                                                                     | T11, T49, T52; video, topic e Devpost manuali (vedi Domande aperte) |
| Non-obiettivi                             | Niente libri prima della finestra, niente similarità tra grafi                                                                                  | T3, T9 (rispettati per costruzione)                                 |
| Decisioni fissate                         | Client LLM unico, template di default su Pixie                                                                                                  | T29, T31, T33                                                       |
| Decisioni fissate                         | Perimetro con finestra variabile                                                                                                                | T1, T3, T9                                                          |
| Decisioni fissate                         | Schema in inglese                                                                                                                               | T1                                                                  |
| Decisioni fissate                         | Contratto `RunResult` unico                                                                                                                     | T1, T37                                                             |
| Decisioni fissate                         | CSR di tutto il grafo potato                                                                                                                    | T1, T13                                                             |
| Decisioni fissate                         | Spiegazione di Pixie con cammini minimi pesati                                                                                                  | T19                                                                 |
| Decisioni fissate                         | Passo di ToG a ponti, D = 2, N = 3                                                                                                              | T35                                                                 |
| Decisioni fissate                         | Esclusioni comuni ("non mi piace")                                                                                                              | T17, T42                                                            |
| Decisioni fissate                         | Profilo comune lingue/generi, filtro hard comune                                                                                                | T16, T37                                                            |
| Decisioni fissate                         | Luoghi ed epoche solo se servono                                                                                                                | T10                                                                 |
| Decisioni fissate                         | `label` e `degree` su ogni B                                                                                                                    | T7                                                                  |
| Decisioni fissate                         | Protocollo di valutazione comune                                                                                                                | T26, T27, T50                                                       |
| Decisioni fissate                         | Ricerca dei seed: due modalità                                                                                                                  | T1, T22                                                             |
| Decisioni fissate                         | LDA nel pruning, embedding per il resto                                                                                                         | T6, T7                                                              |
| Architettura                              | Due worker, main thread come ponte                                                                                                              | T1, T35 (D11)                                                       |
| Architettura › Cosa esce dal dispositivo  | Tabella delle uscite, avviso prima della prima chiamata                                                                                         | T21, T32, T33, T52                                                  |
| Architettura › Sicurezza                  | Chiave nel browser; dati del catalogo non fidati                                                                                                | T29, T33, T45                                                       |
| Il grafo › Sorgente                       | Quattro dump, reading log opzionale                                                                                                             | T1, T3, T9                                                          |
| Il grafo › Perimetro                      | Anno, qualità, gruppi, liste di test                                                                                                            | T1, T3, T8                                                          |
| Il grafo › Schema                         | Nodi, relazioni, chiavi con prefisso, `CatalogVersion`                                                                                          | T1, T7                                                              |
| Il grafo › Attributi derivati             | Lingue, genere, topic, embedding, grado                                                                                                         | T3, T4, T6, T7                                                      |
| Il grafo › Pruning                        | Pulizia, entropia, pulizia ripetuta                                                                                                             | T7                                                                  |
| Il grafo › Build e consegna               | Export, primo avvio, indici, nuova versione                                                                                                     | T1, T8, T11, T12, T44                                               |
| Fondamenta › Moduli condivisi             | `relate`, `graphIndex`, `session`, `postfilter`, `evidence`, `pathText`, `explainer`, `llm`, `runWriter`, `vizEvents`, `eval`, `encoder`, `mmr` | T1, T13, T15, T18, T19, T20, T21, T24, T26, T29, T33, T40           |
| Fondamenta › Due modalità di ingresso     | Per gusto e dai miei libri                                                                                                                      | T1, T17, T22                                                        |
| Fondamenta › Ingresso: SessionInput       | Campi, pesi dei seed, `exclude`, intento                                                                                                        | T15, T16, T17, T22, T35                                             |
| Fondamenta › Interfaccia degli algoritmi  | `run(input, ctx) → Candidate[]`, share e τ                                                                                                      | T1, T15, T20, T36                                                   |
| Fondamenta › Post-filtro comune           | Esclusioni, hard, normalizzazione, top-k con mmr                                                                                                | T1, T16, T18, T37                                                   |
| Fondamenta › Prove                        | Cammini ≤ 4 archi, 4 tipi, 2 per libro                                                                                                          | T19                                                                 |
| Fondamenta › Spiegazione                  | Template, LLM, controlli, fedeltà                                                                                                               | T20, T33, T34, T26                                                  |
| Fondamenta › Contratto di output          | `RunResult`, `trace`                                                                                                                            | T1, T15, T35                                                        |
| Fondamenta › Visualizzazione              | sigma.js, eventi, cammini accesi                                                                                                                | T23, T24, T38                                                       |
| Fondamenta › Riproducibilità              | Seme, determinismo                                                                                                                              | T15                                                                 |
| Pixie                                     | Bipartito, pesi, budget, walk, booster, soglia, cammini                                                                                         | T1, T15, T16, T19                                                   |
| Pixie › Lavoro futuro                     | Pesi per tipo di B, w_q da voto                                                                                                                 | fuori scope (lavoro futuro)                                         |
| Agente ToG                                | Algoritmo, query Cypher, chiamate, costi                                                                                                        | T35, T36, T37                                                       |
| Memoria delle sessioni                    | Schema del sottografo utente                                                                                                                    | T17, T40, T42                                                       |
| Memoria delle sessioni › Ciclo dei seed   | Onboarding, sessione, mi piace/non mi piace                                                                                                     | T1, T17, T22, T42                                                   |
| Memoria delle sessioni › A cosa serve     | Confronto, profilo, memoria dell'agente, controllo                                                                                              | T43, T46, T47, T45                                                  |
| Memoria delle sessioni › Dettagli tecnici | Un run per statement, copie su `Rec`, `.rl`                                                                                                     | T40, T44, T49                                                       |
| Valutazione                               | Liste, split, run, metriche, pruning, costi, baseline                                                                                           | T8, T26, T27, T50                                                   |
| Valutazione                               | Modalità per gusto: controllo qualitativo                                                                                                       | T21 (A4)                                                            |
| Parametri                                 | Valori iniziali e taratura                                                                                                                      | T15, T16, T18, T28, T35                                             |
| Piano › Struttura del repo                | File e azioni                                                                                                                                   | T0 e i ticket che toccano ciascun file                              |
| Piano › Comando della build               | Opzioni della CLI                                                                                                                               | T1, T9, T10                                                         |
| Piano › Test                              | Tabella dei casi                                                                                                                                | citati nella Fonte di ogni ticket                                   |
| Piano › Fase 1 (Spike)                    | Conteggi, schemi, embedding, generi, Relate                                                                                                     | T2, T5, T21                                                         |
| Piano › Uscite di fase                    | Build verde, relate-check, offline, valutazione                                                                                                 | T2, T13, T22, T27, T39, T40, T44, T51                               |
| Rischi                                    | Mitigazioni                                                                                                                                     | T2, T9, T11, T12, T21, T30, T33                                     |
| Punti aperti                              | Lingue/date, generi, dimensione, modello OpenRouter, modello embedding                                                                          | T5, T9, T21, T28, T39                                               |
| D1                                        | Prototipo step3 in `web/`                                                                                                                       | T0                                                                  |
| D2                                        | Formato dello snapshot, varianti, liste di test                                                                                                 | T1, T6, T8                                                          |
| D3                                        | Dipendenze                                                                                                                                      | T0, T2, T6, T21, T23, T31                                           |
| D4                                        | Deploy statico                                                                                                                                  | T2, T51                                                             |
| D5                                        | Modello di embedding e prefissi                                                                                                                 | T6, T21                                                             |
| D6                                        | Generi e subject                                                                                                                                | T4, T5                                                              |
| D7                                        | Regole del parser                                                                                                                               | T1, T3, T5                                                          |
| D8                                        | LDA e pruning                                                                                                                                   | T7, T8                                                              |
| D9                                        | Finestra, reading log, budget, liste di test, soglie di Pixie                                                                                   | T8, T9, T10, T11, T28                                               |
| D10                                       | Verifiche Relate, lock tra schede, ripiego vettoriale                                                                                           | T2, T12, T22                                                        |
| D11                                       | Worker e messaggi                                                                                                                               | T1, T14, T24, T35                                                   |
| D12                                       | Cache di `graphIndex`                                                                                                                           | T13                                                                 |
| D13                                       | Sottografo utente, scrittura, letture, esporta, dimentica                                                                                       | T17, T40, T41, T42, T43, T45, T46                                   |
| D14                                       | BYOK, impostazioni, modelli                                                                                                                     | T29, T31, T39, T53                                                      |
| D15                                       | Errori del client LLM                                                                                                                           | T30, T34, T37                                                       |
| D16                                       | Prompt e blocco dati                                                                                                                            | T33, T35, T47                                                       |
| D17                                       | File `.rl`                                                                                                                                      | T2, T11, T49                                                        |
| D18                                       | Dettagli di ToG                                                                                                                                 | T35, T36, T37, T47                                                  |
| D19                                       | Valutazione nel browser                                                                                                                         | T26, T27, T50                                                       |
| D20                                       | Raccomandazioni senza affermazioni                                                                                                              | T1, T20                                                             |
| D21                                       | Enumerazione dei cammini limitata                                                                                                               | T19                                                                 |
| D22                                       | Visualizzazione                                                                                                                                 | T23, T24, T54, T55                                                  |
| D23                                       | Spiegazioni LLM a lotti, id per libro                                                                                                           | T33, T34, T37                                                       |
| D24                                       | Reimport con backup                                                                                                                             | T12, T44                                                            |
| D25                                       | Modello scaricato al primo uso                                                                                                                  | T21, T52                                                            |
| D26                                       | Contratto del run in `types.ts`                                                                                                                 | T1, T37                                                             |
| D27                                       | Import e scoperta della versione                                                                                                                | T1, T2, T12                                                         |
| D28                                       | Dettagli di Pixie                                                                                                                               | T15, T18                                                            |
| D29                                       | Storage persistente                                                                                                                             | T12                                                                 |
| D30                                       | Prototipo senza dati finti, testi, lingue, modalità                                                                                             | T16, T20, T22, T25, T44, T48                                        |
| D31                                       | Stile del grafo                                                                                                                                 | T23, T43                                                            |
| D32                                       | Storage dietro interfaccia                                                                                                                      | T13                                                                 |
| D33                                       | Fixture                                                                                                                                         | T1, T3, T19 (e tutti i ticket con test)                             |
| D34                                       | Libri nel main thread                                                                                                                           | T1, T14                                                             |
| D35                                       | Provider e consenso                                                                                                                             | T29, T32                                                            |
| D36                                       | Interfaccia di `graph-sigma.ts`                                                                                                                 | T23, T43                                                            |
| D37                                       | TypeScript dei worker                                                                                                                           | T0                                                                  |
| D38                                       | Orchestrazione di un run                                                                                                                        | T1, T37, T38, T40                                                   |
| D39                                       | Build per finestre e test della build                                                                                                           | T4, T6, T8, T9                                                      |
| D40 | Libri suggeriti all'onboarding | T56 |
| D41, D42 | Importare un export; sessioni demo con un clic | T63, T64 |
| D43 | Riaprire un run salvato (storico "to replay") | T65 |
| D44 | Esplorare lo store con Cypher di sola lettura | T66 |
| Decisione dell'autore del 4 dicembre | Diagramma del grafo e spiegazione di ToG nel README | T68 |
| D45 (estende D40) | Catalogo da sfogliare all'onboarding, filtri per lingua e genere | T69 |
| D45; Q9, Q10 | Ricerca con i filtri; lingue e generi precompilati nei passi 2 e 3 | T70 |

## Domande aperte

- Q1 — Risolta (2026-11-27): "N si dimezza se un run supera 2 secondi" (D9) è una regola di taratura che l'autore applica a mano una volta, in T28-A3; l'app non la applica da sola.
- Q2 — Risolta (2026-11-27): video demo, topic del repo e invio su Devpost restano fuori dai ticket, come attività manuali dell'autore (nota in T52).
- Q3 — Risolta (2026-11-27): in T1 la libreria resta in memoria; diventa persistente in T17.
- Q4 — Risolta (2026-12-03, approvata la proposta; T43-A3 riscritto e D36 aggiornato): T43-A3 chiedeva che il grafo del confronto mostri l'unione dei due vicinati, ma con D22 nuovo il vicinato non si mostra più. Decisione: il grafo del confronto mostra solo i cammini del libro selezionato, quelli di Pixie e quelli di ToG, con gli archi di ToG più sottili e chiari.
- Q5 — Risolta (2026-12-04, approvata la proposta; D41): un export importato porta anche preferenze (lingue, generi) e libreria. Proposta: le sessioni, i run e i giudizi si aggiungono; i libri della libreria si aggiungono a quelli presenti; le preferenze dell'utente restano le sue e quelle del file si ignorano.
- Q6 — Risolta (2026-12-04, approvata la proposta; D42): le sessioni demo si mescolano alle proprie nello storico, senza contrassegno; "Forget everything" le toglie con il resto.
- Q7 — Risolta (2026-12-04: T65 si fa, con esecutore agy; D43): oggi la pagina di un run si apre solo nella sessione del browser in cui è nato. Senza T65 le sessioni demo si vedono nello storico e nel confronto, ma il loro taccuino di ToG no. Proposta: fare T65, perché è ciò che rende utili le sessioni demo.
- Q8 — Risolta (2026-12-04): decisioni scritte nel design doc come D41–D44. L'import da Goodreads o StoryGraph (T67) è tolto e messo in Considerati e scartati, troppo complesso per una demo.
- Q9 — Risolta (2026-12-04, approvata la proposta; D45): i passi 2 (lingue) e 3 (generi) restano dopo i filtri di T69? Proposta: restano, precompilati con i filtri del passo 1 (T70-A3), perché il passo 2 contiene anche la scelta "Prefer these" / "Only these", che i filtri non hanno.
- Q10 — Risolta (2026-12-04, approvata la proposta; D45): la ricerca del passo 1 rispetta i filtri? Proposta: sì, con "Search all languages and genres" quando con i filtri non trova nulla (T70-A1, T70-A2), perché il catalogo non ha tutti i libri e l'utente deve capire se un titolo manca o è solo filtrato.
- Q11 — Risolta (2026-12-04): decisione scritta nel design doc come D45, che estende D40.

## Deviazioni

(compilata da implement)

### D1 · T4 · Il test di T1 vuole ancora il genere `other` per tutti   [accettata]
Il design dice: D6 e T4: ogni libro dello snapshot riceve il suo genere dai subject (con le sole parole chiave quando non c'è l'encoder).
La realtà: il test congelato di T1 `build/tests/test_cli.py::test_t1_a1_neutral_derived_fields` controlla che tutti i libri della fixture abbiano genere `other`, il segnaposto di prima che esistessero i generi. La fixture ha subject come "Science fiction" e "Mystery", quindi con T4 quei libri diventano `scifi` e `crime` e il test fallisce.
Proposta: togliere da quel test solo il controllo `genre == "other"` (restano i controlli sull'embedding neutro, che vale fino a T6) e lasciare la verifica dei generi ai test di T4.
Impatto: T4 (e i ticket che dipendono da T4: T5, T6 e a cascata).
Decisione (utente, 2026-11-27): accettata la proposta. Il design doc non cambia (D6 già prevede i generi).

### D2 · T7 · I test di T1 controllano il grafo non potato   [accettata]
Il design dice: Il grafo › Pruning e D8: lo snapshot della demo è il grafo potato (pulizia dei B con un solo libro, taglio del 10% di Subject e List per entropia, pulizia).
La realtà: i test congelati di T1 in `build/tests/test_cli.py` controllano l'elenco esatto di subject, liste, archi e conteggi della fixture senza pruning, e falliranno con T7.
Proposta: nei test di T1 cambiare solo i valori attesi di subject, liste, archi e conteggi con quelli del grafo potato; il resto di T1 resta com'è.
Impatto: T7 e i ticket che ne dipendono.
Decisione (utente, 2026-11-27): accettata. Il design doc non cambia.

### D3 · T7 · Test vecchi con un solo libro e test del doppio pruning   [accettata]
Il design dice: Il grafo › Pruning e D8: lo snapshot è il grafo potato; il taglio toglie a ogni potatura il 10% di Subject e List con entropia più alta.
La realtà: sette test congelati di T3 e T4 (`test_derive.py`: 4 test di build; `test_parse.py`: `test_t3_a2_build_excludes_out_of_window_and_keeps_edition_only`, `test_t3_a3_list_edition_seed_becomes_work_and_subject_seed_ignored`; `test_perimeter.py`: `test_t3_perimeter_build_excludes_two_subjects_and_missing_description`) usano dump con un solo libro o con gruppi a pari entropia, che dopo il pruning spariscono dallo snapshot. Il test di T7 `test_t7_a2_pruning_again_changes_nothing` pota due volte e si aspetta che la seconda non cambi nulla, ma la seconda potatura taglia di nuovo il 10%.
Proposta: nei sette test aggiungere ai dump un secondo libro che condivide autore e subject, così il libro sotto esame sopravvive al pruning, senza cambiare cosa verificano; sostituire il test del doppio pruning con un controllo sul risultato di una sola potatura (nessun gruppo sotto 2 libri, nessun libro senza archi).
Impatto: T7.
Decisione (utente, 2026-11-27): accettata. Il design doc non cambia.

### D4 · T20 · Il test di T1 vuole solo la spiegazione "Close to…"   [accettata]
Il design dice: Fondamenta comuni › Spiegazione e D20: con affermazioni la spiegazione è "Because you chose A and B: <hint>"; "Close to the books you chose, through X" vale solo per i libri senza affermazioni.
La realtà: il test congelato di T1 `web/src/core/pipeline.test.ts` ("T1-A4 every explanation is a template in English through the most crossed bridge") vuole "Close to…" per ogni raccomandazione; da T19 i libri della fixture hanno affermazioni.
Proposta: il test controlla "Because you chose …: …" quando la raccomandazione ha affermazioni e "Close to the books you chose, through X" quando non ne ha; il resto del test non cambia.
Impatto: T20.
Decisione (utente, 2026-11-27): accettata. Il design doc non cambia.

### D5 · T11 · Il test di T1 vuole che la build non scriva nessun `.rl`   [accettata]
Il design dice: D17 e T11-A1: la build scrive `data/<version>.rl` nella cartella `--rl-out`.
La realtà: il test congelato di T1 `build/tests/test_cli.py::test_t1_a1_rl_out_is_accepted_and_writes_nothing` controlla che la cartella `--rl-out` resti vuota, il segnaposto di prima che esistesse il `.rl`. Con T11 la build ci scrive `<version>.rl` e il test fallisce.
Proposta: in quel test controllare che `--rl-out` contenga solo `<version>.rl` (o `.rl.gz`), oppure toglierlo, perché il `.rl` è verificato dai test di T11; il resto di T1 resta com'è.
Impatto: T11 (e T49, che aggiunge le sessioni demo allo stesso file).
Decisione (utente, 2026-11-28): accettata la prima opzione, il test controlla che `--rl-out` contenga solo `<version>.rl` o `.rl.gz`. Il design doc non cambia.

### D6 · T12 · Il lock finto del test non dà mai il lock alla prima scheda   [accettata]
Il design dice: D10: il worker prende il lock con Web Locks (`navigator.locks.request` con `ifAvailable`); la callback riceve il lock, o `null` se un'altra scheda lo tiene.
La realtà: nel test congelato `web/src/core/storeLock.test.ts` il `LockManager` finto, quando il lock è libero, non chiama mai la callback: nessuna implementazione può sapere di averlo ottenuto, e il primo test aspetterebbe per sempre.
Proposta: il finto chiama la callback con `{ name }` quando il lock è libero, come Chrome; il resto del test non cambia.
Impatto: T12.
Decisione (master, 2026-11-28, con l'approvazione anticipata dell'autore per le correzioni ovvie ai test): accettata. Il design doc non cambia.

### D7 · T16 · Il test della modalità hard guarda anche i cammini   [accettata]
Il design dice: Post-filtro comune, punto 2: in modalità hard si tolgono dai risultati i libri senza una lingua scelta; gli algoritmi possono comunque passarci attraverso.
La realtà: nel test congelato `web/src/core/postfilterHard.test.ts` la funzione `ids` cerca le chiavi dei libri in tutto il `RunResult` serializzato, cammini e affermazioni compresi, quindi trova i libri fuori lingua attraversati dai cammini dei libri in inglese, che il design ammette.
Proposta: `ids` prende solo `r.recommendations.map((rec) => rec.book.id)`, come `pipeline.test.ts`; il resto del test non cambia.
Impatto: T16.
Decisione (master, 2026-11-28, con l'approvazione anticipata dell'autore per le correzioni ovvie ai test): accettata. Il design doc non cambia. Segnalata da Antigravity (esito DEVIAZIONE, tentativo 1).

### D8 · T22 · Il test del quasi-duplicato è impossibile con la formula di mmr   [accettata]
Il design dice: Post-filtro comune: `mmr` sceglie i seed per gusto con MMR(p) = λ·sim(p, query) − (1 − λ)·max cos(e_p, e_s), λ = 0,7 (Parametri).
La realtà: nel test congelato `web/src/core/taste.test.ts` ("avoids a near duplicate") il libro A coincide con la query: dopo averlo scelto, per ogni altro libro MMR vale 0,4·cos(p, query), quindi il quasi-duplicato A2 vince sempre e il test non può passare con la formula del design.
Proposta: quel solo test usa vettori suoi in cui A non coincide con la query (A e A2 vicini tra loro, B e C vicini alla query in direzioni diverse); gli altri test e la libreria condivisa restano com'erano.
Impatto: T22.
Decisione (master, 2026-11-28, con l'approvazione anticipata dell'autore per le correzioni ovvie ai test): accettata. Il design doc non cambia. Segnalata da Antigravity (esito DEVIAZIONE, tentativo 1).

### D9 · T22 · La richiesta per i seed si chiama `tasteSeeds`, non `pickSeeds`   [accettata]
Il design dice: D11: il worker degli algoritmi risponde a `pickSeeds` (`{candidates, vector, k}` → chiavi scelte con `mmr`).
La realtà: il contratto dei test di T22, scritto dal master, la chiama `tasteSeeds` con `{vector, candidates: string[] | null, count}` → `{seeds}`; `candidates: null` attiva il coseno esaustivo nel worker (ripiego di D10).
Proposta: D11 descrive la richiesta com'è nel codice; stesso compito, nome e payload diversi.
Impatto: T22.
Decisione (master, 2026-11-28, con l'approvazione anticipata dell'autore per le decisioni non di design): accettata; D11 aggiornato nel design doc. Segnalata dalla review di conformità.

### D10 · T27 · Il test della baseline non spareggia due libri uguali   [accettata]
Il design dice: D19: la baseline applica il post-filtro completo, che a parità di score ordina per chiave.
La realtà: nella fixture OL9W e OL10W hanno embedding identici; il test congelato "il primo risultato è il non-seed più vicino al centroide" in `web/src/eval/baseline.test.ts` ordina per coseno senza spareggio e si aspetta OL9W, mentre il test successivo (post-filtro completo) si aspetta OL10W: nessuna implementazione li soddisfa entrambi.
Proposta: il primo test spareggia per chiave come il post-filtro; il resto non cambia.
Impatto: T27.
Decisione (master, 2026-11-28, con l'approvazione anticipata dell'autore per le correzioni ovvie ai test): accettata. Il design doc non cambia. Segnalata da Antigravity (esito DEVIAZIONE, tentativo 1).

### D11 · T27 · La valutazione gira in un worker suo   [accettata]
Il design dice: D19: la pagina usa il worker degli algoritmi e lo stesso codice della demo; `graphIndex` da `eval.json.gz` con gli embedding dello snapshot della demo.
La realtà: `algo.worker.ts` tiene un solo `graphIndex` ed è legato a OPFS e allo snapshot della demo, mentre la valutazione ne usa due; il task di T27 ha permesso un worker dedicato (`eval.worker.ts`), che riusa `buildGraphIndex` e `runPipeline` e prende gli embedding da `eval.json.gz` (che li contiene, D2), con ripiego sullo snapshot della demo.
Proposta: D19 descrive il worker dedicato e l'origine degli embedding; la decodifica degli embedding resta copiata in due worker (MINORE).
Impatto: T27, T50 (ToG in valutazione).
Decisione (master, 2026-11-28, con l'approvazione anticipata dell'autore per le decisioni non di design): accettata; D19 aggiornato nel design doc. Segnalata dalla review di conformità.

### D12 · T29 · Il test della media query guarda il CSS fuori dalle media query   [accettata]
Il design dice: D35: `sb-choice--4` ha lo stesso ripiego a una colonna di `sb-choice--3` su schermo stretto.
La realtà: nel test congelato `web/src/screens/settingsProviders.test.ts` `css.split("@media")` restituisce per primo il CSS prima di ogni media query, che contiene già `.sb-choice--3` e `1fr` (in `minmax(0, 1fr)`): il test controlla quel pezzo invece della media query e non può passare.
Proposta: cercare, tra i pezzi dopo il primo, la media query in cui `.sb-choice--3` passa a `grid-template-columns: 1fr`, e lì controllare `.sb-choice--4` (anche un pezzo successivo a una media query contiene le regole di base fino alla media query seguente); il resto del test non cambia.
Impatto: T29.
Decisione (master, 2026-11-28, con l'approvazione anticipata dell'autore per le correzioni ovvie ai test): accettata. Il design doc non cambia.

### D13 · T40 · Il test dei 10 Rec ne costruisce 9   [accettata]
Il design dice: caso di Test "`runWriter`": run con 10 raccomandazioni, un solo statement con 10 `Rec`.
La realtà: nel test congelato `web/src/core/runWriter.test.ts` `withTenRecs` prende i work della fixture esclusi i 3 seed; la fixture ne ha 12, quindi i Rec sono 9 e due test ("parte in un solo statement", "nello store restano il run, 10 Rec") non possono passare con nessuna implementazione. Con 10 work distinti (copia temporanea del test, poi cancellata) passano tutti e 10.
Proposta: in `withTenRecs` prendere i primi 10 work della fixture senza escludere i seed (`snap.works.map((w) => w.key).slice(0, 10)`); ciò che il test controlla non cambia.
Impatto: T40, e a cascata tutti i ticket che dipendono da T40.
Decisione dell'autore (2026-11-28): accettata, correggere il test. Il design doc non cambia.

### D14 · T41 · Il limite di 50 dello storico vale per le sessioni   [accettata]
Il design dice: D13, Letture › Storico: una query sulle righe sessione-run con `LIMIT 50`.
La realtà: una sessione "entrambi" ha due run, quindi la query di D13 restituirebbe al massimo 25 sessioni di quel tipo, mentre T41-A3 chiede 50 sessioni.
Proposta: limitare a 50 le sessioni (ordinate per `at`) e raccogliere poi gli algoritmi dei loro run; il test congelato di T41 lo verifica con 52 sessioni a due run.
Impatto: T41.
Decisione (master, 2026-11-28, con l'approvazione anticipata dell'autore per le decisioni non di design): accettata; D13 aggiornato nel design doc. Segnalata dall'agente dei test.

### D15 · T44 · Il test del reimport non compila: manca `intent`   [accettata]
Il design dice: `SessionInput.intent` è obbligatorio (Fondamenta comuni › Ingresso: SessionInput).
La realtà: il test congelato `web/src/core/relateReimport.test.ts` (78de8f4) costruisce un `SessionInput` senza `intent`; vitest passa (non controlla i tipi), ma `npm run build` fallisce con TS2741 alla riga 54. Il master non aveva lanciato la build prima di congelare i test.
Proposta: aggiungere `intent: ""` al dato del test, come in `web/src/check/runWriterCases.ts`, e congelarlo di nuovo; nessun cambio al codice né al design.
Impatto: T44.
Decisione (autore, 2026-12-03): accettata; test corretto e congelato di nuovo.

### D16 · T45 · Il test dell'export ignora che un "mi piace" entra in libreria   [accettata]
Il design dice: Memoria delle sessioni › Ciclo dei seed, punto 3: un "mi piace" su una raccomandazione aggiunge il libro alla libreria (`CANDIDATE` con `source: "like"`, D13); così fa `addFeedback` da T42.
La realtà: il test congelato `web/src/core/relateForget.test.ts` (477a373) dà un "mi piace" al consiglio OL6W e poi si aspetta che l'export abbia in libreria solo OL1W e OL2W; l'export restituisce OL1W, OL2W e OL6W, come vuole il design.
Proposta: nel test, libreria attesa `["OL1W", "OL2W", "OL6W"]`; nessun cambio al codice né al design.
Impatto: T45.
Decisione (autore, 2026-12-03): accettata; test corretto e congelato di nuovo.

### D17 · T46 · Due test del profilo sono sbagliati   [accettata]
Il design dice: un giudizio vale su un `Rec` salvato (T42: `addFeedback` rifiuta un `Rec` che non è nello store); il confronto "i risultati degli algoritmi non cambiano" (T46-A2) riguarda i consigli, non l'ora del run.
La realtà: nel test congelato `web/src/core/profileEvidence.test.ts` (c586dd8): (1) "T46-A1 un consiglio non piaciuto non entra nel conteggio" dà un "non mi piace" al quarto consiglio, che `likedWorld` non ha scritto nello store (scrive solo i primi tre), quindi `addFeedback` lancia "not saved on this device"; (2) "T46-A2 nascondere un subject non cambia i risultati degli algoritmi" confronta due run di Pixie con `toEqual` senza fissare l'orologio (`ctx.now`), e `run.started_at` differisce di qualche millisecondo. Segnalata da Antigravity e verificata dal master.
Proposta: (1) in `likedWorld` scrivere nel run anche il quarto consiglio (con il suo cammino) e dare "mi piace" solo ai primi tre, così il "non mi piace" va su un `Rec` salvato; (2) passare `now: () => 0` nel contesto di `pixieRun`. Nessun cambio al codice né al design.
Impatto: T46.
Decisione (autore, 2026-12-03): accettata; test corretti e congelati di nuovo.


### D18 · T53 · I test vecchi verificano ancora WebLLM   [accettata]
Il design dice: D14 › WebLLM: tolto (decisione dell'autore, 3 dicembre); `provider` vale `openrouter`, `ollama`, `openai-compatible` o `none`. T53 chiede che WebLLM, la sua pagina di prova e la dipendenza spariscano, e che Impostazioni e onboarding offrano OpenRouter, Ollama, "Custom endpoint" e "nessuno".
La realtà: alcuni test congelati di T29, T31 e T32 verificano proprio WebLLM, quindi con T53 non possono passare. `web/src/core/llmWebllm.test.ts`, `llmWebllmLimits.test.ts` e `web/src/check/webllmCheck.test.ts` provano il motore e la pagina che si tolgono. `consent.test.ts` (2 righe), `privacyState.test.ts` (1 riga) e `llmSafety.test.ts` (1 riga) usano `provider: "webllm"`. `settingsProviders.test.ts` si aspetta gli id `openrouter, ollama, openai-compatible, webllm`.
Proposta: cancellare i tre file che provano solo WebLLM; togliere le righe con `webllm` dagli altri tre (il resto non cambia; in `consent.test.ts` il titolo "ollama e webllm locali" diventa "ollama locale"); in `settingsProviders.test.ts` aspettarsi gli id `openrouter, ollama, openai-compatible, none` (la griglia resta a quattro scelte, `sb-choice--4`, come in D35).
Impatto: solo T53. Il design doc non cambia.
Decisione (autore, 2026-12-03): accettata la proposta ("easier is better" per i test): cancellati i tre file che provano solo WebLLM, tolte le righe con `webllm` dagli altri tre, id attesi in `settingsProviders.test.ts` aggiornati. Il design doc non cambia.

### D19 · T69 · Un test congelato si aspetta "EN" per libri che non sono in inglese   [accettata]
Il design dice: D45, ogni riga della lista mostra la sigla della lingua del libro (T69-A1).
La realtà: il test "T69-A1 la riga mostra copertina, titolo, autore, anno e sigla lingua" (`web/src/core/suggestions.catalogue.test.ts`, riga 112) prende i primi due libri del catalogo di prova, OL10W (tedesco) e OL5W (italiano), e controlla che la pagina contenga "EN". L'app mostra giustamente "DE" e "IT", quindi il test non può passare senza mostrare una sigla falsa. Gli altri 23 test di T69 passano con il codice di Antigravity.
Proposta: correggere solo quella riga del test, controllando "DE" e "IT" (le sigle vere dei due libri), poi riapplicare il lavoro salvato, verificarlo e passare alla review.
Impatto: T69 (in attesa) e T70, che dipende da T69.
Decisione (autore, 2026-12-04): accettata la proposta (opzione A). Il design doc non cambia.
