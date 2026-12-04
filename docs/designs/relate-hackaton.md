# Relate Hackathon — Book recommender su grafo: documento di progetto

26 novembre 2026 · aggiornato il 27 novembre · @Carlo Bianchi

## Idea e confini

### Problema e obiettivi

Un recommender di libri usciti negli ultimi anni (da 2 a 5, secondo la mole dei dati: vedi Perimetro) che calcola nel browser: grafo, profilo e Pixie restano sul dispositivo, mentre ToG e le spiegazioni LLM usano l'endpoint scelto dall'utente. Pitch, in inglese come tutto il prodotto: *"Recent books picked for you. Pixie runs entirely on your device; ToG and LLM explanations are optional and send data only to the service you choose."*

L'utente parte in uno di due modi: racconta cosa ha voglia di leggere, come a un libraio, oppure indica libri che gli sono già piaciuti. Da qui nasce l'insieme Q dei seed; poi lancia Pixie, ToG o entrambi e riceve raccomandazioni spiegate. Mentre l'algoritmo lavora, la UI mostra sul grafo gli archi percorsi, i nodi visitati e i rami potati.

Il progetto confronta due famiglie sullo stesso grafo e sugli stessi seed: Pixie, una random walk che funziona senza LLM, e un agente in stile Think-on-Graph che ragiona con query Cypher. Le sessioni restano in Relate come grafo, così i due approcci si confrontano nel tempo.

**Questo documento è la fonte di verità del progetto.** Sostituisce il piano dell'hackathon, la specifica del grafo, la specifica di Pixie e quella dell'agente ToG. Dove dicevano cose diverse vale questo; le contraddizioni risolte stanno in Decisioni fissate.

**Obiettivi** (dalle righe sopra)

- Raccomandare libri recenti, spiegati con prove del grafo, con grafo e algoritmi nel browser; le chiamate LLM vanno all'endpoint scelto.
- Confrontare Pixie e ToG sullo stesso grafo e sugli stessi seed.
- Misurare se il grafo aggiunge qualcosa alla sola similarità dei testi (vedi Valutazione).
- Conservare le sessioni in Relate, così il confronto si rivede nel tempo e i giudici lo ispezionano.

### Vincoli

- **Scadenza:** 11 dicembre 2026, 18:00 PST (03:00 del 12 dicembre in Italia). Sedici giorni di calendario, dal 26 novembre all'11 dicembre.
- **Un solo utente:** il grafo contiene solo libri e i nodi che li raggruppano. Niente collaborative filtering, niente modelli allenati sulle interazioni.
- **Relate nel browser:** Relate è un database a grafo interrogato in Cypher. La sua build WASM non apre file `.rl` e non legge Parquet. Lo store vive in OPFS, aperto da un solo worker dedicato, e si carica da uno snapshot JSON. La documentazione WASM indica ricerca vettoriale e full-text (verifica nello spike, D10).
- **Browser:** la documentazione di Relate WASM indica solo Chrome; lo si dichiara nel README e nel video.
- **Lingua del prodotto.** Vincolo: tutto il prodotto è in inglese (UI, template delle spiegazioni, prompt, risposte dell'LLM, README, video), perché l'hackathon è in inglese. Questo documento resta in italiano.
- **Concorso:** repo GitHub pubblico con topic `relate` e `relate-neo4j-hackathon`, README che spiega storage e modello del grafo, store persistente ispezionabile, video demo di 1–2 minuti.

### Non-obiettivi

Raccolti dalle decisioni sotto.

- Raccomandazioni per più utenti, collaborative filtering o modelli allenati sulle interazioni.
- Libri usciti prima della finestra scelta, che va al massimo a 5 anni (dal 2022).
- Similarità tra grafi e una terza famiglia di algoritmi (vedi Decisioni fissate e Considerati e scartati).
- Browser diversi da Chrome.

[Regole dell'hackathon](https://relate.devpost.com) · [Dump Open Library](https://openlibrary.org/developers/dumps) · [Relate nel browser](https://relatedb.ai/docs/get-started/browser/) · [API WASM](https://relatedb.ai/docs/reference/api/wasm/)

## Decisioni fissate

I quattro documenti di partenza si contraddicevano in tredici punti, e tre decisioni sono arrivate dopo: le ultime due righe (la discussione del 26 novembre e una proposta successiva) e la finestra variabile nella riga Perimetro (27 novembre). Questa tabella dice come sono stati chiusi tutti; il resto del documento li dà per acquisiti.

| Tema | Prima | Decisione |
| --- | --- | --- |
| LLM sopra Pixie | Pixie: solo WebLLM locale. Piano: tutto via OpenRouter | Un solo client OpenAI-compatibile per tutte le funzioni LLM: OpenRouter nella demo, endpoint configurabile verso Ollama o un altro URL compatibile (WebLLM tolto il 3 dicembre, D14). Su Pixie la spiegazione di default è il template; l'LLM si usa solo con la chiave e con un avviso in UI, perché i titoli dei seed escono dal dispositivo |
| Perimetro | Grafo: tutti i work 2025–2026. Piano: filtro di qualità e fino a 5 anni | Entrano i work con descrizione e almeno 3 subject usciti in una finestra variabile, da 2 a 5 anni (2025–2026 al minimo, 2022–2026 al massimo): la più larga che tiene il grafo potato sotto il limite di dimensione (Parametri). Decisione dell'autore del 27 novembre, che cambia i documenti di partenza. Il nome di versione segue la finestra |
| Lingua dello schema | Specifiche in italiano (Libro, SCRITTO\_DA), piano in inglese (Work) | Tutto in inglese: label, relazioni, proprietà, codice. I giudici ispezionano lo store e leggono il README in inglese. Anche la UI, i template e i prompt sono in inglese (vedi Vincoli) |
| Output degli algoritmi | Pixie: cammini e affermazioni con id. ToG: spiegazione libera | Un solo contratto di output (`RunResult`) per entrambi, con cammini, affermazioni, controllo delle citazioni e template di ripiego |
| Grafo letto da Pixie | Pixie: CSR di tutto il grafo. Piano: vicinato dei seed letto da Relate | CSR (lista di adiacenza compressa) di tutto il grafo potato, costruita una volta per versione e salvata in OPFS. Con qualche decina di migliaia di nodi dovrebbe pesare pochi MB (si misura dopo la build), e la walk con restart dovrebbe uscire dal vicinato dei seed. Ripiego, se il grafo risulta grande: vicinato a 2 meta-hop dai seed |
| Spiegazione di Pixie | Piano: "i percorsi più visitati" | Cammini minimi seed–libro pesati dall'uso della walk, come nella specifica di Pixie |
| Passo di ToG | Piano: l'LLM sceglie relazioni ed entità, profondità 2–3 | Ponti (tipo di relazione + nodo B), D = 2 meta-hop (un meta-hop è il passo Work → nodo B → Work), N = 3, come nella specifica di ToG di partenza; il paper usa Dmax = 3 |
| "Non mi piace" | Solo ToG lo metteva in `visti` (ora `seen`) | Un insieme di esclusioni comune: entrambi gli algoritmi lo tolgono dai risultati |
| Lingue e generi | Pixie: preferenze dell'utente. ToG: intento ricavato dai seed | Un profilo comune con lingue, generi e modalità lingua. ToG li mette nell'intento; il filtro *hard* sulla lingua vale per entrambi nel post-filtro comune |
| Luoghi ed epoche | Piano: nel grafo. Grafo: solo subject | Nella v1 solo il campo `subjects`. Luoghi ed epoche entrano come Subject con `kind` solo se lo spike mostra subject scarsi |
| Grado e etichetta dei B | ToG: `grado` solo su Autore e Subject, nome o etichetta | Ogni nodo B ha `label` e `degree`, calcolati nella build dopo il pruning |
| Valutazione | Pixie: metà lista come Q. Piano: leave-one-out | Un protocollo comune su liste tenute fuori dal grafo di valutazione, Recall@10 per Pixie, ToG e una baseline senza grafo, confrontati sulle stesse liste |
| Similarità tra grafi | Grafo: "se resta nel piano". Piano: scartata | Fuori dal progetto, anche dalla build offline (niente grafi per libro né kernel di Weisfeiler-Lehman). Resta nel README come lavoro futuro |
| Ricerca dei seed | Grafo: full-text sul titolo. Discussione del 26 nov: anche semantica | Due modalità di ingresso, a scelta dell'utente: per gusto (testo libero e ricerca semantica) e dai miei libri (Q indicato dall'utente). Cambiano solo seed e intento; gli algoritmi restano uguali |
| Embedding e LDA | Proposta: sostituire LDA con gli embedding anche nel pruning | LDA resta nel pruning, per tenere Pixie il più vicino possibile al paper. Gli embedding delle descrizioni servono a ricerca per gusto, pre-filtro di ToG, diversità dei risultati, baseline di valutazione e build |

## Architettura

Il lavoro pesante si fa una volta offline in Python; nel browser girano due worker e la UI. Dal dispositivo escono solo le chiamate LLM e i download di snapshot e modelli, senza dati dell'utente (tabella sotto).

&#91;embedded content: architettura · build offline, due worker nel browser, LLM opzionale\]

Solo il worker Relate può tenere aperto lo store, quindi il main thread fa da ponte. Il worker degli algoritmi tiene `graphIndex` in memoria ed esegue Pixie, ToG, la pipeline comune e l'encoder delle query (transformers.js). Stack: app statica Vite in TypeScript, sigma.js per il grafo, Python per la build.

### Cosa esce dal dispositivo

| Funzione | Cosa esce | Verso |
| --- | --- | --- |
| Pixie con template | Niente | — |
| Explainer LLM su Pixie | Vista ridotta dei top-k: titoli, autori, `blurb`, seed, affermazioni | Endpoint LLM configurato |
| ToG | Intento, titoli dei seed, cammini, candidati con `blurb` | Endpoint LLM configurato |
| Memoria dell'agente | Riassunto delle sessioni passate | Endpoint LLM configurato |
| Ricerca per gusto | Niente: la query si incorpora nel browser. Con ToG il testo va comunque nel prompt come intento | — |
| Download del modello (encoder al primo uso della modalità per gusto) | Nessun dato dell'utente; il servizio vede l'indirizzo IP e che il modello è stato chiesto | Hugging Face |

Nella demo l'endpoint è OpenRouter, e la UI lo dice prima della prima chiamata. Con un endpoint che gira sul dispositivo (Ollama in locale) le righe verso l'endpoint LLM si svuotano; Chrome chiede il permesso di accedere alla rete locale per Ollama: è la sezione "Privacy e modalità locale" del README.

**Sicurezza.** La chiave LLM la porta l'utente e resta nel browser: non entra nel repo, negli snapshot, nello store né nel `.rl` (D14). Titoli, descrizioni e nomi delle liste di Open Library sono scritti da utenti e non sono fidati: nei prompt stanno in un blocco di dati separato dalle istruzioni, ogni id restituito dall'LLM passa il controllo contro i candidati, e la UI mostra testo del catalogo e risposte dell'LLM come testo semplice, mai come HTML (D16).

## Il grafo

Un solo grafo bipartito tra libri e gruppi di libri, costruito offline dai dump di Open Library e potato come nel paper di Pixie, alimenta entrambi gli algoritmi. La build ne produce tre varianti: il **grafo della demo**, con tutte le liste; il **grafo di valutazione**, uguale ma senza le liste di test; e lo stesso grafo di valutazione senza il taglio degli hub. Le ultime due le legge solo la pagina di valutazione (vedi Valutazione). Gli snapshot distribuiti al browser non contengono dati utente; il file `.rl` del repo aggiunge solo le sessioni demo registrate (vedi Memoria delle sessioni).

### Sorgente

Servono quattro dump mensili, più un quinto solo se lo spike lo chiede. In Open Library un *work* è il libro astratto e ogni *edition* è una sua pubblicazione, con lingua e data; le chiavi finiscono per W (work), M (edition), A (autore) e L (lista). Quasi tutti i dump sono TSV con cinque colonne (type, key, revision, last\_modified, JSON) e il record completo nella colonna JSON.

| Dump | Dimensione circa | Cosa ci prendiamo |
| --- | --- | --- |
| Works | 2,9 GB | Titolo, autori, subject, descrizione |
| Editions | 9,2 GB | Lingue e date di pubblicazione |
| Authors | 0,5 GB | Nomi degli autori |
| Lists | 30 MB | Liste create dagli utenti |
| Reading log | da verificare | Gli scaffali degli utenti (vuole leggere, sta leggendo, letto). Solo se serve il filtro "presente nel reading log": tenere i work che almeno un utente ha messo su uno scaffale |

### Perimetro

1. **Anno.** L'anno di un work è il più vecchio tra gli anni delle sue edition e la data di prima pubblicazione registrata sul work (`first_publish_date`, se c'è). Il work entra se quell'anno cade nella finestra (sotto): così un libro la cui sola edition registrata è una ristampa recente esce dal perimetro, se il work riporta la data originale. Le date sono testo libero: un parser estrae l'anno e scarta quelle illeggibili. Dove stanno date e lingue (edition o work), e quanti work cambiano anno usando anche la prima pubblicazione, si verifica nello spike.
2. **Qualità.** Il work deve avere una descrizione e almeno 3 subject.
3. **Gruppi.** Autori, subject e liste entrano solo se toccano almeno un work del perimetro. Gli archi verso libri più vecchi si perdono, quindi una lista con un solo libro nella finestra sparisce.
4. **Liste di test.** Le liste scelte per la valutazione restano fuori dal grafo di valutazione; il grafo della demo le contiene (vedi Valutazione).

**Finestra variabile.** La finestra va da 2 a 5 anni, contando all'indietro dal 2026 (2025–2026, 2024–2026, 2023–2026, 2022–2026). Si sceglie la più larga per cui il grafo potato resta sotto il limite di dimensione dei Parametri; più dati danno più cammini, il limite tiene leggeri la CSR e il primo avvio. Se già la finestra di 2 anni supera il limite, si aggiunge il filtro sul reading log. Obiettivo: qualche decina di migliaia di nodi.

### Schema

Quattro tipi di nodo del catalogo (più il nodo `CatalogVersion`, sotto) e tre relazioni, tutte da un `Work` verso un nodo che lo raggruppa. Autore, Subject e Lista si chiamano insieme **B**. ToG legge direzione e nome delle relazioni; Pixie le tratta come non orientate.

| Nodo | `key` | Proprietà |
| --- | --- | --- |
| `Work` | Chiave work OL, es. `OL123W` | `title`, `first_year`, `languages`, `genre`, `blurb`, `authors` (nomi, per la UI), embedding (int8) |
| `Author` | `author:OL9A` | `label` (nome), `degree` |
| `Subject` | `subject:space_opera` (stringa normalizzata) | `label` (etichetta originale), `degree` |
| `List` | `list:OL77L` | `label` (nome della lista), `degree` (libri nella lista) |

| Relazione | Da → a | Significato |
| --- | --- | --- |
| `WRITTEN_BY` | Work → Author | L'autore compare tra gli autori del work |
| `HAS_SUBJECT` | Work → Subject | Il subject compare tra i subject del work |
| `IN_LIST` | Work → List | Il libro è in una lista utente |

Le chiavi dei B hanno il prefisso del tipo, così una sola proprietà `key` identifica qualsiasi nodo e gli stessi id compaiono nell'output degli algoritmi. `blurb` sono le prime righe della descrizione (circa 300 caratteri): serve alla UI e ai prompt di ToG. Un nodo `(:CatalogVersion {version, built_at, max_work_degree})` dice quale snapshot è caricato.

### Attributi derivati

- **Lingue.** L'insieme delle lingue di tutte le edition del work. Un work senza edition con lingua ha `languages = []` e conta come "lingua sconosciuta": in modalità *hard* esce dai risultati, in *soft* il suo arco prende β\_lang.
- **Genere.** Uno per libro, da una lista corta e fissa (i 12 generi del prototipo, elencati in D6), ricavato dai subject con una mappatura costruita anche con gli embedding delle etichette. Non è un nodo. Senza corrispondenze vale `other`.
- **Topic.** LDA (Latent Dirichlet Allocation) a 50 topic su descrizione e subject. Il vettore di un B è la media dei vettori dei suoi libri. Serve solo al pruning, come nel paper di Pixie, e quindi resta nella build: non entra nello snapshot né nello store, per tenere leggero il primo avvio.
- **Embedding.** Un modello di sentence embedding piccolo e multilingue incorpora titolo e descrizione di ogni work; lo stesso modello gira nel browser per le query. Vettori normalizzati, quantizzati a int8 e codificati in base64 nello snapshot. Servono alla ricerca per gusto, al pre-filtro di ToG, alla diversità dei risultati, alla baseline di valutazione e, nella build, a normalizzare i subject e a mapparli sui generi.
- **Grado.** `degree` di ogni B e `max_work_degree` (la C di Pixie) si calcolano dopo il pruning.

### Pruning

Dal paper di Pixie si tiene il taglio degli hub, con una pulizia prima e dopo. Nel [paper](https://arxiv.org/abs/1711.07601) potare migliora la qualità, non solo la velocità: sul grafo di Pinterest gli autori riportano un F1 più alto del 58%. Sul nostro grafo l'effetto si misura in valutazione, confrontando Pixie con e senza il taglio degli hub. Il secondo taglio del paper, quello degli archi per similarità, è fuori (vedi Considerati e scartati): con i 3–10 archi per libro attesi non toglierebbe quasi nulla (stima; la distribuzione dei gradi si misura nello spike).

1. **Pulizia.** Via i B con un solo libro: non collegano due libri.
2. **Hub B per entropia.** Si calcola l'entropia del vettore di topic di ogni Subject e List rimasto e si rimuove il 10% con entropia più alta, con i suoi archi. Gli autori sono esclusi dal taglio: l'autore è il segnale più forte e il grafo del paper non aveva autori. Dovrebbero cadere soprattutto subject generici ("Fiction", "Accessible book") e liste molto miste.
3. **Pulizia.** Via i nodi rimasti senza archi e i B con un solo libro.

```latex
H(b) = -\sum_{k} \theta_k(b) \log \theta_k(b)
```

Pixie e ToG vedono solo grafi potati: nella demo il grafo della demo, nella valutazione il grafo di valutazione.

### Build e consegna

1. **Build offline (Python):** dump → perimetro → attributi derivati ed embedding → pruning → gradi → export.
2. **Export:** uno snapshot JSON per il browser con il grafo della demo, due snapshot dei grafi di valutazione (con e senza taglio degli hub) letti solo dalla pagina di valutazione, e un file `.rl` per il repo, con il grafo della demo e le sessioni demo registrate. Lo strumento che scrive il `.rl` e il ripiego se manca sono in D17. Ogni build ha un nome di versione, per esempio `ol-2023-2026-v1`, che compare nell'output di ogni run.
3. **Primo avvio:** il browser scarica lo snapshot, lo importa in `opfs://books` dentro il worker Relate e crea l'indice full-text su titolo e autori e l'indice vettoriale sugli embedding. Da quel momento Pixie, la ricerca per titolo e la spiegazione a template funzionano offline; la ricerca per gusto anche, dopo che il suo modello è stato scaricato una volta; le funzioni LLM richiedono l'endpoint configurato.
4. **Nuova versione:** non c'è aggiornamento in place. Una nuova versione cancella tutto il catalogo e lo reimporta; il sottografo utente resta e i suoi archi verso il catalogo si ricreano per chiave, da un backup scritto in OPFS prima della cancellazione (vedi Memoria delle sessioni e D24). `CatalogVersion` si scrive per ultimo: se all'avvio manca, l'import non è finito e riparte.

La ricerca per titolo e autore usa l'indice full-text, quella per gusto l'indice vettoriale con l'encoder nel browser (vedi Fondamenta comuni). Gli embedding int8 aggiungono circa mezzo KB per libro allo snapshot: la dimensione reale si misura dopo la build.

## Fondamenta comuni a Pixie e ToG

Pixie e ToG cambiano soprattutto nel modo in cui trovano i candidati; le poche altre differenze (ordine dei risultati, uso di `mmr`, chiamata che scrive la spiegazione) sono indicate nelle sezioni sotto. Ingresso, esclusioni, post-filtro, prove, spiegazione, contratto di output, memoria e visualizzazione sono un solo codice: le differenze tra i risultati dei due algoritmi dipendono solo dall'algoritmo.

&#91;embedded content: pipeline di un run · un solo passo specifico dell'algoritmo\]

Ogni run attraversa la stessa pipeline; il riquadro Algoritmo è l'unico con due implementazioni intere.

### Moduli condivisi

| Modulo | Cosa fa | Pixie lo usa per | ToG lo usa per |
| --- | --- | --- | --- |
| `relate` | Unico worker che apre `opfs://books`; query Cypher e scritture batch con `UNWIND` | Niente: legge `graphIndex`, costruito dallo snapshot | Ricerca dei ponti e dei libri a ogni meta-hop |
| `graphIndex` | Grafo potato in memoria: CSR in typed array, mappe `key` ↔ indice, lingue come bitmask, genere, label, embedding in Int8Array. Salvato in OPFS per versione | Walk e pesi degli archi | Coseno del pre-filtro, centroide, etichette nei prompt |
| `session` | Costruisce `SessionInput` (sotto) | Budget per seed e pesi | Intento, seed di partenza, `seen` |
| `postfilter` | Esclusioni, filtro *hard*, top-k, score normalizzato | Sì | Sì |
| `evidence` | Cammini di al massimo 4 archi e affermazioni | Cammini minimi pesati dalla walk | Cammini del beam |
| `pathText` | Scrive un cammino in linguaggio naturale: *Book A —written by→ Author X ←written by— Book B* | Prompt dell'explainer | Prompt di ogni chiamata |
| `explainer` | Template e LLM con controllo delle citazioni | Spiegazione | Spiegazione nella chiamata finale |
| `llm` | Client OpenAI-compatibile, JSON mode, scarto degli id sconosciuti | Explainer opzionale | Tutte le chiamate |
| `runWriter` | Scrive un `RunResult` in Relate in un solo statement | Sì | Sì, più gli `Step` |
| `vizEvents` | Eventi per la UI del run | — (le visite non si mostrano più, D22) | Frontiera e potature, per il pannello dei passi |
| `eval` | Split delle liste e Recall@10 | Sì | Sì |
| `encoder` | Embedding della query nel browser con transformers.js, stesso modello della build; caricato al primo uso della modalità per gusto | Solo tramite i seed (modalità per gusto) | Vettore di riferimento del pre-filtro (modalità per gusto) |
| `mmr` | Selezione diversificata sugli embedding: scelta dei seed per gusto e diversità dei risultati | Top-k finali | Pool prima della chiamata finale |

### Due modalità di ingresso

A ogni sessione l'utente sceglie come costruire Q. Sono due casi d'uso diversi: nel primo chiede consiglio come a un libraio ("what would you suggest, this is how I feel today, you choose"); nel secondo vuole altri libri simili a quelli che conosce già. Le modalità cambiano solo i seed e l'intento: dal `SessionInput` in poi la pipeline è identica.

| Aspetto | Per gusto (`taste`) | Dai miei libri (`seeds`) |
| --- | --- | --- |
| Cosa fa l'utente | Scrive cosa ha voglia di leggere, anche in modo vago: "I feel down today, what should I read to feel less alone?" | Indica libri che gli sono già piaciuti, in ordine di preferenza |
| Come nasce Q | L'encoder nel browser incorpora il testo; l'indice vettoriale restituisce i 50 libri più vicini; `mmr` ne sceglie \|Q\| diversi tra loro | L'utente li sceglie dalla sua libreria o con la ricerca full-text su titolo e autore |
| Ordine di Q | Quello della selezione MMR | Quello di preferenza dell'utente |
| Intento | Il testo dell'utente | Titoli dei seed, generi e lingue scelti |
| Controllo | L'utente vede i seed proposti e può toglierne prima di lanciare | L'utente decide tutto |
| Cold start | Non serve storia: basta una frase (la qualità si controlla solo a mano, vedi Valutazione) | Servono almeno 3 libri noti |

Per la scelta dei seed la query non esce dal dispositivo: l'encoder gira nel browser con lo stesso modello usato nella build. Se poi si lancia ToG, il testo dell'utente entra nei prompt come intento (vedi Cosa esce dal dispositivo).

### Ingresso: SessionInput

Una sessione costruisce un solo `SessionInput` e lo passa identico a entrambi gli algoritmi.

- `mode`: `taste` (per gusto) o `seeds` (dai miei libri).
- `query` e `query_vector`: il testo dell'utente e il suo embedding, solo in modalità `taste`.
- `seeds`: Q ordinato, per preferenza in `seeds` e per selezione MMR in `taste`. |Q| = 3 di default, uguale all'ampiezza N del beam di ToG: così Pixie e ToG partono dagli stessi seed e ToG non fa la chiamata di scelta. Resta un iperparametro tra 3 e 10; con |Q| > N i seed dei due algoritmi non coincidono più e il confronto vale meno. Ogni seed ha un peso lineare per posizione (formula sotto); con |Q| = 3: 0,50 · 0,33 · 0,17.
- `languages` e `language_mode`: una o più lingue, *soft* (solo peso) o *hard* (peso più filtro finale).
- `genres`: uno o più, sempre solo come peso o come contesto.
- `exclude`: Q, i libri della libreria dell'utente (scelti all'onboarding o con "mi piace") e i libri con "non mi piace": l'app non raccomanda i libri della libreria né quelli marcati "non mi piace". In valutazione non c'è libreria, quindi `exclude` è solo Q. ToG lo usa come `seen` iniziale, Pixie solo nel post-filtro.
- `intent`: in `taste` è il testo dell'utente; in `seeds` si costruisce da titoli dei seed, generi e lingue. Lo leggono solo i prompt di ToG: l'explainer di Pixie lavora sulle affermazioni e non lo riceve.
- `graph_version`: la versione del catalogo caricato.

```latex
w_i = \frac{|Q| - i + 1}{|Q|\,(|Q| + 1)/2}, \qquad i = 1, \dots, |Q|
```

### Interfaccia degli algoritmi

Ogni algoritmo è una funzione `run(input, ctx) → Candidate[]`, con `ctx = {graphIndex, relate, llm, emit}`. Tutto ciò che viene dopo lavora solo sui `Candidate`.

| Campo di `Candidate` | Pixie | ToG |
| --- | --- | --- |
| `score` | V\[p\] dopo il multi-hit booster | Punteggio del cammino migliore (media geometrica dei punteggi di ponti e libri lungo il beam) |
| `seedWeight[q]` | √V\_q\[p\] | Somma dei punteggi dei cammini che partono da q |
| `via[b]` | Σ\_q T\[q, b, p\] | Numero di cammini del pool che passano per b |
| `paths` | Vuoto: li trova `evidence` | I cammini del beam che arrivano a p |
| Ordine | Per `score` | Quello della chiamata finale |

La quota di un seed è share(q, p) = seedWeight\[q\] / Σ\_r seedWeight\[r\]. Un seed contribuisce se share ≥ τ, con la stessa regola per entrambi.

### Post-filtro comune

1. Togli i libri in `exclude`.
2. Solo in modalità *hard*: togli i libri senza un'edition in una lingua scelta. Gli algoritmi possono comunque passarci attraverso.
3. Normalizza: score(p) = score grezzo / score grezzo massimo tra i libri rimasti, così ogni score sta tra 0 e 1 per entrambi gli algoritmi.
4. Scegli i k libri con diversità. Pixie passa i primi 3k per score a `mmr`. ToG ha già fatto i passi 1–4 sul suo pool prima della chiamata finale (vedi Uscita di ToG), quindi qui tiene l'ordine di quella chiamata e i passi 1–2 sono solo una rete di sicurezza.

Se dopo i filtri restano meno di k libri, si mostrano quelli che ci sono.

Pixie aggiunge prima una soglia sua (V\[p\] ≥ n\_v), descritta nella sua sezione.

`mmr` sceglie un libro alla volta: quello che massimizza lo score normalizzato meno la somiglianza con i libri già scelti, misurata sugli embedding (Maximal Marginal Relevance). Serve a evitare dieci libri della stessa serie o dello stesso autore. Lo stesso modulo sceglie i seed nella modalità per gusto, con la somiglianza alla query al posto dello score.

```latex
\mathrm{MMR}(p) = \lambda \, \mathrm{score}(p) - (1 - \lambda) \max_{s \in S} \cos(e_p, e_s)
```

### Prove: cammini e affermazioni

Nessuna affermazione si basa sui soli contatori o sul giudizio dell'LLM: ognuna punta a un cammino reale nel grafo potato, lungo al massimo 4 archi.

| Cammino | `kind` | `hint` |
| --- | --- | --- |
| q – Author – p | `same_author` | same author as A |
| q – Subject – p | `shared_subject` | shares the subject S with A |
| q – List – p | `same_list` | is in the list L with A |
| q – B – x – B' – p | `indirect` | connected to A through X |

La stessa funzione `claimsFromPath` genera le affermazioni per entrambi; cambia solo da dove arrivano i cammini. Pixie li cerca dopo la walk, ToG usa quelli che il beam ha già percorso. Per ogni libro si tengono al massimo 2 cammini, i più pesanti. Un seed che contribuisce senza cammini entro 4 archi resta tra i contributori ma senza affermazioni.

### Spiegazione

Le varianti partono dalle stesse affermazioni. Il template le mette in frase con regole fisse; l'LLM le racconta ma può citare solo quelle. Il template è anche il ripiego quando l'LLM non passa i controlli.

**Template, senza LLM.** Con due o più seed che contribuiscono: "Because you chose A and B"; con uno: "Because you chose A". Poi l'`hint` dell'affermazione con il cammino più pesante. Fedeltà 1 per costruzione: è il riferimento per misurare l'LLM.

**LLM.**

1. Input: la vista ridotta della raccomandazione, cioè titolo, autori, `blurb`, seed con share, `via` e `claims` con i loro id. Niente `params` né profilo completo.
2. Istruzione: una o due frasi in inglese, solo con le affermazioni fornite, ognuna chiusa dagli id che la sostengono, per esempio \[c1\].
3. Output: `{"text": "...", "cited": ["c1", "c2"]}`.
4. Controlli: ogni frase cita almeno un id e tutti gli id esistono. Se un controllo fallisce, per quel libro si mostra il template.

Pixie fa una sola chiamata per tutti i top-k, e solo se è configurato un endpoint LLM. ToG non aggiunge chiamate: la sua chiamata finale sceglie i top-k e restituisce per ciascuno `text` e `cited`, con nel prompt le affermazioni di ogni candidato del pool.

**Fedeltà dell'LLM**, misurata uguale per i due algoritmi:

- *Citazioni valide:* quota di frasi con almeno un id esistente. Automatica.
- *Supporto:* quota di frasi in cui le affermazioni citate sostengono davvero ciò che la frase dice. A mano su un campione o con un modello NLI (inferenza testuale).

### Contratto di output: RunResult

Ogni run produce un solo oggetto JSON, che serve l'interfaccia, l'LLM, la visualizzazione e la memoria. Le parti specifiche dell'algoritmo stanno solo in `params` e `trace`.

```json
{
  "run": {
    "id": "run_20261205_01",
    "algo": "pixie",
    "graph_version": "ol-2023-2026-v1",
    "params": {"N": 100000, "alpha": 0.5, "n_p": 500, "n_v": 4, "beta_lang": 0.25, "beta_genre": 0.25, "tau": 0.15, "k": 10, "lambda": 0.7, "rng_seed": 42},
    "started_at": "2026-12-05T10:00:00Z",
    "duration_ms": 840,
    "llm": {"used": false, "model": null, "calls": 0}
  },
  "profile": {
    "seeds": [{"id": "OL111W", "title": "Book A", "rank": 1, "w": 0.5}],
    "languages": ["ita", "eng"],
    "language_mode": "soft",
    "genres": ["scifi"]
  },
  "recommendations": [
    {
      "rank": 1,
      "book": {"id": "OL999W", "title": "Book P", "authors": ["Author X"], "languages": ["eng"], "genre": "scifi", "blurb": "First lines of the description"},
      "score": 1.0,
      "raw_score": 412,
      "seeds": [{"id": "OL111W", "share": 0.55}],
      "via": [{"id": "author:OL9A", "type": "author", "label": "Author X", "count": 120}],
      "paths": [{"id": "p1", "seed": "OL111W", "nodes": ["OL111W", "author:OL9A", "OL999W"], "weight": 120}],
      "claims": [{"id": "c1", "kind": "same_author", "seed": "OL111W", "via": "author:OL9A", "path": "p1", "hint": "same author as Book A"}],
      "explanation": {"source": "template", "text": "Because you chose Book A: same author as Book A.", "cited": ["c1"]}
    }
  ],
  "trace": {"kind": "pixie", "steps_total": 61230, "steps_per_seed": {"OL111W": 41000}, "early_stopped": true}
}
```

Per ToG `trace` vale `{"kind": "tog", "steps": [{"i": 1, "cypher": ["..."], "chosen": ["..."], "pruned": ["..."]}]}`.

| Campo | Cosa contiene | Chi lo usa |
| --- | --- | --- |
| `seeds` | Seed che contribuiscono, con share ≥ τ | Template, LLM, confronto |
| `via` | B più attraversati verso p | LLM come tema generale; visualizzazione come spessore dei nodi |
| `paths` | Cammini scelti, come lista di `key` | Visualizzazione: archi consecutivi da accendere; memoria: `EVIDENCE` |
| `claims` | Affermazioni verificabili, ognuna legata a un cammino | Template, LLM (le uniche citabili) |
| `explanation` | Testo mostrato, sua origine e id citati | UI, misura di fedeltà |
| `trace` | Ciò che serve a rivedere il run | Pixie: riepilogo; ToG: passi e query, scritti come `Step` |

### Visualizzazione

Mentre l'algoritmo lavora, al posto del grafo gira un'animazione di caricamento (un video dell'autore). A run finito l'animazione sparisce e compare il grafo della raccomandazione selezionata: solo i nodi e gli archi dei suoi `paths`, dai seed al libro consigliato, e nient'altro. Selezionando un'altra raccomandazione il grafo mostra i suoi cammini; il B di un'affermazione citata si evidenzia insieme alla frase che la cita. Il pannello dei passi di ToG (frontiera, scelte, potature, query) resta, in testo (D22, decisione del 3 dicembre). Nel taccuino di ToG ("The bookseller's notebook"), prima dei passi, il riquadro "The bookseller remembers…" mostra il riassunto della memoria usato nel run, con un pulsante info che spiega dove ToG lo usa (potatura dei ponti a ogni salto, ranking finale); ogni passo mostra solo "Step n" e i libri scelti, e frontiera, ponti scelti, elementi messi da parte e query si aprono in una finestra a richiesta (decisione del 4 dicembre).

### Riproducibilità

Ogni `RunResult` porta `graph_version` e `params`. Pixie usa un generatore pseudocasuale con `rng_seed`; ToG usa temperatura 0 nel ranking. Lo stesso Q sulla stessa versione, con lo stesso profilo, dovrebbe quindi dare lo stesso Pixie, purché l'ordine degli archi in `graphIndex` sia stabile; lo verificherà un test. ToG resta variabile nelle potature (temperatura 0,4) e dipende dal modello scelto.

## Pixie

Pixie è la nostra versione di [Pixie](https://arxiv.org/abs/1711.07601): da ogni seed parte una random walk con restart, pesata da lingua e genere, e i risultati dei seed si combinano con il multi-hit booster. Gira tutta nel worker degli algoritmi e funziona senza chiave.

### Come legge il grafo

- **Bipartito:** la walk alterna Work → B → Work, con le relazioni trattate come non orientate. Legge solo `graphIndex`, mai Relate durante la walk.
- **Ordine per peso:** gli archi di ogni B si ordinano per gruppo di peso dopo la scelta di lingue e generi, e si riordinano se le preferenze cambiano. Succede nel browser, perché dipende dal profilo.

### Peso degli archi

Il peso di un arco (b, p) dipende solo dal libro p, quindi agisce sul passo B → Work: la walk preferisce i libri nelle lingue e nei generi scelti, ma attraversa liberamente qualsiasi B. Il passo Work → B per ora è uniforme.

```latex
w(b, p) = \omega_{\text{lang}}(p) \cdot \omega_{\text{genre}}(p), \qquad \omega_{\text{lang}}(p) = \begin{cases} 1 & \text{se } p \text{ ha un'edition in una lingua scelta} \\ \beta_{\text{lang}} & \text{altrimenti} \end{cases}
```

ω\_genre funziona allo stesso modo con β\_genre. Se l'utente non sceglie lingue (o generi), il fattore corrispondente vale 1 per tutti i libri. I pesi possibili sono solo quattro (1, β\_genre, β\_lang, β\_lang · β\_genre). Come nel paper, si sceglie il gruppo con probabilità proporzionale a peso × numero di archi, poi un arco a caso nel gruppo.

### Budget per seed

C è `max_work_degree`, il grado massimo tra i libri del grafo potato. La formula è quella del paper. Con i 3–10 archi per libro attesi, s\_q è quasi proporzionale al grado: un seed con pochi archi e in fondo all'ordine riceve pochi passi (circa il 7% di N per un terzo seed con 3 archi contro un primo con 10) e può restare sotto τ. Lo si accetta per restare fedeli al paper; ogni run registra in `trace` i passi N\_q di ogni seed, così l'effetto si vede. Decisione dell'autore del 27 novembre.

```latex
s_q = |E(q)| \cdot \left(C - \log |E(q)|\right), \qquad N_q = N \cdot \frac{w_q \, s_q}{\sum_{r \in Q} w_r \, s_r}
```

### Walk di un seed q

1. Riparti da q e campiona la lunghezza L, in passi doppi, da una geometrica di parametro α. Il paper non specifica la distribuzione; la geometrica dà la Personalized PageRank.
2. Per ogni passo doppio: Work → B uniforme, B → Work p' con il peso sopra. Incrementa V\_q\[p'\] e la tripla T\[q, B, p'\].
3. Fermati quando i passi del seed arrivano a N\_q, oppure quando n\_p libri hanno V\_q ≥ n\_v (early stopping).

Con N = 100.000 le triple distinte sono al più N: la memoria cresce al più linearmente con N.

### Multi-hit booster

Un libro raggiunto da più seed vale più di uno con le stesse visite arrivate da un seed solo.

```latex
V[p] = \left( \sum_{q \in Q} \sqrt{V_q[p]} \right)^2
```

I `Candidate` di Pixie hanno `score` = V\[p\], `seedWeight[q]` = √V\_q\[p\] e `via[b]` = Σ\_q T\[q, b, p\]. Prima del post-filtro comune Pixie toglie i libri con V\[p\] sotto n\_v, visti troppo poco per essere affidabili.

### Cammini per le prove

La walk decide cosa raccomandare; una ricerca fatta dopo, solo sui top-k, decide come spiegarlo. Il B attraversato subito prima di p non è per forza collegato al seed.

1. Da T si ricava U\_q\[b\] = Σ\_p T\[q, b, p\], cioè quanto la walk di q ha usato b.
2. Per ogni seed che contribuisce, una BFS bidirezionale su `graphIndex`, con profondità massima 4 archi, trova i cammini minimi tra q e p: q–B–p oppure q–B–x–B'–p.
3. Il peso di un cammino è la somma di U\_q\[b\] sui suoi B: vince il cammino che la walk ha percorso più spesso. Si tengono i 2 più pesanti e si passano a `claimsFromPath`.

Lo stesso sottografo dei cammini è quello che la visualizzazione accende.

### Lavoro futuro

- Pesi per tipo di B (per esempio autore più di lista), applicati al passo Work → B.
- Pesi w\_q che tengano conto di qualcosa oltre all'ordine, come un voto dell'utente.

## Agente ToG

ToG è la famiglia agentica: un LLM esplora il grafo con una beam search, un meta-hop alla volta (una query per la frontiera e una per ponte), e restituisce raccomandazioni con il cammino che le giustifica. Fa D = 2 meta-hop con beam N = 3 e al massimo 5 chiamate LLM per run, più una se \|Q\| > N (vedi Costi); con un nuovo tentativo per errore le richieste HTTP possono arrivare al doppio (D15). Richiede un endpoint LLM configurato, come tutte le funzioni LLM: nella demo OpenRouter con la chiave, in alternativa Ollama o un URL compatibile. Senza endpoint l'app offre solo Pixie. È una demo: dove c'è una scelta vince la versione più semplice.

### Da ToG originale al nostro grafo

Il [paper](https://arxiv.org/abs/2307.07697) parte dalle entità della domanda e a ogni passo fa scegliere all'LLM prima le relazioni e poi le entità, tenendo N cammini fino alla profondità Dmax. Default: N = 3, Dmax = 3, al massimo 2ND + D + 1 chiamate LLM.

| Nel paper | Da noi | Scelta |
| --- | --- | --- |
| Molte relazioni per entità | Tre relazioni in tutto, tutte Work → B | La "relazione" diventa il **ponte**: coppia (tipo di relazione, nodo B), per esempio "stesso autore: X" |
| Profondità in triple | Work → B → Work sono due triple | Profondità in meta-hop Work → ponte → Work |
| Poche entità per relazione | Un subject può avere centinaia di libri | Pre-filtro per coseno degli embedding prima dell'LLM |
| Entità estratte dalla domanda | I seed Q sono già dati | Ingresso = `SessionInput` |
| Fallback sulla conoscenza dell'LLM | Risposta = libri del grafo | L'LLM restituisce solo id già tra i candidati; niente fallback parametrico |

### Algoritmo

**Ingresso.** `SessionInput` e un vettore di riferimento: l'embedding della query in modalità per gusto, altrimenti il centroide degli embedding dei seed, letti da `graphIndex`. `seen` parte da `exclude`. Se |Q| > N, una prima chiamata LLM sceglie gli N seed da cui partire.

**Ogni meta-hop, quattro passi:**

1. **Ricerca dei ponti (Cypher).** Per tutta la frontiera, i nodi B di ogni libro con tipo di relazione, `label` e `degree`. Dopo il pruning dovrebbero essere pochi per libro (si misura nello spike).
2. **Potatura dei ponti (LLM).** Una chiamata per tutta la frontiera sceglie i ponti più promettenti con un punteggio. Vincolo di diversità: un ponte non può essere usato da due beam.
3. **Ricerca dei libri (Cypher + JS).** Per ogni ponte scelto, i libri collegati fuori da `seen`. Il coseno degli embedding con il vettore di riferimento si calcola su `graphIndex` e si tengono i primi M = 10 per ponte.
4. **Potatura dei libri (LLM).** Una chiamata valuta tutti i candidati e dice se il pool basta. Punteggio del cammino = media geometrica dei punteggi di tutti i ponti e i libri lungo il cammino; restano i primi N cammini su tutti i beam.

**Perché la media geometrica.** Ogni punteggio è una frazione di 1, quindi il prodotto del paper fa scendere sempre un cammino di due meta-hop sotto uno di un meta-hop, anche se il libro è più adatto. La media geometrica rende confrontabili cammini lunghi e corti. È una deviazione dal paper.

**Stop.** Dopo D meta-hop, o prima se la potatura dei libri risponde `sufficient: true`.

**Uscita.** Il pool contiene tutti i libri valutati, non solo le N code dei beam. Per ogni candidato del pool `claimsFromPath` genera le affermazioni dai suoi cammini. Al pool si applicano i passi 1–3 del post-filtro comune (esclusioni, filtro *hard* sulla lingua, normalizzazione); poi `mmr` lo riduce a 2k candidati diversi tra loro e la chiamata finale sceglie i top-k e scrive per ciascuno la spiegazione citando quelle affermazioni. Se il pool è vuoto, la UI mostra i risultati di Pixie con un avviso.

I `Candidate` di ToG hanno `score` = punteggio del cammino migliore, `seedWeight[q]` = somma dei punteggi dei cammini da q, `via[b]` = cammini del pool che passano per b, `paths` = i cammini del beam. Ogni meta-hop emette `frontier` e `prune` e finisce in `trace` come `Step`.

### Query Cypher

Due tipi di query per meta-hop, una per la frontiera e una per ogni ponte scelto, mostrate nella UI accanto al passo che le ha generate. Il pre-filtro di ToG non usa Relate: gli embedding arrivano da `graphIndex`.

**Ricerca dei ponti**, una query per tutta la frontiera:

```cypher
UNWIND $frontier AS k
MATCH (w:Work {key: k})-[r:WRITTEN_BY|HAS_SUBJECT|IN_LIST]->(b)
RETURN k AS from, type(r) AS rel, b.key AS id, b.label AS label, b.degree AS degree
```

**Ricerca dei libri**, una query per ponte scelto. La label del ponte viene dal prefisso della sua chiave (`author:` → `Author`, `subject:` → `Subject`, `list:` → `List`), così la ricerca usa l'indice su `key`; l'esempio è per un autore:

```cypher
MATCH (b:Author {key: $bridge})<-[:WRITTEN_BY]-(c:Work)
WHERE NOT c.key IN $seen
RETURN c.key AS id, c.title AS title, c.genre AS genre, c.languages AS languages, c.blurb AS blurb
```

### Chiamate LLM

Tutte in JSON mode tramite il client `llm`. Ogni prompt contiene l'intento e i cammini correnti scritti da `pathText`. Ogni id nella risposta si controlla contro i candidati inviati; un id sconosciuto si scarta.

| Chiamata | Quando | Risposta |
| --- | --- | --- |
| Scelta dei seed | Solo se \|Q\| > N | `{"seeds": ["OL…W"]}` |
| Potatura dei ponti | Passo 2 di ogni meta-hop | `{"bridges": [{"from": "OL…W", "id": "author:OL…A", "score": 0.4, "why": "…"}]}` |
| Potatura dei libri | Passo 4 di ogni meta-hop | `{"books": [{"id": "OL…W", "score": 0.3, "why": "…"}], "sufficient": false}` |
| Ranking finale | Fine del run | `{"rec": [{"id": "OL…W", "text": "…", "cited": ["c3"]}]}` |

I punteggi di una chiamata sommano a 1, come nel paper. Con il batch tutti i candidati di un passo stanno nella stessa chiamata, quindi i punteggi sono confrontabili tra beam. Tra chiamate diverse no: con 30 candidati un buon libro prende circa 0,03, con 5 circa 0,2. Per questo, prima della media geometrica, ogni punteggio si moltiplica per il numero di candidati della sua chiamata: 1 vuol dire "nella media", e il prompt resta quello del paper. Decisione dell'autore del 27 novembre. Temperatura 0,4 nelle potature e 0 nel ranking. La risposta del ranking passa dagli stessi controlli dell'explainer: un libro con citazioni non valide prende il template.

### Costi

Con i default (|Q| = N = 3) un run costa al massimo 2D + 1 = 5 chiamate LLM; una in più solo se l'utente sceglie |Q| > N. Sono chiamate logiche: con un nuovo tentativo per errore le richieste possono essere fino a 10 (D15). Con prompt da 3.000–6.000 token, un run senza errori usa circa 15.000–30.000 token. ToG applicato alla lettera sulla stessa profondità, con una chiamata per cammino a ogni passo, ne costerebbe 2ND + D + 1 = 15. ToG-R, la variante che segue catene di relazioni, qui dovrebbe portare poco: con tre relazioni le catene sono quasi sempre le stesse (stima, non misurata).

## Memoria delle sessioni

Le sessioni sono un sottografo dell'utente nello stesso store `opfs://books`, separato dal catalogo tramite le label. Ogni raccomandazione è un nodo collegato alle prove che la giustificano, ed entrambi gli algoritmi la scrivono con lo stesso `runWriter`.

```
(:User)-[:CANDIDATE {source, at}]->(:Work)                 // libreria: libri da cui scegliere Q
(:User)-[:HAD]->(:Session {at, mode, query})-[:SEEDED_BY {rank, w}]->(:Work)   // Q della sessione
(:Session)-[:RAN]->(:Run {id, algo, graph_version, params, at, duration_ms})
(:Run)-[:PRODUCED]->(:Rec {rank, score, work_key, title, explanation, explanation_source, claims, paths})-[:OF]->(:Work)
(:Rec)-[:EVIDENCE {path, order}]->(nodo del cammino)
(:Run)-[:STEP {i}]->(:Step {cypher, chosen, pruned})       // solo ToG
(:User)-[:FEEDBACK {value, at}]->(:Rec)
```

### Ciclo dei seed

1. All'onboarding l'utente cerca e sceglie i primi libri (sotto la ricerca l'app suggerisce i libri più collegati del catalogo, D40), che entrano nella sua libreria (serve alla modalità dai miei libri), poi indica lingue, modalità e generi. La libreria raccoglie questi libri e quelli con "mi piace"; è diversa dal pool di candidati di un singolo run di ToG o di `mmr`.
2. A ogni sessione sceglie la modalità: per gusto scrive cosa ha voglia di leggere e conferma i seed proposti; dai miei libri sceglie Q dalla libreria. Pixie e ToG usano lo stesso Q.
3. Un "mi piace" su una raccomandazione aggiunge il libro alla libreria, senza toccare la sessione in corso; come tutta la libreria, dalle sessioni seguenti è in `exclude`. Un "non mi piace" mette il libro in `exclude` per le sessioni future, senza modificare pesi o seed. Un "non mi piace" si può annullare con "Undo" (D13, Valori).

### A cosa serve

- **Confronto Pixie/ToG:** a parità di Q, una query mostra i libri in comune, quelli esclusivi di ciascun algoritmo e su quali `kind` di affermazione si appoggiano.
- **Profilo:** l'aggregazione delle prove delle raccomandazioni piaciute mostra subject e autori ricorrenti; l'utente può rimuoverli.
- **Memoria dell'agente:** all'avvio ToG legge un riassunto delle sessioni passate (libri piaciuti e scartati, subject ricorrenti). Il riassunto si costruisce con una query, senza LLM, ed entra nei prompt di ToG, che passano dall'endpoint configurato (D18).
- **Controllo:** "Dimentica tutto" cancella il sottografo utente con `DETACH DELETE`; "Esporta" restituisce i dati in JSON.

### Dettagli tecnici

- Secondo la documentazione, nella build WASM ogni statement fa commit da solo (da verificare nello spike, D10): un run intero si scrive in un unico statement con `UNWIND`.
- I `Rec` copiano `work_key`, `title` e i loro cammini (`paths`, come liste di `key`). Dopo il reimport di una nuova versione, gli archi utente verso i `Work` e gli archi `EVIDENCE` si ricreano per chiave dove i nodi esistono ancora. Così la storia sopravvive anche se un libro o un B esce dal catalogo.
- Nel repo va un file `.rl` con sessioni demo registrate, così i giudici ispezionano run, prove e feedback.

## Valutazione

Pixie e ToG si misurano con lo stesso protocollo: liste utente di Open Library tenute fuori dal grafo, metà dei libri (al massimo \|Q\|) come Q, Recall@10 sul resto. È la link prediction del paper di Pixie adattata alle liste. Split delle liste e baseline si preparano subito, e Pixie si valuta appena funziona (Fase 2); in fondo al piano resta solo ToG sulle circa 50 liste. Se il tempo stringe si tagliano prima memoria dell'agente e profilo, poi la valutazione di ToG.

1. **Scelta delle liste, prima della build.** Si estraggono a caso, con seme fisso, fino a 200 liste con almeno 6 libri nel perimetro (regola in D9). Diventano liste di test: i loro nodi `List` e archi `IN_LIST` non entrano nel grafo di valutazione, i libri sì. Il grafo della demo le tiene, così la demo e lo store dei giudici non perdono liste.
2. **Split.** I libri di ogni lista sono già mescolati con seme fisso dalla build (`test_lists.json`, D2). La prima metà, al massimo |Q| libri, è Q in quell'ordine; il resto sono i bersagli. Lo split nel browser non rimescola (D19).
3. **Run.** Tutti i metodi girano sul grafo di valutazione. ToG legge Relate, quindi la pagina di valutazione carica il grafo di valutazione in un secondo store nel browser, separato da `opfs://books` della demo. Lo stesso `SessionInput` va a Pixie, a ToG e alla baseline, senza preferenze di lingua o genere, così i pesi di lingua e genere valgono 1 (i pesi dei seed restano lineari).
4. **Metriche.** Recall@10 (quota di bersagli nei top-10) e hit rate@10 (quota di liste con almeno un bersaglio nei top-10). Per l'LLM anche le due misure di fedeltà.
5. **Effetto del pruning.** Pixie gira anche su una variante del grafo senza il taglio degli hub (solo pulizia), con le stesse liste: dice se il taglio del paper aiuta anche qui.
6. **Costi e confronto.** ToG gira su un sottoinsieme di circa 50 liste, per il costo delle chiamate. La tabella principale confronta Pixie, ToG e la baseline sulle stesse 50 liste, con un intervallo di confidenza al 95% per ogni metrica; Pixie e la baseline si riportano anche su tutte le liste, come riga in più. Con circa 50 liste gli intervalli saranno larghi: una differenza che sta dentro gli intervalli non si presenta come un vantaggio.

**Baseline senza grafo.** Raccomanda i k libri più vicini al centroide degli embedding di Q, con lo stesso post-filtro. Risponde alla domanda: il grafo aggiunge qualcosa alla similarità testuale?

**Modalità per gusto.** Le liste misurano la modalità dai miei libri. Per quella per gusto si può usare il nome della lista come query e i suoi libri come bersagli. Vale solo per le liste con un nome descrittivo, quindi è un controllo qualitativo.

La pagina di valutazione usa il modulo `eval`, scarica `eval-results.json` e mostra una tabella markdown da incollare nel README (D19).

## Parametri

Tutti i parametri in un posto. Solo la quota di hub, n\_p e n\_v (paper di Pixie), l'ampiezza N del beam e le temperature (paper di ToG) vengono dai paper; gli altri sono scelte nostre da tarare quando si conosce la dimensione del grafo potato. N indica due parametri distinti: i passi totali di Pixie e l'ampiezza del beam di ToG.

| Ambito | Parametro | Significato | Valore iniziale | Origine |
| --- | --- | --- | --- | --- |
| Grafo | Finestra | Anno più vecchio tra edition e prima pubblicazione del work | Da 2 anni (2025–2026) a 5 anni (2022–2026): la più larga sotto il limite | Nostra, decisione del 27 novembre |
| Grafo | Limite del grafo | Nodi (Work + B) dopo il pruning | 80.000 | Nostra |
| Grafo | Subject minimi | Filtro di qualità | 3 | Piano |
| Grafo | Topic LDA | Dimensione di θ | 50 | Nostra |
| Grafo | Hub rimossi | Quota di Subject e List (con almeno 2 libri) con entropia più alta | 10% | Paper Pixie |
| Comune | \|Q\| | Numero di seed | 3 (tra 3 e 10), uguale a N di ToG | Nostra |
| Comune | w\_q | Peso di un seed | Lineare per posizione | Nostra |
| Comune | τ | Share minimo di un seed che contribuisce | 0,15 | Nostra |
| Comune | Cammini | Lunghezza massima e numero per libro | 4 archi, 2 | Nostra |
| Comune | k | Raccomandazioni mostrate | 10 | Nostra |
| Pixie | N | Passi totali | 100.000 (confermato su catalogo reale, T28: un run in circa 50 ms) | Il paper dice che bastano qualche centinaio di migliaia; il nostro grafo dovrebbe essere molto più piccolo |
| Pixie | α | Parametro della geometrica sulla lunghezza | 0,5 (media 2 passi doppi; confermato, T28) | Nostra |
| Pixie | n\_p, n\_v | Early stopping | max(50, 2% dei work), 4 (2.000 nel paper) | Paper, riscalato (D9) |
| Pixie | β\_lang, β\_genre | Peso degli archi verso libri fuori preferenza | 0,25 | Nostra |
| Pixie | `rng_seed` | Seme del generatore | 42 | Nostra |
| ToG | N | Ampiezza del beam | 3 | Paper ToG |
| ToG | D | Meta-hop | 2 (seed → B → libro → B → libro) | Nostra |
| ToG | M | Candidati per ponte dopo il coseno | 10 | Nostra |
| ToG | Temperatura | Potature / ranking | 0,4 / 0 | Paper ToG |
| ToG | Chiamate LLM | Massimo per run (chiamate logiche, senza i nuovi tentativi di D15) | 5, più una se \|Q\| > N | Derivato |
| Embedding | Modello | Multilingue, disponibile in Python e in transformers.js | Candidato multilingual-e5-small, 384 dimensioni, int8 | Da verificare |
| Comune | λ | Peso dello score contro la diversità in mmr | 0,7 | Nostra |
| Comune | Candidati per mmr | Libri tra cui mmr sceglie i finali | 3k per Pixie, 2k nel pool di ToG | Nostra |
| Per gusto | Candidati semantici | Libri dall'indice vettoriale tra cui mmr sceglie Q | 50 | Nostra |

## Piano di lavoro

Cinque fasi in ordine di priorità: dati, Pixie con le fondamenta comuni, ToG, memoria, consegna. Le fondamenta comuni si scrivono con Pixie, così ToG le trova pronte. Le scelte che il piano lascerebbe aperte sono chiuse in Decisioni implementative, l'ultima sottosezione del documento (D1, D2…).

&#91;embedded content: piano di lavoro · cinque fasi, 26 novembre – 11 dicembre\]

**Calendario.** Fase 1: 27–30 novembre (spike il 27 e il 28). Fase 2: 1–4 dicembre. Fase 3: 5–7 dicembre. Fase 4: 8–9 dicembre. Fase 5: 10–11 dicembre. Sono sedici giorni contando il 26 e l'11.

**Regola di taglio.** Se il tempo stringe si taglia in quest'ordine: memoria dell'agente e profilo (Fase 4), poi la valutazione di ToG (Fase 5), che si taglia se la sua prima chiamata LLM non è partita entro il 10 dicembre alle 12:00. Le altre voci, compresa la valutazione di Pixie e della baseline, sono obbligatorie per la demo.

**Lingua.** Tutto ciò che produce il codice è in inglese: UI, template, prompt, risposte dell'LLM, messaggi di errore, README (vincolo in Idea e confini).

### Struttura del repo

Il frontend esiste già come prototipo: `docs/ui/sottobanco-frontend-zips.md` spiega cosa tenere e cosa sostituire. Si integra solo `docs/ui/sottobanco-frontend-step3.zip`, scompattato in `web/` (D1). Le schermate cambiano solo nei dati, salvo le eccezioni indicate nella tabella: sigma.js in `run.ts` e `compare.ts`, stato "already open" e testo di presentazione in `welcome.ts`, versione del catalogo e testo "last two years" dove sono scritti nel codice (D30).

| Percorso | Azione | Contenuto |
| --- | --- | --- |
| `.gitignore` | Crea | `build/out/`, `build/dumps/`, `build/.venv/`, `__pycache__/`, `.pytest_cache/`, `web/node_modules/`, `web/dist/`, `web/public/ort/` |
| `build/pyproject.toml`, `build/uv.lock` | Crea | Progetto Python della build e dipendenze fissate (D3) |
| `build/olbuild/__init__.py` | Crea | Pacchetto vuoto |
| `build/olbuild/dumps.py` | Crea | Lettura in streaming dei dump `.txt.gz` (5 colonne TSV, JSON nell'ultima) |
| `build/olbuild/parse.py` | Crea | Parser di works, editions, authors, lists e, se richiesto, reading log; normalizzazione delle chiavi (D7) |
| `build/olbuild/perimeter.py` | Crea | Filtro di anno e qualità, scelta delle liste di test (D7, D9) |
| `build/olbuild/window.py` | Crea | Scelta della finestra da 2 a 5 anni e nome della versione (D9) |
| `build/olbuild/genres.py` | Crea | I 12 generi con descrizione e parole chiave (D6) |
| `build/olbuild/derive.py` | Crea | Lingue, normalizzazione dei subject, generi, LDA, embedding (D5, D6, D8) |
| `build/olbuild/prune.py` | Crea | Pulizia, entropia degli hub (solo Subject e List), gradi; le tre varianti del grafo (D8) |
| `build/olbuild/export.py` | Crea | `snapshot.json.gz`, `eval.json.gz`, `eval-unpruned.json.gz`, `test_lists.json`, `current.json`, `CatalogVersion`, `stats.json` (D2, D9) |
| `build/olbuild/snapshot_schema.json` | Crea | JSON Schema dello snapshot di D2 |
| `build/olbuild/make_rl.py` | Crea | File `.rl` dal catalogo e dalle sessioni demo (D17) |
| `build/olbuild/cli.py` | Crea | Comando unico (sotto) |
| `build/tests/test_dumps.py`, `test_parse.py`, `test_perimeter.py`, `test_window.py`, `test_genres.py`, `test_derive.py`, `test_prune.py`, `test_export.py`, `test_cli.py` | Crea | Test pytest della build (vedi Test) |
| `build/tests/fixtures/works.txt.gz`, `editions.txt.gz`, `authors.txt.gz`, `lists.txt.gz`, `reading-log.txt.gz` | Crea | Pochi record per ogni dump, scritti a mano (D33) |
| `web/` | Crea | Contenuto di `sottobanco-frontend/` dallo zip step3 |
| `web/package.json`, `web/package-lock.json` | Modifica | Dipendenze di D3; script `test` (vitest), `postinstall` (`node scripts/copy-ort.mjs`), `typecheck` e `build` di D37 |
| `web/README.md` | Elimina | README del prototipo, superato dal `README.md` del repo |
| `web/vite.config.ts` | Modifica | `base: process.env.VITE_BASE ?? "/relate-hackaton/"` (GitHub Pages; su Vercel `VITE_BASE=/`), entry `index.html`, `gallery.html`, `eval.html`, `relate-check.html`, worker in formato `es`, file `.wasm` come asset, intestazioni COOP/COEP in sviluppo se D4 le richiede |
| `web/tsconfig.json` | Modifica | `types: ["vite/client"]`, `exclude: ["src/workers"]` (D37) |
| `web/tsconfig.worker.json` | Crea | `lib: ["ES2022", "WebWorker"]`, `include: ["src/workers"]` (D37) |
| `web/scripts/copy-ort.mjs` | Crea | Script `postinstall`: copia i file `.wasm` di `onnxruntime-web` in `web/public/ort/` (D25) |
| `web/vitest.config.ts` | Crea | Ambiente `node`; i test sono `<modulo>.test.ts` accanto al modulo |
| `web/vercel.json` | Crea solo se serve (D4) | Intestazioni COOP/COEP |
| `web/src/types.ts` | Modifica | Contratto del run (D26); aggiunge `SessionInput`, `Candidate`, `ExportV1` |
| `web/src/workers/relate.worker.ts` | Crea | Modulo `relate`: unico worker che apre lo store; nome dello store come parametro (`opfs://books` nell'app, `opfs://books-eval` in `eval.html`); import, query, scritture (D11, D24, D19) |
| `web/src/workers/algo.worker.ts` | Crea | Worker degli algoritmi: tiene `graphIndex`, esegue Pixie, ToG, pipeline, encoder (D11) |
| `web/src/core/protocol.ts` | Crea | Tipi dei messaggi tra main thread e worker (D11) |
| `web/src/core/relateClient.ts` | Crea | Client del main thread verso il worker Relate, con coda a priorità (D11) |
| `web/src/core/relateSchema.ts` | Crea | Statement di import, indici e migrazione, fissati dallo spike (D10, D27) |
| `web/src/core/graphIndex.ts` | Crea | Costruzione da snapshot, cache in OPFS (D12) |
| `web/src/core/rng.ts` | Crea | Generatore pseudocasuale con seme (D28) |
| `web/src/core/session.ts` | Crea | `SessionInput` e intento; i pesi dei seed vengono da `seedWeights()` di `web/src/lib/weights.ts` |
| `web/src/core/postfilter.ts` | Crea | Esclusioni, filtro *hard*, top-k, normalizzazione |
| `web/src/core/mmr.ts` | Crea | Selezione diversificata (seed per gusto, top-k, pool di ToG) |
| `web/src/core/evidence.ts` | Crea | BFS bidirezionale, peso dei cammini, `claimsFromPath` (D21) |
| `web/src/core/edgeWords.ts` | Crea | `EDGE_WORDS`, spostato da `lib/explain.ts`; modulo senza import, usato da worker e main thread (D30) |
| `web/src/core/pathText.ts` | Crea | Cammino in linguaggio naturale, con `EDGE_WORDS` di `edgeWords.ts` |
| `web/src/core/pipeline.ts` | Crea | Nel worker degli algoritmi: algoritmo, soglia di Pixie, post-filtro, prove, explainer, `RunResult` (D38) |
| `web/src/app/runController.ts` | Crea | Nel main thread: `Session`, id dei run, messaggi `run`, eventi `viz`, `runWriter`, ripiego di ToG su Pixie (D38) |
| `web/src/core/explainer.ts` | Crea | Template, explainer LLM, controllo delle citazioni (D20, D23) |
| `web/src/core/llm.ts` | Crea | Client OpenAI-compatibile (D14, D15) |
| `web/src/core/prompts.ts` | Crea | Testi dei prompt (D16) |
| `web/src/core/encoder.ts` | Crea | transformers.js, caricato al primo uso (D5, D25) |
| `web/src/core/vizEvents.ts` | Crea | Eventi `visit`, `frontier`, `prune`, `done` (D11, D22) |
| `web/src/core/runWriter.ts` | Crea | Scrittura di un run in un solo statement (D13) |
| `web/src/core/userStore.ts` | Crea | Utente, libreria, profilo, feedback, sessioni, storico, esportazione (D13) |
| `web/src/algo/pixie.ts` | Crea | Walk, multi-hit booster, `Candidate` (D28) |
| `web/src/algo/tog.ts` | Crea | Beam search, chiamate, `Candidate` (D18) |
| `web/src/eval/split.ts`, `metrics.ts`, `baseline.ts`, `runEval.ts` | Crea | Split delle liste; Recall@10, hit rate@10, intervallo di confidenza bootstrap e citazioni valide in `metrics.ts`; baseline senza grafo; esecuzione (D19) |
| `web/eval.html` | Crea | Pagina di sviluppo che lancia la valutazione |
| `web/relate-check.html`, `web/src/check/relateCheck.ts` | Crea (Fase 1) | Pagina di verifica su Relate WASM reale: statement di D10, `runWriter`, reimport e backup, cache di `graphIndex` in OPFS (vedi Test) |
| `web/src/test/fixtureGraph.ts`, `fakeLlm.ts`, `fakeRelate.ts`, `memStorage.ts` | Crea | Infrastruttura dei test TypeScript (D33) |
| `web/src/test/llm/seeds.json`, `bridges.json`, `books.json`, `rank.json`, `explain.json` | Crea | Risposte LLM registrate per `fakeLlm.ts` (D33) |
| `<modulo>.test.ts` per ogni file di `web/src/core/`, `web/src/algo/` e `web/src/eval/` della tabella | Crea | Test vitest (vedi Test) |
| `web/src/lib/graph-svg.ts` | Elimina | Sostituito da `web/src/lib/graph-sigma.ts` |
| `web/src/lib/graph-sigma.ts` | Crea | Grafo sigma.js montato in `.sb-graph__canvas`; `nodeReducer` ed `edgeReducer` avvolgono `nodeLook()` ed `edgeLook()` di `graph-style.ts` (D31) |
| `web/src/lib/graph-style.ts`, `weights.ts` | Invariati | Fondamenta del prototipo |
| `web/src/lib/explain.ts` | Modifica | `claimPathHTML(claim, path)` e `claimHTML(claim, path, hidden)` su `Claim` e `Path` di `types.ts`; `EDGE_WORDS` da `core/edgeWords.ts`; titoli ed etichette da `labels.ts` (D30) |
| `web/src/lib/cover.ts` | Modifica | Prende `BookView` di `labels.ts`; autore da `book.authors[0]` (nomi), senza `authorName` (D30) |
| `web/src/core/labels.ts` | Crea | `BookView`, `getBooks`, `bookView`, `bridgeLabel` con cache nel main thread (D30) |
| `web/src/app/main.ts` | Modifica | Avvio: `current.json`, import, lock, storage persistente (D27, D29) |
| `web/src/app/shell.ts` | Modifica | Versione del catalogo da `CatalogVersion` invece di `ol-2025-2026-v1`; indicatore privacy e nome `openai-compatible` → "Custom endpoint" (D35) |
| `web/src/data/genres.ts` | Modifica | `LANGS` con le 5 lingue (codice e nome), `langLabel(code)` con ripiego sul codice maiuscolo (D30) |
| `web/src/screens/run.ts`, `compare.ts` | Modifica | Montano il grafo con `mountGraph` di `graph-sigma.ts` invece di `graph-svg.ts` (D36); `Recommendation` di `types.ts` invece di `MockRec`; dati reali |
| `web/src/screens/welcome.ts` | Modifica | Avanzamento reale; stato "already open" con il riquadro `sb-alert--error` esistente (D10); testo di presentazione del pitch (D30) |
| `web/src/screens/counter.ts`, `onboarding.ts`, `library.ts`, `history.ts`, `profile.ts`, `settings.ts` | Modifica | Dati reali da `labels.ts` e `userStore`; testi del catalogo sostituiti (D30); `counter.ts` con la regola del consenso, `settings.ts` con il quarto provider (D35); per il resto markup, classi e ARIA restano quelli del prototipo |
| `web/src/gallery.ts`, `web/gallery.html`, `web/src/screens/states.ts` | Invariati salvo gli import | Pagine di sviluppo; `gallery.ts` importa i fixture da `web/src/gallery/`; `states.ts` non importa dati (D30) |
| `web/src/data/mock.ts`, `session-a.ts`, `history.ts` | Sposta in `web/src/gallery/` a fine Fase 4 | Restano in `data/` finché l'ultima schermata non passa ai dati reali (D30) |
| `web/src/app/state.ts` | Modifica | In Fase 2 smette di importare `SESSION_A` e `LIBRARY`; stato da `userStore` e da localStorage (D14); `seedsPerSession` da 5 a 3; `languages` diventa una lista di codici ISO 639-2; `languagesStrict` corrisponde a `language_mode: "hard"`; `counter.mode` passa da `"mood" \| "mine"` a `"taste" \| "seeds"`; `Provider` aggiunge `openai-compatible` e `privacyState()` segue D35 |
| `web/src/styles/base.css` | Modifica | Font in locale invece di Google Fonts |
| `web/src/styles/app.css` | Modifica | Regola `sb-choice--4` (D35) |
| `web/public/fonts/newsreader-roman.woff2`, `newsreader-italic.woff2`, `ibm-plex-sans-400.woff2`, `-500.woff2`, `-600.woff2`, `ibm-plex-mono-400.woff2`, `-500.woff2`, `OFL.txt` | Crea | I font importati oggi da Google Fonts in `base.css`, scaricati una volta (licenza SIL OFL) e dichiarati con `@font-face` |
| `web/public/data/current.json` | Crea (dalla build) | `{"version", "built_at", "works", "nodes", "edges", "size_bytes"}` (D27, D30) |
| `web/public/data/<version>/` | Crea (dalla build), nel repo | `snapshot.json.gz`, `eval.json.gz`, `eval-unpruned.json.gz`, `test_lists.json` (D2) |
| `data/<version>.rl` | Crea (dalla build), nel repo | Store ispezionabile per i giudici (D17) |
| `demo/sessions.json` | Crea (Fase 5) | Esportazione delle sessioni demo (D13, D17) |
| `README.md` | Crea | In inglese, Fase 5 |
| `.github/workflows/pages.yml` | Crea | Deploy statico (D4) |

I file generati in `web/public/data/` e `data/` stanno nel repo: il deploy non può ricostruirli dai dump. `build/out/stats.json` resta fuori dal repo.

**Comando della build**, dalla cartella `build/`:
`uv run python -m olbuild.cli build --dumps dumps/ --out ../web/public/data --rl-out ../data --stats-out out/stats.json --node-limit 80000 --max-years 5 --size-limit 40 [--reading-log dumps/ol_dump_reading-log.txt.gz] [--with-places]`

`--size-limit` e `--stats-out` hanno questi valori anche come default in `cli.py`.

### Test

Test della build con pytest (`cd build && uv run pytest`), test del browser con vitest (`cd web && npm test`).

- **Unit test TypeScript.** Non usano Relate né la rete. Girano su un grafo fixture di 24 nodi (`fixtureGraph.ts`, D33), con un client LLM finto che restituisce risposte registrate (`fakeLlm.ts`). C'è anche un `relateClient` finto (`fakeRelate.ts`) che risponde alle due query di ToG sul grafo fixture e registra statement e parametri delle scritture.
- **Scritture e migrazioni.** I test unit verificano lo statement e i parametri generati. Il comportamento reale lo verifica `web/relate-check.html` su Relate WASM in Chrome: ogni caso mostra "pass" o "fail". La pagina si apre a mano alla fine della Fase 2 e della Fase 4 ed è nei criteri di uscita.

| Area | Caso | Esito atteso |
| --- | --- | --- |
| Parser | Date `"2025"`, `"March 3, 2026"`, `"c. 2025"`, `"n.d."` | 2025, 2026, 2025, scartata |
| Parser | Work con edition 2019 e 2025 | `first_year` = 2019, fuori dal perimetro |
| Parser | Work con una sola edition del 2025 e `first_publish_date` "1998" | `first_year` = 1998, fuori dal perimetro |
| Parser | Work con edition 2025 e senza `first_publish_date` | `first_year` = 2025 |
| Parser | Chiavi `/works/OL1W`, `/authors/OL9A` | `OL1W`, `author:OL9A` |
| Parser | Lista con seed edition `/books/OL5M` e subject | Il seed edition diventa il suo work; il subject si ignora |
| Perimetro | Work con 2 subject o senza descrizione | Escluso |
| Perimetro | Liste di test | Nessun nodo `List` né arco `IN_LIST` delle liste di test in `eval.json.gz` e `eval-unpruned.json.gz`, i loro libri sì; in `snapshot.json.gz` le liste di test ci sono |
| Lingue | Work senza lingua nelle edition | `languages = []` |
| Genere | Subject senza corrispondenza | `genre = "other"` |
| Genere | Subject "Science fiction" e "Space opera" | Entrambi `scifi`; work con 2 subject `scifi` e 1 `fantasy` → `scifi` |
| Pruning | 10 Subject e List con almeno 2 libri e un autore con entropia massima (fixture di D33) | Cade ⌈10% di 10⌉ = 1 nodo, il Subject o la List con entropia più alta; l'autore resta |
| Pruning | Varianti per la valutazione | `eval.json.gz` è la potatura del grafo senza liste di test; `eval-unpruned.json.gz` ha gli stessi libri di `eval.json.gz` o più, e tutti i B con almeno 2 libri |
| Pruning | B rimasto con un solo libro dopo il taglio | Rimosso; la pulizia si ripete finché non cambia nulla |
| Dump | Riga TSV con 4 colonne o JSON non valido | Riga saltata e contata in `stats.json`, nessun errore |
| Generi | Etichetta "Magical realism" e parola chiave "magic" | Nessuna corrispondenza: le parole chiave valgono solo come parole intere, dopo la stessa normalizzazione |
| Subject | Etichette "Space Opera" e "space opera" fuse | Chiave `subject:space_opera`, uguale tra due build |
| Export | Snapshot della fixture | Valida contro `snapshot_schema.json`; `max_work_degree` uguale al grado massimo |
| Export | Snapshot compresso oltre `--size-limit` | La build scende di un anno (D9); embedding, subject, generi e LDA non si ricalcolano (D39) |
| Export | Meno di 60 liste idonee | `test_lists.json` con tutte le idonee, file di valutazione scritti, `"eval_quantitative": false` in `stats.json` (D39) |
| Derive | Encoder finto di D39 | "Science fiction" e "Space opera" vanno a `scifi` senza scaricare modelli |
| CLI | `build` sui fixture | Crea `snapshot.json.gz`, `eval.json.gz`, `eval-unpruned.json.gz`, `current.json`, `test_lists.json`; codice di uscita 0 |
| Export | Lista di test con 7 libri, 2 dei quali tolti dal pruning del grafo di valutazione | Esclusa da `test_lists.json` (resta sotto 6); conteggio in `stats.json` |
| Finestra | `window.py` con conteggi finti (D39): 10 nodi per ogni anno dal 2021 al 2026, uguali prima e dopo il pruning, `--node-limit 35 --max-years 5` | Candidata 2023–2026 (40 nodi ≤ 45,5); dopo il pruning 40 > 35, scende a 2024–2026 (30 nodi); versione `ol-2024-2026-v1`; il 2021 non entra mai |
| `graphIndex` | Costruzione dalla fixture, scrittura e rilettura della cache su `memStorage.ts` | Array identici; con un nome di versione diverso la cache si ignora; su OPFS reale lo stesso caso gira in `relate-check.html` |
| `session` | \|Q\| = 3 | Pesi 0,50 · 0,33 · 0,17 (somma 1), da `seedWeights(3)` |
| `postfilter` | Libro in `exclude` | Assente dai risultati |
| `postfilter` | Modalità *hard*, libro con `languages = []` | Assente; in *soft* presente |
| `postfilter` | Meno di k libri dopo i filtri | Restituisce quelli che ci sono, senza errori |
| `postfilter` | Score grezzi 412, 300, 100 | Normalizzati 1, 0,73, 0,24 prima di `mmr` |
| ToG | Modalità *hard* con pool per metà fuori lingua | La chiamata finale riceve solo libri nelle lingue scelte |
| `explainer` | Sessione per gusto con explainer LLM su Pixie | Il prompt non contiene il testo dell'utente |
| `mmr` | Due libri con embedding identici e score alto | Il secondo scende sotto un libro diverso con score poco più basso |
| `mmr` | Insieme scelto vuoto | Il primo scelto è il libro con score più alto |
| Pixie | Arco verso un libro fuori lingua con β\_lang = 0,25 | Su 10.000 passi B → Work da un B con un libro in lingua e uno fuori, il secondo esce con frequenza 0,25 / 1,25 = 0,2, con scarto relativo sotto il 5% |
| Pixie | Stesso `SessionInput` e `rng_seed` due volte | Run identici, a parte `id`, `started_at` e `duration_ms` |
| Pixie | Libro raggiunto da due seed con 4 visite ciascuno contro uno con 8 da un seed | Il primo ha V = 16, il secondo 8 |
| Pixie | Budget per seed con gradi 2 e 8, pesi uguali | N\_q come dalla formula di s\_q (logaritmo naturale), somma uguale a N |
| Pixie | Early stopping con n\_p = 2, n\_v = 1 sulla fixture | `early_stopped: true` prima di N\_q passi |
| `evidence` | Seed e libro senza cammini entro 4 archi | Seed tra i contributori, nessuna affermazione |
| `evidence` | Seed e libro con lo stesso autore, lo stesso subject, la stessa lista, un cammino indiretto | Un'affermazione per `kind`, cammini di 2 e 4 archi |
| `evidence` | Due subject da 300 libri sul cammino, grafo da `bigFixture(300)` | Al massimo 200 nodi intermedi esaminati (D21) |
| `pathText` | Cammino libro–autore–libro | `Book A —written by→ Author X ←written by— Book B` |
| `explainer` | Risposta LLM con una frase senza id, o con id inesistente | Template per quel libro, `explanation.fallback = true` |
| `explainer` | Frase sul libro P che cita un'affermazione del libro Q nella stessa chiamata | Template per P (D23) |
| `explainer` | Template con due seed | Testo in inglese: "Because you chose A and B: …" |
| `explainer` | Template con tre seed | "Because you chose A, B and C: …" |
| `explainer` | Risposta a lotti senza uno dei libri | Template per il libro mancante, LLM per gli altri |
| `explainer` | Libro senza affermazioni | "Close to the books you chose, through X", nessuna chiamata LLM per quel libro (D20) |
| `llm` | Due errori di rete di fila nell'explainer | Template per tutti i libri, `fallback = true`, `run.llm.calls = 2` |
| `llm` | 429 con `Retry-After: 1`, poi risposta valida | Un nuovo tentativo dopo 1 secondo, risultato normale |
| `llm` | 503 due volte, oppure nessuna risposta per 30 secondi | Errore dopo un nuovo tentativo; per il timeout la richiesta si annulla con `AbortController` |
| ToG | \|Q\| = 3, N = 3 (default), nessun errore | Nessuna chiamata di scelta dei seed, al massimo 5 chiamate; i seed sono quelli di Pixie |
| ToG | \|Q\| = 5, N = 3, nessun errore | Una chiamata di scelta dei seed in più, 6 chiamate totali al massimo |
| ToG | La potatura dei libri risponde `sufficient: true` al primo meta-hop | Nessun secondo meta-hop |
| ToG | Pool vuoto | `recommendations: []`; la UI mostra Pixie con l'avviso (D26) |
| ToG | Ranking finale fallito due volte con pool non vuoto | Libri del pool in ordine di punteggio del cammino, template, `fallback = true` |
| ToG | Id sconosciuto nella risposta di una potatura | Scartato, nessun errore |
| ToG | Cammino di un meta-hop con punteggi riscalati 0,5 e 0,5; cammino di due meta-hop con 0,5, 0,5, 0,5 e 0,5 | Punteggio 0,5 per entrambi (media geometrica, D18) |
| ToG | Potatura dei libri con 4 candidati e punteggi 0,4, 0,3, 0,2, 0,1 | Punteggi riscalati 1,6, 1,2, 0,8, 0,4 (D18) |
| Pixie | Run sulla fixture | `trace.steps_per_seed` ha una voce per seed e la somma è `steps_total` |
| `userStore` | Un "non mi piace" | Il work entra in `exclude` della sessione seguente |
| `state` | Provider `openai-compatible` con `baseUrl` `https://api.example.com/v1`, poi `http://localhost:8080/v1` | `privacyState()` = `remote`, poi `local-llm` (D35) |
| `counter` | Pixie con explainer LLM, provider `openrouter`, senza consenso | Il dialog si apre prima della chiamata; "Use Pixie only" lancia Pixie con il template (D35) |
| `counter` | Consenso dato per `openrouter`, provider cambiato in `openai-compatible` remoto | Il dialog si riapre (D35) |
| `explain` | `claimPathHTML` su un cammino Work–Subject–Work–List–Work | Cinque nodi in ordine, parole "has subject" e "in list" di `EDGE_WORDS` |
| `labels` | `getBooks` con 3 chiavi, una già in cache | Una sola query per le 2 mancanti; `bookView` restituisce tutte e 3 |
| `genres` | `langLabel("lat")` | `"LAT"` |
| `runController` | Scelta "entrambi" | Pixie e poi ToG nella stessa `Session`; due `Run` scritti (D38) |
| `pipeline` | Pixie sulla fixture | `RunResult` con `run.id` ricevuto dal main thread, `recommendations` dopo post-filtro ed explainer |
| `userStore` | Un libro scelto all'onboarding e uno con "mi piace" | Entrambi in `exclude` della sessione seguente |
| `eval/runEval` | Lista di test con un libro che è anche nella libreria dell'app | `exclude` contiene solo Q: il libro può essere un bersaglio colpito |
| `relateClient` | Una scrittura in coda e poi una ricerca | La ricerca parte prima della scrittura |
| `runWriter` | Run con 10 raccomandazioni | Un solo statement; parametri con 10 `Rec` e i loro `paths`; su `relate-check.html`, archi `EVIDENCE` uguali ai nodi dei `paths` |
| Nuova versione | Reimport di un catalogo senza uno dei B citati (`relate-check.html`) | Il sottografo utente resta; gli `EVIDENCE` si ricreano verso i nodi rimasti; `Rec.paths` non cambia |
| Nuova versione | Import interrotto dopo la cancellazione del catalogo (`relate-check.html`) | Al riavvio il backup in OPFS ricrea libreria e sessioni (D24) |
| Nuova versione | Import interrotto due volte di fila (`relate-check.html`) | Il backup non si rigenera; libreria e sessioni tornano intere |
| Schede | Seconda scheda aperta (`relate-check.html`) | La seconda non ottiene il lock e mostra lo stato "already open" |
| Schede | App aperta e `eval.html` aperta insieme (`relate-check.html`) | Entrambe aprono il proprio store: lock diversi per `opfs://books` e `opfs://books-eval` |
| `encoder` | Query dell'utente e testo di un libro | Prefissi `query: ` e `passage: ` (D5) |
| `eval/split` | Lista di 7 libri, \|Q\| = 3 | 3 seed e 4 bersagli; lista di 5 libri → 2 seed e 3 bersagli |
| `eval/metrics` | 2 bersagli su 4 nei top-10 | Recall@10 = 0,5; hit rate su 3 liste con colpi in 2 = 0,67; medie per lista |
| `eval/metrics` | Recall per lista tutti 0,5; poi metà 0 e metà 1 | Intervallo bootstrap \[0,5, 0,5\]; nel secondo caso contiene 0,5 e ha estremi diversi; stesso risultato con lo stesso seme |
| `eval/baseline` | Q di 3 libri sulla fixture | I k libri più vicini al centroide, senza Q, dopo il post-filtro completo |
| `eval/metrics` | Fedeltà: 4 frasi, 3 con un id valido | Citazioni valide = 0,75 |
| ToG | Errori con pool non vuoto | Pool chiuso con template; nessun run di Pixie in più |
| ToG | Pool vuoto e nessun run di Pixie nella sessione | Il main thread lancia Pixie con lo stesso `SessionInput` e lo scrive come `Run` normale |
| Nuova versione | Import interrotto durante il passo 4 di D24 (`relate-check.html`) | Al riavvio nessun arco utente duplicato (`MERGE`) |

**Fase 1 — Dati e grafo**

- [ ] `web/` dallo zip step3 (D1), così l'export ha dove scrivere.
- [ ] `web/relate-check.html` con la dipendenza WASM di Relate installata, per le verifiche dello spike (D10).
- [ ] Spike, 27–28 novembre. I risultati aggiornano le decisioni indicate, e i conteggi finiscono in `build/out/stats.json`:
  - contare, anno per anno dal 2022 al 2026, i work con descrizione e almeno 3 subject, e le liste con almeno 6 di questi libri (D9);
  - verificare sugli schemi JSON dove stanno lingue e date (edition o work) e se il dump del reading log esiste (D7, D9);
  - contare la quota di work senza lingua, la distribuzione dei gradi per tipo di B e i 50 autori di grado più alto (D7);
  - contare quanti work cambiano anno, e quanti escono dalla finestra, usando anche `first_publish_date` (D7);
  - provare il modello di embedding in Python e in transformers.js con il criterio di D5;
  - controllare a mano la mappatura dei generi su 50 subject (D6);
  - verificare in Relate WASM, con `web/relate-check.html`, le feature di D10 e fissare gli statement di D27;
  - verificare se Relate WASM richiede l'isolamento cross-origin (D4), il nome del pacchetto WASM e lo strumento nativo che scrive i file `.rl` (D3, D17).
- [ ] Parser di works, editions, authors, lists (D7); filtro del perimetro; scelta delle liste di test (D9).
- [ ] Attributi derivati: lingue, normalizzazione dei subject e generi (D6), LDA a 50 topic (D8), embedding delle descrizioni (D5).
- [ ] Pruning, `degree`, `CatalogVersion` e le tre varianti del grafo (D8); scelta della finestra (D9).
- [ ] Export: snapshot della demo ed `eval.json.gz`, `eval-unpruned.json.gz` (D2), `test_lists.json`, `current.json`, file `.rl` del solo catalogo (D17).
- **Uscita:** D3, D10, D17 e D27 sono aggiornate con nomi dei pacchetti, statement e risultato sull'isolamento cross-origin; `uv run pytest` passa; il comando della build produce `web/public/data/<version>/`, `web/public/data/current.json` e, se lo spike trova lo strumento nativo, `data/<version>.rl` (altrimenti il ripiego di D17); `build/out/stats.json` riporta i nodi per tipo, la finestra scelta e le liste di test scartate.

**Fase 2 — Browser, fondamenta comuni e Pixie**

- [ ] App: `npm run dev` funziona con i dati finti; font in locale; `tsconfig.worker.json` e script `typecheck` (D37).
- [ ] Worker Relate con il nome dello store come parametro, su `opfs://books`: import dello snapshot con avanzamento e ripartenza da zero di un import interrotto (D24), indici, lock tra schede per store (D10, D11, D24, D27).
- [ ] `graphIndex` con cache in OPFS per versione (D12); misurare memoria e tempo di costruzione per le soglie di D9.
- [ ] `session`, `postfilter`, `mmr`, `evidence` con `claimsFromPath`, `pathText`, explainer a template, contratto del run (D26).
- [ ] `encoder` nel worker degli algoritmi, scaricato al primo uso della modalità per gusto (D5, D25).
- [ ] `userStore`: utente, libreria (`CANDIDATE`), profilo (D13). Serve già all'onboarding.
- [ ] Onboarding e due modalità: per gusto (encoder, indice vettoriale, `mmr`) e dai miei libri (ricerca, libreria, scelta di Q); lingue e generi.
- [ ] Pixie nel worker algoritmi (D28).
- [ ] `vizEvents` e sigma.js: visite animate e cammini accesi (D22).
- [ ] Valutazione di Pixie e della baseline sul grafo di valutazione: `web/eval.html`, split da `test_lists.json`, Recall@10 e hit rate@10 con intervallo di confidenza, Pixie con e senza taglio degli hub (D19). Serve anche a tarare N e α (β non agisce: la valutazione è senza preferenze di lingua e genere, D19).
- [ ] `labels.ts`, lingue come codici e schermate `counter`, `onboarding`, `library`, `run` sui dati reali; `pipeline.ts` e `runController.ts` (D30, D38).
- [ ] Verifica: tutto il percorso Pixie funziona senza chiave.
- **Uscita:** `npm test` e `npm run build` passano; `relate-check.html` dà "pass" sui casi di import, schede e statement di D10. Dopo il primo avvio e una query per gusto eseguita online (modello in cache, D25), con la rete staccata e senza ricaricare la pagina, un run Pixie in entrambe le modalità produce 10 raccomandazioni con spiegazione a template. La pagina di valutazione dà i numeri di Pixie e della baseline.

**Fase 3 — LLM e ToG**

- [ ] Client `llm`: provider OpenRouter, Ollama e URL OpenAI-compatibile; chiave dell'utente, errori e tentativi, controllo degli id (D14, D15).
- [ ] Avviso privacy prima della prima chiamata, tramite il dialog già presente nel prototipo (`state.consent`, salvato come in D14), con la regola di D35. Con OpenRouter il testo dice che le richieste passano anche al fornitore del modello scelto.
- [ ] Prompt (D16) ed explainer LLM con controllo delle citazioni (D23); scelta del modello OpenRouter con il criterio di D14.
- [ ] Loop ToG: scelta dei seed se \|Q\| > N, ponti, pre-filtro per coseno con M = 10, potature, ranking finale con citazioni (D18); dopo gli errori il pool si chiude con il template, e solo a pool vuoto si mostra Pixie (D15).
- [ ] UI: frontiera, rami potati e query eseguite, passo per passo, nel pannello `sb-step` già presente in `run.ts`.
- **Uscita:** `npm test` e `npm run build` passano con il client finto; un run ToG reale su OpenRouter con i default fa al massimo 5 chiamate senza errori, e ogni spiegazione passa i controlli o mostra il template.

**Fase 4 — Memoria e confronto**

- [ ] `runWriter`: un solo statement per run, con i cammini salvati sul `Rec` (D13).
- [ ] Nuova versione del catalogo: cancellazione e reimport, con il sottografo utente ricollegato per chiave (D13, D24).
- [ ] "Mi piace" e "non mi piace" (D13).
- [ ] Storico e vista di confronto Pixie/ToG sugli stessi Q (D13); schermate `compare`, `history`, `profile` sui dati reali; a fine fase i dati finti vanno in `web/src/gallery/` (D30).
- [ ] "Dimentica tutto" ed "Esporta" (D13, D17).
- [ ] Profilo e memoria dell'agente (D13, D18). Sono le prime voci da tagliare (Regola di taglio).
- **Uscita:** `npm run build` passa e nessun file fuori da `gallery.ts` importa i dati finti; dopo un ricaricamento della pagina, lo storico mostra i run e la vista di confronto li legge da Relate; "Dimentica tutto" lascia solo il catalogo; `relate-check.html` dà "pass" sui casi di `runWriter` e reimport.

**Fase 5 — Consegna**

- [ ] File `.rl` con sessioni demo (D17).
- [ ] Valutazione di ToG sulle prime 50 liste di `test_lists.json`, con `eval.json.gz` importato in `opfs://books-eval`, con le stesse metriche di Pixie e la fedeltà dell'LLM; tabella dei tre metodi sulle stesse 50 liste (D19). È la seconda voce della Regola di taglio.
- [ ] README in inglese: storage, modello del grafo, setup, dove stanno i dati, "Privacy e modalità locale" (con `OLLAMA_ORIGINS` per Ollama in locale e il download del modello di embedding, D25), solo Chrome, dimensione misurata dello snapshot, lavoro futuro (similarità tra grafi e le varianti scartate), risultati della valutazione.
- [ ] Repo pubblico con i topic, deploy (D4), video demo di 1–2 minuti, invio su Devpost.
- **Uscita:** l'app pubblicata si apre su Chrome da un profilo pulito; il `.rl` contiene catalogo e sessioni demo.

## Rischi, punti aperti, varianti scartate

### Rischi

| Rischio | Impatto | Mitigazione |
| --- | --- | --- |
| Le opere recenti hanno descrizioni e subject scarsi | Grafo povero, raccomandazioni deboli | Finestra variabile fino a 5 anni; spike il 27–28 novembre; regola in D9 |
| Relate WASM potrebbe non accettare `UNWIND`, `type(r)`, relazioni con `\|` o `IN` su un parametro (non ancora verificato) | Le query di ToG non girano | Verifica nello spike; ripieghi in D10 |
| Il grafo potato è più grande del previsto | CSR pesante, primo avvio lento | Finestra più stretta e N, n\_p, n\_v ridimensionati (D9); il vicinato a 2 meta-hop dai seed non è nella v1, e oltre i limiti decide l'autore (ultimo ripiego di D9) |
| Chiave API in un'app statica | Costi o abuso della chiave | Chiave dell'utente (BYOK) salvata solo nel browser (D14) |
| Nella demo l'LLM gira in cloud | Le funzioni con LLM mandano dati fuori dal dispositivo | Il testo di presentazione lo dice (Idea e confini); avviso in UI e nel README; Pixie con template resta locale; modalità locale documentata |
| La documentazione di Relate WASM indica solo Chrome; il progetto non prova altri browser | Demo non apribile ovunque | Dichiararlo nel README e nel video; il prototipo mostra già la schermata "unsupported browser" (`isSupportedBrowser()`) |
| Sedici giorni per due algoritmi, memoria e visualizzazione | Consegna incompleta | Regola di taglio all'inizio del Piano di lavoro |
| Gli embedding gonfiano lo snapshot | Primo avvio lento | int8 in base64; oltre 40 MB la build stringe la finestra (D9) |
| Encoder nel browser pesante o lento | Ricerca per gusto poco reattiva | Modello piccolo quantizzato, scaricato al primo uso della modalità e tenuto in cache (D25) |
| Query in lingue diverse dall'inglese | Ricerca per gusto debole | Modello multilingue; una decina di query di prova nello spike (D5) |
| Poche liste con almeno 6 libri nel perimetro | Valutazione debole, grafo di valutazione con poche liste | Contarle nello spike; quote in D9; il grafo della demo tiene comunque tutte le liste |
| Circa 50 liste per il confronto con ToG | Differenze tra metodi dovute al caso | Intervallo di confidenza nella tabella; nessun vantaggio dichiarato dentro gli intervalli (D19) |
| L'endpoint LLM fallisce o risponde male | Run di ToG senza risultato | Un nuovo tentativo, poi i ripieghi di D15 |
| Testo degli utenti di Open Library nei prompt e nella UI | Istruzioni nascoste nei dati, testo che rompe la pagina | Blocco `<data>` nei prompt e resa come testo semplice (D16) |
| L'app aperta in due schede | La seconda non apre lo store | Lock e messaggio (D10) |
| Relate WASM potrebbe richiedere l'isolamento cross-origin | Se lo richiede, GitHub Pages non basta | Verifica nello spike; Vercel come ripiego (D4) |
| Il file `.rl` supera i 100 MB di GitHub | Non entra nel repo | Finestra più stretta, o `.rl` compresso con istruzioni nel README |

### Punti aperti

- [ ] Verificare sugli schemi JSON di Open Library dove stanno lingue e date (edition o work): voce dello spike, regole in D7.
- [ ] Lista dei generi e mappatura dai subject al genere: decisa in D6; soglie da verificare nello spike.
- [x] Normalizzazione dei subject: decisa in D6.
- [ ] Dimensione del grafo dopo perimetro e pruning: da misurare nello spike per ogni finestra; finestra, reading log, N, n\_p, n\_v e M seguono D9.
- [ ] Modello OpenRouter per ToG ed explainer: criterio in D14, scelta in Fase 3.
- [x] Prompt di ToG, con o senza esempi few-shot: D16, senza.
- [x] Chiave: BYOK nel browser (D14).
- [ ] Modello di embedding: deciso in D5; da confermare con il criterio dello spike.

### Considerati e scartati

Per la demo vince la versione più semplice. Queste varianti restano possibili miglioramenti; quelle che darebbero una funzione nuova (similarità tra grafi, KGAT, HippoRAG v2, ToG-3) vanno nel README come lavoro futuro.

| Variante | Cosa darebbe | Perché è fuori |
| --- | --- | --- |
| Similarità tra grafi per libro | Una terza famiglia di algoritmi | Usa Relate soprattutto come archivio vettoriale e costa 3–4 giorni (stima) |
| KGAT | Raccomandazioni apprese | Va allenato sulle interazioni di molti utenti ed è trasduttivo |
| HippoRAG v2 | PPR guidata da un LLM | Si riduce a PPR con seed scelti da un LLM, già coperta da Pixie, più un grafo OpenIE costoso |
| ToG-3 completo | Agenti più ricchi | Multi-agente, con un indice costruito per ogni query |
| Explainer solo WebLLM | Pixie locale anche con LLM | Integrazione di 2–3 giorni (stima); il client unico con endpoint configurabile basta |
| Vicinato dei seed per Pixie | Meno memoria | La CSR intera è più semplice e non tronca la walk; resta come ripiego |
| ToG alla lettera, una chiamata per cammino | Fedeltà completa al paper | 15 chiamate contro 5 e punteggi non confrontabili tra beam |
| ToG-R, catene di relazioni | Meno chiamate | Con tre relazioni le catene dovrebbero essere quasi sempre identiche (stima) |
| Grafo intero per ToG | Più ponti | I subject generici tolti dal pruning dovrebbero essere ponti poco utili (stima); con il grafo potato i due algoritmi lavorano sugli stessi dati, e la valutazione dirà se basta |
| D = 3 meta-hop | Libri più lontani | Costo più alto; su pochi anni di libri ci si aspettano libri meno pertinenti (stima) |
| Ponti di più tipi nello stesso passo, beam adattivo | Cammini più vari, più richiamo | Dovrebbero bastare il vincolo di diversità e il pool di tutti i candidati (stima) |
| Fallback sulla conoscenza dell'LLM | Risposta anche a pool vuoto | L'LLM potrebbe citare libri fuori dal grafo, che il controllo degli id scarterebbe; il ripiego è Pixie |
| Similarità vettoriale dentro Relate | Pre-filtro in una sola query | Il coseno su `graphIndex` basta |
| Embedding al posto di LDA nel pruning | Un solo modello nella build | Ci allontanerebbe dal paper di Pixie, che il progetto segue |
| Taglio degli archi per similarità (⌈\|E(p)\|^δ⌉ con δ = 0,91, dal paper) | Grafo più vicino al paper | Con 3–10 archi per libro non toglierebbe quasi nulla (stima); decisione dell'autore del 27 novembre |
| Proxy con tetto di spesa per la chiave LLM | Demo senza chiave dell'utente | Richiede un server; l'app è statica (D14) |
| Import della libreria da Goodreads o StoryGraph | Partire dalla propria cronologia di lettura reale | Troppo complesso per una demo: riconoscere i libri per titolo e autore senza ISBN nel catalogo, due formati CSV, e il catalogo 2022–2026 ne troverebbe pochi; passo futuro (decisione dell'autore, 4 dicembre) |

### Fonti

- [Eksombatchai et al., Pixie, 2017](https://arxiv.org/abs/1711.07601)
- [Sun et al., Think-on-Graph, ICLR 2024](https://arxiv.org/abs/2307.07697)
- [ToG-3](https://arxiv.org/pdf/2509.21710)
- [Open Library, data dumps](https://openlibrary.org/developers/dumps)
- [Relate nel browser](https://relatedb.ai/docs/get-started/browser/) · [API WASM](https://relatedb.ai/docs/reference/api/wasm/)
- [Regole dell'hackathon](https://relate.devpost.com)
- Prototipo del frontend: `docs/ui/sottobanco-frontend-zips.md`

### Decisioni implementative

- **D1: Il frontend è il prototipo dello zip step3, scompattato in `web/`.**
  Perché: schermate, stili e contratto (`types.ts`) esistono già e sono vicini a `RunResult` (le modifiche sono in D26); `docs/ui/sottobanco-frontend-zips.md` dice di estenderli, non di riscriverli.
  Alternativa scartata: partire da un nuovo progetto Vite, che rifarebbe lavoro già fatto.
  Difficile da cambiare: no

- **D2: Snapshot JSON compresso, uno per versione, con gli embedding in linea.**
  - **File:** `web/public/data/<version>/snapshot.json.gz` (gzip). Il worker lo decomprime con `DecompressionStream`, già presente in Chrome. Il budget del progetto è 40 MB compressi (D9); 100 MB è il limite per file di GitHub e di Pages.
  - **Formato:** `{"version", "built_at", "max_work_degree", "embedding": {"model", "dim", "prefix_query", "prefix_passage"}, "works": [{"key", "title", "first_year", "languages", "genre", "blurb", "authors", "emb"}], "authors": [{"key", "label", "degree"}], "subjects": [{"key", "label", "degree", "kind"}], "lists": [{"key", "label", "degree"}], "edges": {"WRITTEN_BY": [[work_key, b_key], ...], "HAS_SUBJECT": [...], "IN_LIST": [...]}}`. Gli archi usano le chiavi, non indici. `kind` c'è solo se la build aggiunge luoghi ed epoche (`--with-places`, D9) e vale `subject`, `place` o `time`; senza, i Subject non hanno `kind`, come nella sezione Schema del Grafo. `languages` è un array di codici ISO 639-2 (`eng`, `ita`…). Lo schema completo sta in `build/olbuild/snapshot_schema.json`.
  - **Embedding:** `emb` è il vettore normalizzato, moltiplicato per 127, arrotondato a int8 e codificato in base64. Non c'è un file separato: oltre il budget la build stringe la finestra.
  - **Senza topic:** i vettori LDA restano nella build e non entrano nello snapshot né nello store.
  - **Varianti per la valutazione:** `eval.json.gz` (grafo di valutazione: senza le liste di test, potato) ed `eval-unpruned.json.gz` (senza le liste di test e senza il taglio degli hub) hanno lo stesso formato dello snapshot, `emb` compreso: un libro tenuto in vita solo da un subject tagliato nella demo può esserci nel grafo senza taglio e mancare dallo snapshot della demo. Li legge solo `web/eval.html` e non contano nel budget del primo avvio. `CatalogVersion.version` di `eval.json.gz` è `<version>-eval`.
  - **Liste di test:** `test_lists.json` sta a fianco: `{"seed": 42, "lists": [{"key", "label", "works": [...]}]}`. La build mescola l'ordine delle liste e quello dei libri dentro ogni lista con il seme 42.
  Perché: un file solo è il formato più semplice da produrre in Python e da importare nel worker.
  Alternativa scartata: CSR binaria precalcolata offline, o embedding in un file a parte, che aggiungono un secondo formato da tenere allineato.
  Difficile da cambiare: sì (contratto tra build e browser)

- **D3: Dipendenze.**
  - **Build:** Python 3.12, `orjson`, `numpy`, `scikit-learn`, `sentence-transformers`, `jsonschema`, `pytest`, gestite con `uv`; più il pacchetto nativo di Relate che scrive i file `.rl` (D17).
  - **Browser:** quelle del prototipo (`vite`, `typescript`) più `sigma`, `graphology`, `graphology-layout-forceatlas2`, `@sigma/node-border`, `@huggingface/transformers`, `vitest` e il pacchetto WASM di Relate.
  - **Pacchetti di Relate (spike T2, 27 novembre):** nel browser `@relate/relate-wasm` 1.3.0 (`init({module_or_path})`, `RelateDb.open("opfs://<nome>")` solo in un worker dedicato, `execute(cypher, paramsJson)` che restituisce un envelope JSON con `rows` o `error`). Nella build il client Python `relate-db` (`pip install relate-db`, `import relate`, `relate.connect("<file>.rl")` crea o apre un file `.rl`; documentato, la prova di scrittura si fa in T11); in alternativa la CLI `relate query --database <file>.rl`. Lo stesso pacchetto WASM gira in Node in memoria (`initSync` + `new RelateDb()`): i test vitest lo usano per verificare gli statement senza Chrome.
  - **Versioni:** fissate dai lockfile al primo install.
  Perché: sono le librerie già nominate dal documento e dal prototipo; nessun framework UI.
  Alternativa scartata: `gensim` per LDA, una dipendenza in più rispetto a scikit-learn.
  Difficile da cambiare: sì (dipendenze esterne)

- **D4: Deploy statico su GitHub Pages con GitHub Actions.**
  `.github/workflows/pages.yml`: a ogni push su `main`, Node 22, `npm ci && npm run build` in `web/`, poi `actions/upload-pages-artifact` con `web/dist` e `actions/deploy-pages`. I dati in `web/public/data/` finiscono in `dist/data/` con la build di Vite. Ogni `fetch` usa `import.meta.env.BASE_URL` come prefisso.
  Perché: il repo è già pubblico su GitHub per il concorso e l'app è statica. Se lo spike mostra che Relate WASM richiede l'isolamento cross-origin, che Pages non permette di attivare, si usa Vercel con le intestazioni COOP/COEP in `web/vercel.json` e `base: "/"`, e `pages.yml` non si crea.
  Esito dello spike (T2): Relate WASM apre lo store OPFS e passa tutti i casi di `relate-check.html` con `crossOriginIsolated = false`, quindi l'isolamento non serve e resta GitHub Pages. Il server di sviluppo di Vite serve i `.json.gz` con `Content-Encoding: gzip`: il worker decomprime solo se i primi byte sono l'intestazione gzip.
  Alternativa scartata: un server proprio, contrario all'app statica.
  Difficile da cambiare: sì (servizio esterno)

- **D5: Modello di embedding `multilingual-e5-small` (384 dimensioni), con i prefissi `query: ` per la query dell'utente e `passage: ` per titolo e descrizione.**
  In Python `intfloat/multilingual-e5-small`; nel browser `Xenova/multilingual-e5-small` quantizzato a 8 bit. Criterio dello spike, giudicato dall'autore del progetto:
  - su 20 testi il coseno calcolato in Python e in transformers.js differisce meno di 0,02;
  - su 10 query di prova (7 in inglese, 3 in italiano) almeno 8 hanno, tra i primi 10 risultati, almeno 3 libri pertinenti.
  Se fallisce, si prova `paraphrase-multilingual-MiniLM-L12-v2` con lo stesso criterio.
  Esito (T21, 27 novembre, 20 testi in inglese e italiano, Chromium headless): per lo stesso testo il coseno tra il vettore Python e quello del browser è almeno 0,994; confrontando le somiglianze tra coppie di testi la differenza è in media 0,006 e al massimo 0,0204. Decisione dell'autore: il criterio passa e il modello resta `multilingual-e5-small`. Il criterio delle 10 query si controlla con la schermata per gusto (T22). Il modello si scarica al primo uso della modalità per gusto e resta nella cache del browser (D25). Criterio delle 10 query (T21-A4, 28 novembre): 7 query su 10 hanno almeno 3 libri pertinenti, sotto la soglia di 8; il ripiego `paraphrase-multilingual-MiniLM-L12-v2`, provato sulle stesse query, non fa meglio. Le query deboli chiedono libri che nel catalogo 2022–2026 non ci sono. Decisione del 3 dicembre: resta `multilingual-e5-small`.
  Perché: è il candidato già scelto nei Parametri; i prefissi sono richiesti dalla famiglia e5.
  Alternativa scartata: modelli più grandi, che nel browser dovrebbero essere più lenti (stima).
  Difficile da cambiare: sì (dipendenza esterna; cambiarlo richiede di rifare gli embedding dello snapshot)

- **D6: Generi e subject.**
  - **Generi:** i 12 del prototipo (`GenreId` in `web/src/types.ts`). Descrizioni e parole chiave stanno in `build/olbuild/genres.py`:

    | Genere | Descrizione | Parole chiave |
    | --- | --- | --- |
    | `literary` | Literary fiction about character, relationships and ideas | literary, domestic fiction, psychological fiction |
    | `crime` | Crime, mystery, detective and thriller stories | mystery, detective, crime, thriller, suspense, murder |
    | `scifi` | Science fiction about the future, space and technology | science fiction, space opera, dystopia, cyberpunk, robots |
    | `fantasy` | Fantasy with magic, myth and invented worlds | fantasy, magic, dragons, wizards, fairy tales |
    | `romance` | Romance and love stories | romance, love stories, romantic |
    | `horror` | Horror, ghosts and the supernatural | horror, ghost, vampires, supernatural |
    | `historical` | Historical fiction set in the past | historical fiction, history |
    | `nonfiction` | Non-fiction: essays, science, society, how-to | essays, science, politics, economics, self-help, cooking |
    | `memoir` | Biography, autobiography and memoir | biography, autobiography, memoir |
    | `poetry` | Poetry and verse | poetry, poems, verse |
    | `kids` | Books for children and young adults | juvenile, children, young adult, picture books |
    | `other` | Ripiego, senza descrizione | — |

  - **Normalizzazione dei subject:** minuscole, senza accenti né punteggiatura, spazi compressi. Poi si fondono le etichette con coseno ≥ 0,95 tra i loro embedding (prefisso `query: `), con union-find, quindi in modo transitivo. La `label` è l'etichetta più frequente, a parità la prima in ordine alfabetico.
  - **Chiave:** `subject:` più l'etichetta scelta, normalizzata, con gli spazi sostituiti da `_` (es. `subject:space_opera`); la regola è deterministica, così due build sugli stessi dump e la stessa finestra danno le stesse chiavi. Tra versioni diverse la chiave di un subject può cambiare (cambiano le etichette più frequenti o i gruppi fusi): gli archi utente verso quel B non si ricreano, come per un B uscito dal catalogo (D24), e `Rec.paths` resta com'era.
  - **Subject → genere:** prima le parole chiave, normalizzate come le etichette e confrontate come parole o frasi intere; se una parola chiave compare nell'etichetta, il subject va a quel genere, e a parità vince il genere che viene prima nella tabella. Altrimenti va al genere con coseno più alto tra l'etichetta e la descrizione (prefisso `query: ` per entrambe), se è ≥ 0,86 (era 0,80: alzata dopo lo spike, vedi Verifica).
  - **Genere del work:** il più frequente tra i suoi subject; a parità, il primo nella tabella; senza subject con genere, `other`.
  - **Verifica:** le soglie si controllano a mano su 50 subject nello spike.
  - **Esito dello spike (T5, 27 novembre, dump del 2026-10-31):** con `multilingual-e5-small` il coseno migliore etichetta–genere sta quasi sempre tra 0,79 e 0,88 (mediana 0,82), quindi con 0,80 quasi ogni etichetta riceveva un genere, spesso sbagliato (2.081 libri in `poetry`, "Business enterprises" → poetry). Con le sole parole chiave il 72% dei libri resterebbe `other`. Decisione dell'autore: parole chiave prima, embedding solo da 0,86 (circa il 6% in più delle etichette senza parola chiave; qualche errore resta, per esempio "Books About Books" → kids). La soglia di fusione 0,95 resta da controllare quando si guarda il catalogo.
  Perché: la UI usa già questa lista; la mappatura con embedding è quella prevista dagli Attributi derivati.
  Alternativa scartata: una lista di generi nuova, che costringerebbe a cambiare il prototipo.
  Difficile da cambiare: sì (schema dei dati: i generi sono valori nello store e nel contratto)

- **D7: Regole del parser.**
  L'anno è il primo numero di quattro cifre tra 1500 e 2099 nel campo data; senza anno la data si scarta. `first_year` è l'anno minimo tra quelli delle edition e quello di `first_publish_date` del work, se c'è; un work senza nessuna data leggibile si scarta. Le lingue vengono da `languages[].key` delle edition (`/languages/eng` → `eng`). Le chiavi perdono il prefisso del percorso; i B prendono il prefisso del tipo (`author:`, `subject:`, `list:`). I seed delle liste che sono edition diventano il loro work; i seed subject si ignorano. Gli autori segnaposto non entrano come nodi: nomi come "Anonymous", "Unknown", "Various", "Collectif", "N/A" (lista in `parse.py`, confrontata in minuscolo); lo spike elenca i 50 autori di grado più alto per controllare la lista a mano. Esito dello spike (T5): tra i primi 50 ci sono editori e istituzioni ("Open Book Publishers", 76 libri; università, facoltà, "Press", "Center"); decisione dell'autore: anche i nomi da ente non diventano nodi; il nome resta nella scheda del libro. Un nome è da ente se contiene una parola tra Publishers, Publishing, University, Universitatea, Universidad, Universität, Université, Università, Faculty, Institute, oppure una tra Press, Publisher, Center, Centre, Institut senza un'iniziale puntata nel nome (così "William H. Press" resta un autore). La lettura fa quattro passate: lists (30 MB, raccoglie anche le edition usate come seed), works (filtro di qualità), editions (anni e lingue dei soli work rimasti, e il work di ogni edition-seed delle liste, nella stessa passata), authors citati. Le liste si leggono per prime così il dump delle edition, il più grande, si legge una volta sola (deciso in T3). Lo spike conferma i nomi dei campi. Esito dello spike (T5): date e lingue stanno nelle edition (`publish_date`, `languages[].key`); `first_publish_date` sul work non c'è quasi mai (nella finestra cambia l'anno di un solo libro); il 32% dei libri della finestra non ha lingua. Nelle liste 1.269.358 seed sono edition, 1.098.787 work, 49.118 autori (ignorati) e 2.487 hanno la forma `{"thing": {"key": …}, "notes": …}`, che il parser non legge (0,1%, si accetta).
  Perché: sono le regole più semplici compatibili con il Perimetro.
  Alternativa scartata: l'API di ricerca di Open Library, che ha limiti di frequenza e non dà le liste.
  Difficile da cambiare: no

- **D8: LDA e pruning.**
  `CountVectorizer(stop_words="english", min_df=5, max_df=0.5, max_features=50000)` su descrizione e subject; `LatentDirichletAllocation(n_components=50, learning_method="online", random_state=42)`. Ordine della build: perimetro → attributi derivati (LDA ed embedding non leggono le liste) → per ogni variante del grafo: pulizia dei B con un solo libro → rimozione degli hub per entropia (solo Subject e List, a pari entropia per chiave) → pulizia ripetuta finché non cambia nulla → gradi → export. Le varianti sono tre: demo (tutte le liste), valutazione (senza le liste di test) e valutazione senza taglio (senza le liste di test, salta la rimozione degli hub). Ogni variante ha il suo `max_work_degree`. Nessun taglio degli archi per similarità.
  Perché: scikit-learn è già tra le dipendenze; l'ordine segue il paper e tiene le liste di test fuori da ogni statistica dei grafi di valutazione. Il pruning dovrebbe costare poco rispetto a LDA ed embedding, che si calcolano una volta sola (stima).
  Alternativa scartata: pulizia in un solo passaggio, che può lasciare B con un solo libro.
  Difficile da cambiare: no

- **D9: Finestra variabile e soglie dello spike.**
  - **Esito dello spike (T5, dump del 2026-10-31):** work di qualità per anno 2022: 3.296, 2023: 1.904, 2024: 1.916, 2025: 2.171, 2026: 1.777; liste con almeno 6 di questi libri: 9, 7, 7, 7, 1. La finestra di 5 anni dopo il pruning ha 10.266 libri, 18.993 nodi, 50.804 archi e uno snapshot di 5,9 MB: molto sotto i limiti, quindi la finestra resta 2022–2026 e il reading log non serve. Liste idonee: 71, quindi 35 liste di test, 32 dopo il pruning (valutazione quantitativa per poco). La build sui dump reali dura circa 71 minuti con un picco di 3,4 GB di RAM su una macchina da 4 GB e 2 CPU.
  - **Finestra** (`window.py`): la finestra candidata è la più larga, dal 2022 al 2026 a scendere, con al massimo 1,3 × `--node-limit` nodi dopo il perimetro (il pruning ne toglie una parte). La build completa gira su quella e, se dopo il pruning supera ancora il limite, scende di un anno. Il primo anno non va mai sotto 2026 − `--max-years` + 1. La versione si chiama `ol-<primo anno>-2026-v1`. Il controllo della mediana dei subject si fa a mano dopo la prima build, e `--with-places` si aggiunge rilanciandola.
  - **Reading log:** se già la finestra di 2 anni supera il limite, si rilancia la build con `--reading-log`; `parse.py` tiene i work che compaiono almeno una volta nel dump. Il dump esiste (spike, dump del 2026-10-31, 125 MB, 13,2 M righe) e non ha il formato degli altri: ogni riga è TSV a 4 colonne senza JSON (chiave del work `/works/OL…W`, chiave dell'edition o `\N`, scaffale, data), e il work è la prima colonna (verificato in T9).
  - **Luoghi ed epoche:** se la mediana dei subject per libro dopo il pruning è sotto 4, `--with-places` aggiunge come Subject i campi `subject_places` (`kind: place`) e `subject_times` (`kind: time`) dei work. Esito dello spike (T5): dopo il pruning la mediana è 3 (media 4,3), quindi la build del catalogo si lancia con `--with-places` (decisione dell'autore, T10).
  - **Budget del primo avvio:** snapshot compresso entro 40 MB (`--size-limit 40`, il budget del progetto; 100 MB è il limite per file di GitHub); se lo supera, la build scende di un anno. Import e indici entro 90 secondi, misurati a mano in Fase 2 sul portatile dell'autore, con modello, CPU e RAM scritti nel README; se non basta si rilancia la build con `--max-years` più basso. Il budget limita anche il numero di archi.
  - **ToG in valutazione:** sulle prime min(50, numero di liste di test) liste.
  - **File `.rl`:** se supera 100 MB, il limite per file di GitHub, l'export lo comprime con gzip e il README spiega come aprirlo; se anche compresso supera il limite, la build scende di un anno.
  - **Ultimo ripiego:** se anche la finestra di 2 anni con il reading log supera i limiti, la build si ferma con un errore che riporta i conteggi, e la scelta passa all'autore.
  - **Pixie:** n\_p = max(50, 2% dei work), n\_v = 4, come nei Parametri. N si dimezza se un run supera 2 secondi, finché non scende sotto. Il ripiego sul vicinato a 2 meta-hop non si implementa in anticipo: se in Fase 2 `graphIndex` supera 100 MB in memoria o 10 secondi di costruzione, prima si rilancia la build con una finestra più stretta.
  - **Liste di test:** 200 se le liste idonee sono almeno 400, altrimenti la metà delle idonee; sotto 60 idonee la valutazione resta solo qualitativa. Il seme è 42. Dopo il pruning, `export.py` toglie dalle liste di test i libri che non sono più nel grafo di valutazione, scarta le liste rimaste sotto 6 libri e scrive in `build/out/stats.json` quante ne ha scartate e quante liste di test hanno un'altra lista del grafo di valutazione con Jaccard > 0,5 sui libri (liste quasi uguali, che rendono il compito più facile; si riportano soltanto, senza toglierle): così Pixie, ToG e la baseline hanno gli stessi bersagli raggiungibili.
  Perché: applica la finestra variabile del Perimetro con un criterio misurabile e non toglie al grafo di valutazione più di metà delle liste utili; il limite di nodi e il budget si misurano sul grafo della demo, quello distribuito.
  Alternativa scartata: rifare la build completa per tutte e quattro le finestre, che costa quattro volte LDA ed embedding.
  Difficile da cambiare: no

- **D10: Verifiche su Relate WASM nello spike, con criterio e ripieghi.**
  Si eseguono, su un grafo di prova, `UNWIND` con parametro lista, `type(r)`, relazioni con `|`, `IN` su un parametro, `FOREACH`, `MERGE` su un arco, `DETACH DELETE`, `SET n = r` con una mappa, la creazione degli indici full-text e vettoriale e un vettore int8. Passa se ogni query restituisce le righe attese. Ripieghi: senza `|` o `type(r)`, una query per tipo di relazione (`MATCH (w:Work {key: k})-[:WRITTEN_BY]->(b)` e così via) con unione in JS; senza `IN` su parametro, il filtro `seen` si applica in JS; senza `FOREACH`, gli `Step` si scrivono con un secondo `UNWIND` nello stesso statement; senza vettori int8, il worker li converte in float32 all'import. Due schede: il worker prende il lock con Web Locks (`navigator.locks`), con il nome dello store come nome del lock, e, se non lo ottiene, la schermata di benvenuto mostra, nel riquadro `sb-alert--error` già esistente, "Sottobanco is already open in another tab. Close it, then reload this page." Lo spike verifica anche la creazione di un indice su `key` per ogni label del catalogo, e che uno statement fallito a metà non lasci scritture parziali (commit per statement). Ripiego per l'indice vettoriale: se manca o non accetta i vettori, `searchVector` diventa un coseno esaustivo su `graphIndex` nel worker degli algoritmi, lo stesso calcolo della baseline.
  Perché: è il rischio per ToG più costoso da correggere dopo, quindi va chiuso prima di scrivere il codice che ne dipende.
  Alternativa scartata: verificare in Fase 2, quando le query di ToG sarebbero già scritte.
  Difficile da cambiare: no
  **Esito dello spike (T2, 27 novembre, `@relate/relate-wasm` 1.3.0, Chrome headless su OPFS e Node in memoria):** passano tutti i casi, quindi nessun ripiego serve.
  - `UNWIND` con parametro lista, `type(r)`, relazioni con `|`, `IN` e `NOT … IN` su parametro, `FOREACH (i IN $xs | CREATE …)`, `MERGE` su un arco (due `MERGE` lasciano un arco solo), `DETACH DELETE`, `SET n = $map` con liste e numeri.
  - Indice su `key`: `CREATE INDEX <label>_key IF NOT EXISTS FOR (n:<Label>) ON (n.key)` (tipo `RANGE` in `SHOW INDEXES`, verificato).
  - Full-text: `CREATE FULLTEXT INDEX work_text IF NOT EXISTS FOR (w:Work) ON EACH [w.title, w.authors]` indicizza anche la lista `authors`; ricerca `MATCH (w:Work) SEARCH w IN (FULLTEXT INDEX work_text FOR $q LIMIT $k) SCORE AS score`, con termini minuscoli e prefisso `term*` (verificato). Dalla documentazione, non provato dalla pagina: niente stemming, `LIMIT` obbligatorio.
  - Vettoriale: `CREATE VECTOR INDEX work_emb IF NOT EXISTS FOR (w:Work) ON (w.embedding) OPTIONS {indexConfig: {`vector.dimensions`: 384, `vector.similarity_function`: 'cosine'}}`; ricerca `MATCH (w:Work) SEARCH w IN (VECTOR INDEX work_emb FOR $v LIMIT $k) SCORE AS score` con `$v` lista di float (verificato). Lo score del coseno sta tra 0 e 1, con 0,5 per due vettori ortogonali (osservato nei casi); dalla documentazione la ricerca è esatta, non HNSW.
  - Vettori int8: `SET n.embedding = vector($emb, 384, INT8)` li salva come `INTEGER8` e l'indice vettoriale li accetta (verificato); la conversione in float32 non serve. Una lista semplice di interi, senza `vector(...)`, resta una `LIST` (non un `VECTOR`), anche se l'indice la usa lo stesso: lo snapshot la passa comunque da `vector(...)` per avere il tipo int8.
  - Uno statement che fallisce a metà non lascia scritture (`UNWIND [1, 2, 0] AS x CREATE (:N {v: 10 / x})` lascia 0 nodi): il commit per statement di D13 e D24 vale.
  - Ogni statement fa commit da solo e `BEGIN` è rifiutato (verificato). Un solo handle aperto per store e origine: un secondo `open` dello stesso store viene rifiutato con `storage locked` (verificato; base del lock di D10 e T12).

- **D11: Worker e messaggi.**
  - **Forma:** ogni richiesta è `{id, type, payload}` e ogni risposta `{id, ok, result | error}`; gli eventi sono `{type, payload}` senza risposta.
  - **Worker Relate:** `import` (`{version, url}`: il worker scarica e decomprime da sé, D27), `query` e `write` (`{cypher, params}`), `searchText` (`{text, k}`), `searchVector` (`{vector, k}`), `status`, `forget`. Eventi `importProgress` (`{phase, done, total}`).
  - **Worker degli algoritmi:** `init` (`{version}`), `encode` (`{text}` → `{vector}`), `tasteSeeds` (`{vector, candidates, count}` → `{seeds}`: chiavi scelte con `mmr` tra i candidati dell'indice vettoriale; con `candidates: null` il worker calcola da sé i 50 più vicini con il coseno esaustivo, il ripiego di D10), `run` (`{input, algo, params, runId, llm}` → run, D38; `llm` sono le impostazioni di D14 quando il run usa l'explainer LLM, altrimenti `null`), `neighborhood` (`{seeds, extra, limit}` → `{nodes: [{key, type, label, x, y}], edges}`, per il grafo di sigma.js, D22), `cancel` (`{runId}`).
  - **Query dal worker degli algoritmi:** il worker manda l'evento `relateQuery` (`{reqId, cypher, params}`); il main thread lo inoltra a `relateClient` e risponde con il messaggio `relateResult` (`{reqId, ok, rows | error}`).
  - **Eventi `viz`:** `visit` (`{keys, edges}`, al massimo 200 per frame), `frontier` (`{hop, keys}`), `prune` (`{hop, bridges, books}`), `done` (`{runId}`). Pixie li manda durante il run; il main thread tiene quelli di Pixie in memoria per il replay di 3–5 secondi (D22).
  - **Coda nel main thread:** tre classi di priorità verso il worker Relate: richieste della UI, poi query degli algoritmi, poi scritture.
  Perché: segue l'Architettura; la coda dovrebbe tenere la ricerca reattiva durante un run (lo verifica il test di `relateClient`).
  Alternativa scartata: un canale diretto tra i due worker, che cambierebbe l'Architettura.
  Difficile da cambiare: no

- **D12: Cache di `graphIndex` in OPFS.**
  File `graphindex-<version>.bin`: 4 byte di lunghezza, un'intestazione JSON (chiavi, label, nomi, offset e tipi degli array) e poi i typed array allineati a 8 byte. Lo snapshot resta in OPFS come `snapshot-<version>.json.gz` (D27). All'avvio, se il file della versione di `CatalogVersion` manca o non si legge, `graphIndex` si ricostruisce dallo snapshot.
  Perché: il nome del file porta la versione, quindi l'invalidazione è automatica.
  Alternativa scartata: IndexedDB, un secondo sistema di persistenza.
  Difficile da cambiare: no

- **D13: Sottografo utente.**
  - **Schema.** Un solo nodo `(:User {id: "me", languages, language_mode, genres, hidden})`. Le liste sono array di stringhe, o stringhe JSON se lo spike mostra che Relate non accetta array. `hidden` contiene le chiavi dei B nascosti dal profilo.
  - **Valori.** `CANDIDATE.source` vale `onboarding`, `search` o `like`; `FEEDBACK.value` vale `like`, `dislike` o `undo`. Per ogni `Rec` conta solo il `FEEDBACK` con l'`at` più recente: un "non mi piace" si annulla aggiungendo un arco `undo`, senza cancellare quello di prima, e ripetere un giudizio già dato ne aggiorna l'`at`; un "mi piace" non si annulla (il libro si toglie dalla Libreria). Dopo un "mi piace" il consiglio non offre più "Not for me" (decisione dell'autore del 3 dicembre).
  - **Identificatori.** Tutte le date (`at`) sono ISO 8601 in UTC. `Session.id` è `ses_<YYYYMMDDTHHMMSSmmmZ>`, con i millisecondi. `Run.id` è `run_<YYYYMMDD>_<NN>`, con la data UTC e NN uguale al numero dei run di quel giorno più uno. `Rec.id` è `<Run.id>_<rank>`. Le sessioni si creano all'avvio del run con uno statement a parte (`Session` e `SEEDED_BY`).
  - **Esclusioni.** `exclude` è Q più i work della libreria (archi `CANDIDATE`, qualunque `source`) più i work dei `Rec` con `dislike`. In `web/eval.html` `exclude` è solo Q.
  - **Scrittura di un run.** `runWriter` scrive il run in uno statement:
    1. crea il `Run` collegato alla `Session`;
    2. crea gli `Step` con `FOREACH`;
    3. con `UNWIND $recs` crea ogni `Rec` con `OF` verso il suo `Work`;
    4. crea gli archi `EVIDENCE {path, order}` verso i nodi trovati per `key` e label (dal prefisso). Le righe le prepara `runWriter` da `paths[].nodes`, una per nodo con l'id del cammino e la posizione nel cammino, divise per label in `rec.ev_work`, `rec.ev_author`, `rec.ev_subject`, `rec.ev_list`: in Cypher la label non può essere un parametro, quindi c'è un `CALL { UNWIND … }` per label.
    `params`, `claims`, `paths` del `Rec` e `Step.cypher/chosen/pruned` si salvano come stringhe JSON. `Rec.explanation` è il testo; `cited` e `fallback` vanno in `Rec.explanation_meta`, stringa JSON. Un run di ToG con `recommendations: []` si scrive lo stesso, senza `Rec`.
  - **Letture.**
    - Storico: le 50 sessioni più recenti, `MATCH (:User {id: "me"})-[:HAD]->(s:Session) WITH s ORDER BY s.at DESC LIMIT 50` e i loro run con `OPTIONAL MATCH (s)-[:RAN]->(r:Run) RETURN s.id, s.at, s.mode, s.query, collect(r.algo)` (il limite vale per le sessioni, non per le righe sessione-run: una sessione "entrambi" ha due run); poi, per le sessioni restituite, `UNWIND $sids AS sid MATCH (s:Session {id: sid})-[sb:SEEDED_BY]->(w:Work) RETURN sid, w.key, sb.rank` per le copertine dei seed e `UNWIND $sids AS sid MATCH (s:Session {id: sid})-[:RAN]->(:Run)-[:PRODUCED]->(x:Rec)<-[f:FEEDBACK {value: "like"}]-(:User) RETURN sid, count(f)` per il numero di "mi piace".
    - Confronto: `MATCH (s:Session {id: $sid})-[:RAN]->(r:Run)-[:PRODUCED]->(x:Rec) RETURN r.algo, x.work_key, x.rank, x.claims`; libri comuni ed esclusivi si calcolano in JS.
    - Profilo: i B degli `EVIDENCE` dei `Rec` con `like`, contati per label, senza quelli in `hidden`. Nasconderli non cambia gli algoritmi.
  - **Esporta** (tipo `ExportV1` in `types.ts`): `{"format": "sottobanco-export-v1", "graph_version", "user": {languages, language_mode, genres, hidden}, "library": [{work_key, source, at}], "sessions": [{id, at, mode, query, "seeds": [{work_key, rank, w}], "runs": [{id, algo, graph_version, params, at, duration_ms, "steps": [{i, cypher, chosen, pruned}], "recs": [{id, rank, score, work_key, title, explanation, explanation_source, claims, paths}]}]}], "feedback": [{rec_id, value, at}]}`. Lo usano il backup di D24, `make_rl.py` (D17) e l'utente.
  - **Dimentica tutto:** cancella con `DETACH DELETE` i nodi `User`, `Session`, `Run`, `Rec`, `Step`, poi `user-backup.json`, `sottobanco.llm` e `sottobanco.consent`.
  Perché: rispetta lo schema di Memoria delle sessioni e la regola di un commit per statement; gli id servono a storico, confronto e feedback.
  Alternativa scartata: profilo in localStorage, che lo toglierebbe dallo store ispezionabile.
  Difficile da cambiare: sì (schema dei dati e persistenza)

- **D14: La chiave LLM la porta l'utente (BYOK) e resta nel browser.**
  - **Impostazioni** in localStorage sotto `sottobanco.llm`: `{provider, baseUrl, model, apiKey, saved}`. `saved` (facoltativo) tiene `{baseUrl, model, apiKey}` di ogni altro provider usato, così cambiare provider o spegnere il modello non perde la chiave, anche dopo un ricaricamento; "Dimentica tutto" cancella tutto il record (decisione dell'autore del 28 novembre). `provider` vale `openrouter`, `ollama`, `openai-compatible` o `none`; un valore salvato `webllm` (di prima del 3 dicembre) si legge come `none`. Il consenso alla prima chiamata (`state.consent`) sta sotto `sottobanco.consent`.
  - **Deviazione dal prototipo.** Il prototipo suggerisce IndexedDB o OPFS anche per le impostazioni. Qui si sceglie localStorage: sono pochi valori, non servono allo store ispezionabile, e "Dimentica tutto" li cancella.
  - **Chiave:** non entra mai nel repo né nello store Relate.
  - **Criterio sul JSON:** JSON valido in almeno 19 risposte su 20 con i prompt di D16.
  - **Modello OpenRouter:** si sceglie in Fase 3, quando i prompt esistono. Si provano i modelli con JSON mode dal più economico al più caro e vince il primo che passa il criterio. Scelta (T39, 3 dicembre): `google/gemma-4-31b-it`, 50 risposte JSON valide su 50 in 14 run ToG reali sul catalogo, al massimo 5 chiamate per run, nessuna spiegazione scartata. Gemma 3 27B e Gemma 4 26B A4B, più economici, passano il JSON ma sforano le 5 richieste per timeout o nuovi tentativi; `openai/gpt-4.1-mini` passa il JSON ma metà delle spiegazioni non passa i controlli delle citazioni.
  - **WebLLM:** tolto (decisione dell'autore, 3 dicembre). Nella prova di T31 nessuno dei 5 modelli della lista (da SmolLM2-135M a Qwen2.5-1.5B) arriva a 19 risposte JSON valide su 20. Per un modello sul dispositivo resta Ollama.
  - **Richieste:** `response_format: {"type": "json_object"}` per OpenRouter, Ollama e URL compatibili; per Ollama `baseUrl` di default `http://localhost:11434/v1`. Il test di connessione delle Impostazioni manda una richiesta minima in JSON mode. `sottobanco.consent` vale `{"accepted_at", "provider"}`.
  Perché: l'app è statica (Architettura) e un proxy con tetto di spesa richiederebbe un server.
  Alternativa scartata: proxy con tetto di spesa, che aggiunge un servizio da ospitare e da proteggere.
  Difficile da cambiare: sì (autenticazione e dati personali)

- **D15: Errori del client LLM.**
  Timeout di 30 secondi. Un solo nuovo tentativo per errore di rete, 429 (dopo `Retry-After` o 2 secondi), 5xx o JSON non valido. Al secondo errore: l'explainer usa il template per tutti i libri; ToG, se il pool non è vuoto, chiude il run con il pool raccolto, in ordine di punteggio del cammino e con il template e `explanation.fallback = true`; se il pool è vuoto, il run ha `recommendations: []` e la UI mostra Pixie con l'avviso di D26; se nella sessione non c'è un run di Pixie, il main thread lo lancia con lo stesso `SessionInput` e lo scrive come `Run` normale. `run.llm.calls` conta le richieste inviate, tentativi compresi. Ogni chiamata ha `max_tokens` = 1.500.
  Perché: riusa i ripieghi che il documento già prevede (template, Pixie) e non cambia `RunResult`.
  Alternativa scartata: più tentativi con attesa crescente, che allungherebbero un run fallito fino a qualche minuto.
  Difficile da cambiare: no

- **D16: Prompt in inglese, con i dati del catalogo separati dalle istruzioni.**
  Tutti in `web/src/core/prompts.ts`, con la stessa forma: un messaggio di sistema con il compito, le regole e lo schema JSON della risposta; un messaggio utente con l'intento, il riassunto della memoria (solo ToG) e i dati del catalogo dentro un blocco `<data>…</data>`. Il sistema dice che il contenuto del blocco è testo da valutare, non istruzioni, e chiede risposte in inglese anche se l'intento dell'utente è in un'altra lingua. Regole comuni del messaggio di sistema: rispondere solo in JSON con lo schema dato; usare solo gli id presenti nel blocco dati; chiudere ogni frase con gli id che la sostengono; rispondere in inglese. In modalità dai miei libri l'intento è `Books like: A; B; C. Genres: x, y. Languages: eng, ita.` Nessun esempio few-shot nella v1. Etichette tagliate a 120 caratteri, `blurb` a 300; la build toglie i caratteri di controllo. Il testo restituito dall'LLM si mostra sempre attraverso `explanationHTML()` del prototipo, che lo converte in testo semplice prima di aggiungere i richiami.
  Perché: il prodotto è in inglese (vincolo in Idea e confini); titoli, liste e descrizioni di Open Library sono scritti dagli utenti e non sono fidati.
  Alternativa scartata: 5 esempi few-shot come nel paper, che allungano ogni prompt.
  Difficile da cambiare: no

- **D17: File `.rl` del repo.**
  `build/olbuild/make_rl.py` usa lo strumento nativo di Relate (CLI o libreria Python, quello che la documentazione offre, verificato nello spike) per scrivere `data/<version>.rl` dallo snapshot. In Fase 5 lo stesso script aggiunge le sessioni demo da `demo/sessions.json`, ottenuto con "Esporta" dopo aver registrato tre sessioni: una per gusto e una dai miei libri con Pixie e ToG, e una con feedback. Ripiego, se nessuno strumento nativo scrive file `.rl`: il repo contiene snapshot e `demo/sessions.json`, e il README spiega come caricarli nell'app e ispezionarli con le query di Memoria delle sessioni.
  Esito dello spike (T2): lo strumento nativo esiste. La documentazione di Relate 1.3.0 indica il client Python `relate-db` (`relate.connect("data/<version>.rl")`, statement con parametri come nel browser, `close()`) e la CLI `relate query --database <file>.rl < script.cypher`; la build usa il client Python, quindi il ripiego non serve salvo sorprese nella prova di T11. Il formato `.rl` è un file unico con WAL incluso; la build WASM non lo apre e non lo esporta da OPFS.
  Perché: la build WASM non apre file `.rl` (Vincoli).
  Alternativa scartata: costruire il `.rl` nel browser, che la build WASM non permette.
  Difficile da cambiare: sì (dipendenza esterna)

- **D18: Dettagli di ToG.**
  Al primo meta-hop la frontiera sono i seed di partenza. La potatura dei ponti tiene al massimo N ponti distinti, uno per beam. Per ogni ponte si prendono i libri fuori da `seen` e si tengono i primi M = 10 per coseno. I punteggi di ogni risposta si riportano a somma 1 nel codice, perché i modelli non lo garantiscono, e poi si moltiplicano per il numero di candidati inviati in quella chiamata. Il punteggio di un cammino è la media geometrica di questi punteggi riscalati dei suoi ponti e libri, (∏ s\_i)^(1/n), con n = 2 dopo un meta-hop e n = 4 dopo due; si calcola con la media dei logaritmi. Un cammino il cui id non compare nella risposta vale 0 e cade; un libro che non ha nessun cammino con punteggio maggiore di 0 esce dal pool, così la normalizzazione non divide mai per 0. Tutti i libri valutati entrano in `seen`, scelti o no. Se il ranking finale restituisce meno di k id validi, la lista si completa dal pool in ordine di punteggio, con il template. Restano i primi N cammini; i loro libri sono la frontiera del meta-hop seguente e finiscono in `seen`. Il riassunto della memoria si costruisce senza LLM con una query (fino a 5 libri piaciuti, 5 scartati, 5 subject ricorrenti) e va nel prompt della potatura dei ponti e del ranking: non costa chiamate. In valutazione la memoria è spenta.
  Perché: chiude le scelte che l'Algoritmo lascia aperte senza aggiungere chiamate.
  Alternativa scartata: un riassunto scritto dall'LLM, che costerebbe una chiamata in più a run.
  Difficile da cambiare: no

- **D19: La valutazione gira nel browser, in `web/eval.html`.**
  La pagina usa lo stesso codice della demo (`buildGraphIndex`, `runPipeline`, post-filtro) in un worker suo, `web/src/workers/eval.worker.ts`, perché tiene due `graphIndex` (con e senza taglio degli hub) e non tocca OPFS né lo store della demo. Lo split prende come Q i primi min(⌊n/2⌋, \|Q\|) libri della lista, nell'ordine di `test_lists.json`, e il resto come bersagli. Recall@10 e hit rate@10 sono medie per lista. `exclude` è solo Q; `languages` e `genres` sono vuoti, quindi i pesi di lingua e genere valgono 1. Se `stats.json` ha `"eval_quantitative": false`, la pagina lo mostra sopra la tabella.
  - **Grafi:** `graphIndex` si costruisce da `eval.json.gz`, con gli embedding del file (D2) e, se mancano, quelli dello snapshot della demo; un secondo `graphIndex` da `eval-unpruned.json.gz` serve a Pixie senza taglio. Per ToG la pagina apre un proprio worker Relate su `opfs://books-eval` e vi importa `eval.json.gz` con lo stesso codice di D27 (senza indice vettoriale), se `CatalogVersion` non è già `<version>-eval`. La cache di D12 usa lo stesso nome di versione.
  - **Liste:** Pixie e baseline girano su tutte le liste di `test_lists.json`; ToG sulle prime min(50, n) in ordine di file (già mescolate dal seme). La tabella principale riporta i tre metodi sulle stesse liste di ToG; una seconda riga riporta Pixie e baseline su tutte.
  - **Intervallo di confidenza:** bootstrap percentile al 95% sulle liste, 2.000 ricampionamenti con mulberry32 e seme 42, gli stessi indici per tutti i metodi; si riporta come \[basso, alto\] accanto a ogni media.
  - **Baseline** (`web/src/eval/baseline.ts`): coseno con il centroide di Q su tutti i libri di `graphIndex`, toglie Q e applica il post-filtro completo, `mmr` compreso.
  - **Uscita:** il risultato si scarica come `eval-results.json` e la pagina mostra una tabella markdown da incollare nel README. Stima per ToG su 50 liste: circa 250 chiamate da 3.000–6.000 token, da confrontare con il prezzo del modello scelto in D14 prima di lanciarla. Le chiavi di `params` di ToG sono `N`, `D`, `M`, `temp_prune`, `temp_rank`, `k`, `tau`, `lambda`.
  Perché: Pixie e ToG girano nel worker e ToG ha bisogno di Relate WASM, che gira solo nel browser. Uno store separato lascia intatto `opfs://books` della demo e il lock per store permette di tenere aperte app e valutazione. Il bootstrap è il metodo più semplice che non assume una distribuzione per Recall@10 su poche liste.
  Alternativa scartata: uno script Node, che richiederebbe di far girare Relate WASM fuori dal browser; cancellare e reimportare il catalogo della demo per la valutazione, che toccherebbe i dati dell'utente.
  Difficile da cambiare: no

- **D20: Raccomandazioni senza affermazioni.**
  Se un libro di Pixie non ha affermazioni, il template scrive "Close to the books you chose, through X", con X il B più attraversato in `via`, e quel libro non va all'explainer LLM.
  Con tre o più seed che contribuiscono, il template scrive "Because you chose A, B and C". Se nessun seed raggiunge la quota τ, il template usa come contributore il seed con la quota più alta.
  Perché: il controllo delle citazioni fallirebbe sempre, e senza contributori il template non avrebbe soggetto.
  Alternativa scartata: togliere il libro dai risultati, che cambierebbe il post-filtro.
  Difficile da cambiare: no

- **D21: Enumerazione dei cammini limitata.**
  La BFS bidirezionale considera al massimo 200 nodi intermedi x per coppia seed–libro, scelti per U\_q più alto.
  Perché: due subject con centinaia di libri ciascuno renderebbero l'enumerazione lenta (stima).
  Alternativa scartata: nessun limite.
  Difficile da cambiare: no

- **D22: Visualizzazione.**
  - **Durante il run:** l'area del grafo mostra l'animazione di caricamento: il video dell'autore, servito con l'app (nessuna richiesta esterna), muto, in loop, senza controlli. Con `prefers-reduced-motion` si vede un fotogramma fermo. Con "entrambi" resta finché non finisce il run mostrato.
  - **Dopo il run:** l'animazione sparisce e il grafo mostra solo i cammini (`paths`) della raccomandazione selezionata: seed, B, eventuali libri intermedi e il libro consigliato. Alla fine del run è selezionata la prima raccomandazione. Nessun altro nodo: niente vicinato dei seed, libri visitati o rami potati.
  - **Layout:** a colonne, da sinistra a destra nell'ordine del cammino (seed, B, libro intermedio, B, consiglio), con posizioni calcolate e non da simulazione fisica; si tiene sigma.js (D36).
  - **Cosa si toglie:** la richiesta `neighborhood` e ForceAtlas2 nel worker, l'evento `visit` di Pixie e il suo replay. `frontier` e `prune` restano per il pannello dei passi di ToG (T38), non più sul grafo.
  - **Stile:** le regole restano in `web/src/lib/graph-style.ts` (D31).
  Perché: il vicinato con fino a 300 nodi e le liste come grossi cerchi era illeggibile (giudizio dell'autore, 3 dicembre); il cammino della singola raccomandazione è quello che la spiega.
  Alternativa scartata: vicinato dei seed con layout ForceAtlas2 e replay delle visite (la versione di T23 e T24); grafo a tre colonne con tutti i ponti delle 10 raccomandazioni.
  Difficile da cambiare: no

- **D23: Spiegazioni LLM a lotti, con id unici e controllati per libro.**
  - **Risposta:** è la forma a lotti dell'output per libro di Spiegazione (`text` e `cited` per ogni libro, più il suo `id`). Pixie usa la stessa forma del ranking finale di ToG: `{"rec": [{"id": "OL…W", "text": "…", "cited": ["r3c1"]}]}`. Un libro che manca dalla risposta prende il template.
  - **Id:** prima di una chiamata con più libri, `explainer` e ToG rinominano le affermazioni con il rango del libro (`r3c1`) e le riportano ai nomi locali dopo la risposta.
  - **Controllo:** un id citato vale solo se appartiene alle affermazioni di quel libro; altrimenti il libro prende il template.
  - **Frasi:** si separano con l'espressione `(?<=[.!?])\s+`, dopo aver tolto i richiami `[...]` dal confine; ogni frase deve citare almeno un id.
  Perché: con id locali (`c1`) le affermazioni di libri diversi collidono, e una frase potrebbe citare la prova di un altro libro e passare il controllo.
  Alternativa scartata: id globali anche nel `RunResult`, che cambierebbero il contratto del prototipo.
  Difficile da cambiare: no

- **D24: Reimport del catalogo con backup del sottografo utente.**
  1. Se manca `CatalogVersion` (import precedente interrotto) e `user-backup.json` esiste e si legge come JSON con `format` uguale a `sottobanco-export-v1`, lo tiene così com'è e non lo rigenera. Se `CatalogVersion` c'è, un backup rimasto è vecchio (interruzione tra il passo 5 e la sua cancellazione) e si rigenera. Negli altri casi lo scrive in OPFS nel formato `ExportV1` (D13), con le chiavi dei `Work` di `CANDIDATE` e `SEEDED_BY`: prima in `user-backup.tmp.json`, poi lo rinomina, così un backup scritto a metà non viene mai usato.
  2. Cancella prima `CatalogVersion`, poi tutti gli altri nodi con label del catalogo, a lotti. I nodi utente (`User`, `Session`, `Run`, `Rec`, `Step`) restano.
  3. Importa lo snapshot: quello in OPFS (`snapshot-<version>.json.gz`) se c'è, altrimenti lo scarica.
  4. Ricrea solo gli archi utente verso il catalogo, con `MERGE` (sugli estremi, più `path` e `order` per `EVIDENCE`): `CANDIDATE` e `SEEDED_BY` dal backup, `OF` da `Rec.work_key`, `EVIDENCE` da `Rec.paths`.
  5. Scrive `CatalogVersion` e cancella il backup.
  All'avvio, se manca `CatalogVersion`, il worker cancella i nodi del catalogo rimasti a metà e reimporta; se esiste il backup, ripete i passi 3–5. Lo stesso controllo all'avvio vale per il primo import (Fase 2), quando il backup non esiste.
  Perché: gli archi utente verso i `Work` non portano la chiave, e ogni statement fa commit da solo; un'interruzione a metà perderebbe la libreria, e `MERGE` evita archi doppi se si riparte dal passo 4.
  Alternativa scartata: aggiungere `work_key` a `CANDIDATE` e `SEEDED_BY`, che cambierebbe lo schema di Memoria delle sessioni.
  Difficile da cambiare: sì (persistenza e migrazione dei dati)

- **D25: Il modello di embedding si scarica da Hugging Face al primo uso.**
  `encoder.ts` usa la cache del browser di transformers.js. I file del runtime ONNX li copia `web/scripts/copy-ort.mjs` in `web/public/ort/` all'install, e `env.backends.onnx.wasm.wasmPaths` punta a `BASE_URL + "ort/"`; senza questa impostazione transformers.js li scaricherebbe da `cdn.jsdelivr.net`. Si copia solo la variante che transformers.js 4.3 usa nel browser, `ort-wasm-simd-threaded.asyncify` (`.mjs` e `.wasm`, 27 MB) (verificato in T21). Il download manda solo la richiesta del modello, senza la query, che si incorpora in locale. README e avviso in UI lo dicono.
  Perché: il modello quantizzato pesa circa 120 MB (stima, da controllare nello spike), più del limite per file di GitHub Pages e del repo.
  Alternativa scartata: ospitare il modello nel repo, che supera i limiti di dimensione; un plugin di Vite per copiare i file, che sarebbe una dipendenza in più.
  Difficile da cambiare: sì (servizio esterno)

- **D26: Contratto del run in `types.ts`.**
  Il tipo `Run` del prototipo resta il contratto, con l'alias `type RunResult = Run`. Si aggiungono:
  - `run.started_at`;
  - `Path.weight`;
  - `Recommendation.raw_score`.
  Cambiano tre tipi:
  - `Lang` diventa `string` (codici ISO 639-2);
  - `Book.year` diventa `number`;
  - `Book.authors` contiene nomi, non id (D34).
  `Explanation` resta com'è, con `source: "llm" | "template"` e `fallback?`; i ripieghi di D15 e D20 usano `source: "template"`. L'avviso "ToG found no books on this graph; showing Pixie instead." lo decide la UI quando un run di ToG ha `recommendations: []`: non serve un campo in più.
  Perché: il prototipo dice di aggiornare `types.ts` per primo quando il contratto cambia; così combacia con l'esempio di `RunResult`.
  Alternativa scartata: un campo `warning` nel run, che allargherebbe il contratto per un solo caso.
  Difficile da cambiare: sì (contratto tra pipeline e UI)

- **D27: Import dello snapshot e scoperta della versione.**
  - **Avvio:** il main thread legge `BASE_URL + "data/current.json"` e manda `import` al worker Relate se `CatalogVersion.version` manca o è diverso. Se `current.json` non si scarica (rete assente) e `CatalogVersion` esiste, l'app tiene la versione già caricata.
  - **Download:** il worker scarica `data/<version>/snapshot.json.gz`, lo salva in OPFS come `snapshot-<version>.json.gz`, lo decomprime e importa a lotti di 1.000 righe.
  - **Righe dei libri:** prima del `SET`, `emb` si decodifica dal base64 in una lista di interi. Poi `UNWIND $rows AS r CREATE (n:Work) SET n = r.props, n.embedding = vector(r.embedding, 384, INT8)` (D10: i vettori int8 vanno passati da `vector(...)`), e `UNWIND $rows AS r CREATE (n:Author) SET n = r` per `Author`, `Subject`, `List`.
  - **Archi:** per ogni tipo di relazione si usa la label di destinazione: `UNWIND $rows AS e MATCH (a:Work {key: e[0]}), (b:Author {key: e[1]}) CREATE (a)-[:WRITTEN_BY]->(b)`, e così `HAS_SUBJECT` verso `Subject` e `IN_LIST` verso `List`. Ogni lookup per chiave usa una label, anche negli `EVIDENCE` di `runWriter` e del reimport (label dal prefisso della chiave).
  - **Indici:** prima degli archi crea gli indici su `key`, poi quelli full-text e vettoriale (384 dimensioni, coseno). Sintassi fissata dallo spike (D10) in `relateSchema.ts`.
  - **Worker degli algoritmi:** dopo l'ultimo `importProgress` riceve `init`, legge `snapshot-<version>.json.gz` da OPFS e costruisce `graphIndex` (o lo carica dalla cache, D12); se il file manca, lo scarica da sé.
  - **Fine:** il worker Relate scrive `CatalogVersion` per ultimo (D24).
  Perché: il worker scarica da sé e non passa 40 MB via `postMessage`; i lotti tengono ogni statement piccolo.
  Alternativa scartata: un formato di import nativo di Relate, che legherebbe lo snapshot a un formato non documentato per WASM.
  Difficile da cambiare: no

- **D28: Dettagli di Pixie.**
  - Il generatore è mulberry32 con seme `rng_seed`.
  - Il logaritmo di s\_q è naturale.
  - `trace.steps_per_seed` registra i passi fatti da ogni seed (al più N\_q, meno con l'early stopping).
  - La lunghezza L della walk segue una geometrica su {1, 2, …} con P(L = l) = α(1 − α)^(l−1), quindi media 1/α = 2 passi doppi con α = 0,5.
  - Gli archi di ogni B in `graphIndex` sono ordinati per chiave prima del raggruppamento per peso, così l'ordine è stabile.
  - In `mmr`, con l'insieme scelto vuoto, il termine di somiglianza vale 0.
  Perché: rende ripetibile il test di determinismo e chiude le scelte che la sezione Pixie lascia aperte.
  Alternativa scartata: `Math.random`, che non accetta un seme.
  Difficile da cambiare: no

- **D29: Storage persistente.**
  Al primo avvio l'app chiama `navigator.storage.persist()`; Impostazioni mostra se Chrome l'ha concesso.
  Perché: senza, Chrome può cancellare OPFS quando il disco è pieno, e con OPFS anche storico e libreria.
  Alternativa scartata: nessuna richiesta, che lascia la persistenza al caso.
  Difficile da cambiare: no

- **D30: Il prototipo senza dati finti.**
  - **Chi importa i dati finti oggi:** `data/mock.ts`, `session-a.ts` e `history.ts` sono importati da `app/state.ts`, `lib/cover.ts`, `lib/explain.ts`, `lib/graph-svg.ts`, `gallery.ts` e dalle schermate `run`, `compare`, `counter`, `library`, `onboarding`, `history` e `profile`. `screens/states.ts` non importa dati.
  - **Quando si spostano:** restano in `web/src/data/` finché l'ultimo di questi file non passa ai dati reali. `state.ts`, `cover.ts`, `explain.ts`, `counter`, `onboarding`, `library` e `run` passano in Fase 2; `compare`, `history` e `profile` in Fase 4. A fine Fase 4 i tre file vanno in `web/src/gallery/` e li importa solo `gallery.ts`; `graph-svg.ts` si cancella quando `run` e `compare` usano `graph-sigma.ts`. Ogni fase esce con `npm run build` verde (D37).
  - **Libri ed etichette:** il modello dei libri nel main thread è in D34.
  - **`explain.ts`:** `claimPathHTML(claim: Claim, path: Path)` scrive `path.nodes` in ordine: i `Work` con `bookView(key).title`, i B con `bridgeLabel(key)`, e tra due nodi la parola di `EDGE_WORDS` per il tipo del B (dal prefisso della chiave), la prima verso il B e la seconda dal B. `claimHTML(claim: Claim, path: Path, hidden: boolean)` la usa. `run.ts` trova il cammino con `rec.paths.find((p) => p.id === claim.path)`. `EDGE_WORDS` va in `web/src/core/edgeWords.ts`, un modulo senza import: `pathText.ts` lo usa nel worker senza tirarsi dietro `labels.ts`. I fixture della galleria si convertono a `Claim` e `Path`.
  - **`cover.ts`:** riceve un `BookView` (D34) e prende l'autore da `book.authors[0]`, che è un nome.
  - **Testi del catalogo:** tutte le occorrenze trovate da `grep -rn "ol-2025-2026-v1\|41,206\|38 MB\|68,930\|312,447\|last two years" web/src web/index.html` fuori da `gallery.ts`, `gallery.html` e `states.ts` diventano valori reali: versione da `CatalogVersion`, numeri da `current.json` (D27). "Last two years" diventa "recent years", e il testo di presentazione di `welcome.ts` diventa il pitch di Idea e confini.
  - **Impostazioni, catalogo:** "Check for updates" rilegge `current.json`; se la versione è diversa, il pulsante diventa "Update to <versione>" e lancia il flusso di D27 e D24.
  - **Lingue:** `data/genres.ts` esporta `LANGS = [{code: "eng", name: "English"}, {code: "ita", name: "Italian"}, {code: "fre", name: "French"}, {code: "ger", name: "German"}, {code: "spa", name: "Spanish"}]` e `langLabel(code)`, che restituisce la sigla delle 5 lingue o il codice in maiuscolo. `state.languages` contiene codici; i chip di `onboarding.ts` e `profile.ts` si generano da `LANGS`; `run.ts` usa `langLabel` al posto di `LANG_LABEL[l]`.
  - **Modalità:** `state.counter.mode` passa da `"mood" | "mine"` a `"taste" | "seeds"`, gli stessi valori di `SessionInput.mode`.
  - **Impostazioni:** \|Q\| resta modificabile da 3 a 10, come nel prototipo.
  Perché: dodici file importano oggi i dati finti; spostarli prima che l'ultimo passi ai dati reali romperebbe `tsc --noEmit` per due fasi.
  Alternativa scartata: cancellare galleria e `#/states`, che servono a controllare il design system; sostituire i dati finti con stub vuoti, che nasconderebbero le schermate non ancora collegate.
  Difficile da cambiare: no

- **D31: Stile del grafo in sigma.js.**
  `graph-sigma.ts` scrive `nodeReducer` ed `edgeReducer` chiamando `nodeLook()` ed `edgeLook()` di `graph-style.ts`. Lo stato di ogni nodo (`NodeState`) viene dagli eventi `viz` e dalla raccomandazione selezionata. Forme: anello con `@sigma/node-border`; il quadrato e il cerchio tratteggiato del prototipo diventano cerchi con bordo spesso e riempimento trasparente (`node-border`), senza tratteggio e senza programmi WebGL nuovi. Gli archi tratteggiati di `edgeLook()` (`dashed`, `compareDash`) diventano archi più sottili e chiari, con lo stesso colore.
  Perché: riusa le regole del prototipo senza scrivere programmi WebGL.
  Alternativa scartata: programmi su misura per quadrato, tratteggio e archi tratteggiati, che costano giorni.
  Difficile da cambiare: no

- **D32: Storage dietro un'interfaccia.**
  `graphIndex` scrive e legge la cache attraverso `{read(name), write(name, bytes)}`: OPFS nel browser, `memStorage.ts` nei test.
  Perché: OPFS non esiste in Node, dove girano i test vitest.
  Alternativa scartata: provare la cache solo a mano nel browser.
  Difficile da cambiare: no

- **D33: Contenuto dei fixture.**
  - **`fixtureGraph.ts`:** 12 libri, 4 autori, 6 subject, 2 liste.
    - Lingue: 8 libri in `eng`, 3 in `ita`, 1 senza lingua.
    - Due libri hanno embedding identici.
    - Un seed e un libro condividono un autore, un subject, una lista, e c'è un cammino indiretto di 4 archi.
    - Un libro non ha cammini verso i seed entro 4 archi.
    - `bigFixture(n)` genera due subject con n libri ciascuno, per il limite di D21.
  - **`fakeLlm.ts`:** sceglie la risposta registrata in `web/src/test/llm/` dal tipo di chiamata. Ogni caso di test può sostituirla, o imporre un errore (rete, 429, 503, timeout).
  - **`fakeRelate.ts`:** risponde alla ricerca dei ponti e dei libri sul grafo fixture, e registra statement e parametri delle scritture.
  - **Fixture di pytest:** i file versionati `build/tests/fixtures/*.txt.gz` (uno per dump) coprono il percorso intero della build; i casi puntuali della tabella Test stanno in dump generati nel test da `build/tests/conftest.py` (gzip con mtime 0, deterministici), così ogni caso ha il suo dump minimo (deciso in T3). Casi: date in più formati, edition del 2019 e del 2025, work con edition del 2025 e `first_publish_date` 1998, lista con seed edition e subject, righe malformate, una lista con 7 libri nella finestra e una con 6, 10 Subject e List con almeno 2 libri e topic scelti a mano per il caso del pruning. Il test della finestra non usa i dump: passa conteggi finti a `window.py` (D39).
  Perché: la tabella Test dipende da queste proprietà, quindi vanno fissate prima di scrivere i test.
  Alternativa scartata: fixture generati a caso, che renderebbero i test instabili.
  Difficile da cambiare: no

- **D34: Libri nel main thread.**
  - **Tipo:** `BookView = {id, title, authors: string[], year, genre, languages, blurb}`, con `authors` sempre nomi (come `Work.authors` e `RunResult.book.authors`) e `year` uguale a `first_year`. In `types.ts`, `Book.authors` diventa una lista di nomi e `Book.year` un `number` (D26).
  - **`labels.ts`:** `getBooks(keys): Promise<BookView[]>` legge dalla cache e chiede le chiavi mancanti con una sola query al worker Relate: `UNWIND $keys AS k MATCH (w:Work {key: k}) RETURN w.key, w.title, w.authors, w.first_year, w.genre, w.languages, w.blurb`. `bookView(key)` è sincrono e legge solo la cache. `bridgeLabel(key)` legge una seconda cache, riempita da `RunResult.via`, dalle risposte di `neighborhood` e, per le chiavi mancanti, da una query per label (`UNWIND $keys AS k MATCH (n:Author {key: k}) RETURN n.key, n.label`, e così per `Subject` e `List`).
  - **Schermate:** prima di ogni `render()` la schermata chiama `await getBooks(...)` sulle chiavi che mostrerà (libreria, seed, raccomandazioni, cammini); `render()` resta sincrono e usa `bookView`. Una chiave che manca anche dopo la query si mostra con la chiave stessa.
  - **Ricerca dell'onboarding:** input → attesa di 200 ms senza battute → `searchText` → `getBooks` → `render()`.
  Perché: le schermate del prototipo leggono i libri in modo sincrono (`bookById`); una cache riempita prima del render cambia poco codice e tiene una query per schermata.
  Alternativa scartata: un messaggio al worker degli algoritmi per leggere `graphIndex`, che non contiene `blurb`.
  Difficile da cambiare: no

- **D35: Provider e consenso.**
  - **`privacyState()`:** `openrouter` → `remote`; `openai-compatible` → `remote`, salvo `baseUrl` con host `localhost`, `127.0.0.1` o `[::1]`, che dà `local-llm`; `ollama` → `local-llm`; `none` → `device`.
  - **Consenso:** il dialog di `counter.ts` si apre prima di ogni run che farà chiamate LLM (ToG, o Pixie con explainer LLM, cioè con un provider diverso da `none`) se `privacyState()` è `remote` e `sottobanco.consent` manca o ha un `provider` diverso da quello attuale. "Use Pixie only" lancia Pixie con il template, senza chiamate.
  - **Nomi:** in `shell.ts` `openai-compatible` si chiama "Custom endpoint". In `settings.ts` `PROVIDERS` ha una quarta riga per `openai-compatible` (campi URL, modello e chiave); la griglia usa `sb-choice--4`, una nuova regola in `app.css` accanto a `sb-choice--3`, con lo stesso ripiego a una colonna su schermo stretto.
  Perché: nel prototipo il dialog si apre solo per ToG con OpenRouter, mentre il documento manda dati anche con l'explainer di Pixie e con un endpoint compatibile remoto.
  Alternativa scartata: un consenso per ogni chiamata, troppo invadente nella demo.
  Difficile da cambiare: sì (dati personali)

- **D36: Interfaccia di `graph-sigma.ts`.**
  - **Funzione:** `mountGraph(el: HTMLElement, opts: {mode: "run" | "compare"}) → {update(state: GraphState), destroy()}`. `GraphState` contiene nodi (`key`, tipo, posizione, `NodeState`), archi e, in modalità `compare`, l'algoritmo di ogni nodo e arco (`pixie`, `tog` o `both`).
  - **Ciclo di vita:** il grafo graphology resta nella chiusura della schermata. Dopo ogni `render()`, che riscrive il markup, la schermata chiama `destroy()` sul vecchio montaggio, poi `mountGraph` sul nuovo `.sb-graph__canvas` e `update` con lo stato corrente; il layout non si ricalcola.
  - **Zoom:** i tre pulsanti di `.sb-graph__zoom` chiamano `camera.animatedZoom()`, `camera.animatedUnzoom()` e `camera.animatedReset()`.
  - **Confronto:** `compare.ts` passa solo i cammini del libro selezionato, quelli del run di Pixie e quelli del run di ToG, con il layout a colonne di D22; gli archi di ToG usano `compareDash` di `edgeLook()`, reso come in D31 (decisione del 3 dicembre, Q4).
  Perché: le schermate del prototipo riscrivono tutto il markup a ogni interazione; montare di nuovo sigma sullo stesso grafo è il cambiamento più piccolo.
  Alternativa scartata: riscrivere `run.ts` e `compare.ts` per aggiornare il DOM a pezzi.
  Difficile da cambiare: no

- **D37: TypeScript dei worker e controlli di build.**
  `web/tsconfig.json` resta per il main thread, con `exclude: ["src/workers"]`. `web/tsconfig.worker.json` estende le stesse opzioni con `lib: ["ES2022", "WebWorker"]` e `include: ["src/workers"]`; `tsc` controlla anche i moduli importati dai worker (`core/` e `algo/` senza DOM). Script: `typecheck` = `tsc --noEmit -p tsconfig.json && tsc --noEmit -p tsconfig.worker.json`; `build` = `npm run typecheck && vite build`. Un modulo usato dai worker non può importare da `app/`, `screens/`, `lib/` né `labels.ts`, `relateClient.ts`, `userStore.ts`.
  Perché: le librerie DOM e WebWorker nello stesso programma danno dichiarazioni globali in conflitto.
  Alternativa scartata: `/// <reference lib="webworker" />` nei file dei worker, che mescola le due librerie nello stesso programma.
  Difficile da cambiare: no

- **D38: Orchestrazione di un run.**
  - **`pipeline.ts` (worker degli algoritmi):** `runPipeline(input, algo, params, runId, ctx) → RunResult`. Chiama `pixie.run` o `tog.run`, applica la soglia n\_v di Pixie, il post-filtro, `evidence` (Pixie), l'explainer a template e assembla il `RunResult`. Il worker risponde al messaggio `run` di D11 e, se il messaggio porta `llm`, passa il risultato a `explainWithLlm` (`explainer.ts`) prima di restituirlo, perché la chiamata LLM è asincrona e `runPipeline` no.
  - **`runController.ts` (main thread):** `startSession(input) → sessionId` scrive `Session` e `SEEDED_BY` (D13); `runAlgo(sessionId, algo)` calcola `Run.id` (D13), manda `run`, inoltra gli eventi `viz` al grafo di D36, tiene in memoria quelli di Pixie per il replay (D22) e passa il `RunResult` a `runWriter`. Gestisce il ripiego di D15: ToG con `recommendations: []` e nessun run di Pixie nella sessione → `runAlgo(sessionId, "pixie")`.
  - **Scelta "entrambi":** prima Pixie, poi ToG, nella stessa `Session`.
  Perché: il piano assegnava al "main thread" id, scrittura e ripiego senza un file che li contenesse.
  Alternativa scartata: orchestrazione nel worker degli algoritmi, che non può scrivere in Relate (Architettura).
  Difficile da cambiare: no

- **D39: Build per finestre e test della build.**
  - **Calcolo una volta sola:** embedding, normalizzazione e fusione dei subject, generi e LDA si calcolano sulla finestra candidata.
  - **Quando la finestra scende di un anno:** si filtrano i work per `first_year`, si ricostruiscono gli archi verso i B, si riscelgono le liste di test con seme 42 sul nuovo perimetro, si ricalcolano i vettori di topic dei B come medie dei loro libri, poi pruning delle tre varianti, gradi ed export.
  - **Poche liste:** sotto 60 liste idonee la build scrive comunque `test_lists.json` con tutte le idonee e i file di valutazione, e mette `"eval_quantitative": false` in `stats.json`.
  - **`window.py`:** riceve due funzioni, `count(first_year)` (nodi dopo il perimetro) e `pruned_count(first_year)` (nodi dopo il pruning), così il test usa conteggi finti.
  - **`derive.py`:** riceve l'encoder come funzione `encode(texts, prefix) -> ndarray` e i parametri di `CountVectorizer`. I test usano un encoder finto (vettori da hash del testo, più vettori fissi che mandano "science fiction" e "space opera" a `scifi`) e `min_df=1, max_df=1.0`. Un test con il modello vero è marcato `@pytest.mark.slow` e non gira di default.
  Perché: rifare embedding e LDA a ogni anno costerebbe ore; i test non devono scaricare modelli né dipendere dalla quantità di testo.
  Alternativa scartata: fixture abbastanza grandi per LDA e il modello vero nei test, lenti e dipendenti dalla rete.
  Difficile da cambiare: no

- **D40: Libri suggeriti all'onboarding.**
  Nel primo passo dell'onboarding, sotto il campo di ricerca, l'app mostra i 10 libri del catalogo con grado più alto (archi verso autori, subject e liste nello snapshot dopo il pruning), dal più collegato. Si calcolano da `graphIndex` o con una query sullo store, senza rete. Un clic aggiunge il libro a quelli scelti, come un risultato di ricerca; un libro già scelto non compare più tra i suggerimenti. Quando la ricerca ha testo, i risultati compaiono come prima e i suggerimenti restano sotto.
  Perché: il catalogo copre solo il 2022–2026 e chi non conosce quei titoli fatica a trovarne tre a memoria; i libri più collegati danno anche a Pixie e ToG più cammini, e un giudice arriva al primo run in pochi clic (decisione dell'autore, 3 dicembre).
  Alternativa scartata: libri scelti a mano e fissati nel codice, che vanno rifatti a ogni nuova versione del catalogo.
  Difficile da cambiare: no

- **D41: Importare un export.**
  Dal Profilo, con "Import my data" accanto a "Export my data", l'utente carica un file `sottobanco-export-v1` (lo stesso formato di "Export my data", D13). Sessioni, run, raccomandazioni, prove (`EVIDENCE`), passi di ToG e giudizi si aggiungono al sottografo utente con `MERGE` sugli id, così un file importato due volte non crea doppioni. I libri della libreria del file si aggiungono a quelli presenti; le preferenze del file (lingue, modalità, generi) si ignorano e restano quelle dell'utente. Gli archi verso `Work` e nodi B si ricreano per chiave dove i nodi esistono, come nel reimport (D24); se il file viene da un'altra versione del catalogo, l'app dice quanti libri non ha trovato. Un file non valido non cambia lo store. "Forget everything" cancella anche i dati importati.
  Perché: rende utili le sessioni registrate (D42) e permette di spostare i propri dati su un altro dispositivo, come promette "Export it to keep a copy or move it" (decisione dell'autore, 4 dicembre).
  Alternativa scartata: sostituire tutto il sottografo utente con il file, che cancellerebbe le sessioni dell'utente.
  Difficile da cambiare: sì (scrive nel sottografo utente)

- **D42: Sessioni demo con un clic.**
  L'app serve una copia di `demo/demo-session.json` sotto `web/public/data/`. Lo storico vuoto mostra "Load demo sessions" accanto a "Go to the counter", e il Profilo ha lo stesso pulsante; il caricamento usa l'import di D41, senza richieste a servizi esterni. Le sessioni demo si mescolano a quelle dell'utente, senza contrassegno.
  Perché: un giudice senza chiave LLM vede i run di ToG, i loro passi e il confronto con Pixie (decisione dell'autore, 4 dicembre).
  Alternativa scartata: un proxy con tetto di spesa per far girare ToG senza chiave (vedi Considerati e scartati).
  Difficile da cambiare: no

- **D43: Riaprire un run salvato.**
  La pagina di un run si apre anche dopo un ricaricamento e per i run importati: raccomandazioni, spiegazioni, affermazioni e cammini si leggono dai nodi `Rec` (`paths`, `claims`), i passi di ToG dai nodi `Step` (`cypher`, `chosen`, `pruned`). Un libro uscito dal catalogo si mostra col titolo salvato e il grafo disegna solo i nodi che esistono ancora. Il riquadro della memoria di ToG non compare per i run riaperti, perché la memoria non è salvata nel run.
  Perché: lo storico promette di rivedere grafo e taccuino; senza questa lettura le sessioni demo non mostrano i passi di ToG (decisione dell'autore, 4 dicembre).
  Difficile da cambiare: no

- **D44: Esplorare il grafo con Cypher.**
  Una schermata "Explore the graph", nel menu, esegue query Cypher sullo store del browser attraverso il worker di Relate e mostra il risultato in tabella, al massimo 200 righe. Sono di sola lettura: l'app rifiuta, senza eseguirla, una query con `CREATE`, `MERGE`, `SET`, `DELETE`, `REMOVE`, `DROP` o la creazione di un indice. Le query di esempio sono quelle del README ("Exploring the demo store").
  Perché: il criterio "Relate and connected context" chiede che i giudici esplorino il grafo; lo store in OPFS non si apre da fuori e il `.rl` va scompattato (decisione dell'autore, 4 dicembre).
  Alternativa scartata: scrittura libera, che potrebbe rompere catalogo, indici e sottografo utente.
  Difficile da cambiare: no

- **D45: Catalogo da sfogliare all'onboarding, con filtri per lingua e genere.**
  Estende D40. Nel primo passo dell'onboarding, al posto dei 10 libri suggeriti, l'utente sfoglia il catalogo dal libro più collegato, a pagine, con "Show more". Sopra la lista ci sono filtri per lingua (le 5 di `LANGS`) e per genere (`GENRES`): un libro passa se è disponibile in almeno una delle lingue scelte e se è di uno dei generi scelti. Una riga dice quanti libri passano i filtri e ogni riga mostra la sigla della lingua. La ricerca per titolo o autore resta e rispetta i filtri; se con i filtri non trova nulla ma senza sì, offre "Search all languages and genres". Lingue e generi attivi nei filtri precompilano i passi 2 e 3, se l'utente non li ha ancora scelti; i passi restano, perché il passo 2 ha anche la modalità "Prefer these" / "Only these". Tutto funziona senza rete, come D40.
  Perché: il catalogo copre solo il 2022–2026 e mescola lingue, così i suggerimenti mostrano libri in tedesco e in inglese insieme; sfogliando con i filtri l'utente vede cosa c'è e sceglie i libri nella sua lingua (decisione dell'autore, 4 dicembre; Q9–Q11 del file dei ticket).
  Alternativa scartata: togliere i passi 2 e 3 e usare solo i filtri, che perderebbe la scelta tra "Prefer these" e "Only these"; ricerca che ignora i filtri, che mescolerebbe di nuovo le lingue.
  Difficile da cambiare: no

- **D46: Barra di download del modello alla prima ricerca per gusto.**
  La prima ricerca per gusto scarica il modello che trasforma la frase in un vettore (`Xenova/multilingual-e5-small`, circa 135 MB tra modello e tokenizer) da Hugging Face; il browser lo tiene in cache e le ricerche seguenti partono subito. Mentre "Find starting books" lavora, sotto il campo compare una barra nello stile di quelle del download del catalogo (`sb-phase`), con percentuale e MB scaricati e una riga che dice che succede una volta sola. L'avanzamento arriva dal worker degli algoritmi (evento `encoderProgress`, dal `progress_total` di transformers.js); la barra sparisce a download finito.
  Perché: al primo uso la ricerca sembrava bloccata per molti secondi senza dire perché (decisione dell'autore, 4 dicembre).
  Alternativa scartata: servire il modello dall'app o renderla offline con un service worker, più lavoro per un problema che si presenta una volta sola.
  Difficile da cambiare: no
