# Relate Hackathon — Book recommender su grafo: documento di progetto

Nov 26, 2026 · aggiornato il 27 novembre · @Carlo Bianchi

## Idea e confini

### Problema e obiettivi

Un recommender di libri usciti negli ultimi anni (da 2 a 5, secondo la mole dei dati: vedi Perimetro) che gira interamente nel browser: grafo e profilo restano sul dispositivo. Pitch, in inglese come tutto il prodotto: *"Recent books picked for you. Pixie runs entirely on your device; ToG and LLM explanations are optional and send data only to the service you choose."*

L'utente parte in uno di due modi: racconta cosa ha voglia di leggere, come a un libraio, oppure indica libri che gli sono già piaciuti. Da qui nasce l'insieme Q dei seed; poi lancia Pixie, ToG o entrambi e riceve raccomandazioni spiegate. Mentre l'algoritmo lavora, la UI mostra sul grafo gli archi percorsi, i nodi visitati e i rami potati.

Il progetto confronta due famiglie sullo stesso grafo e sugli stessi seed: Pixie, una random walk che funziona senza LLM, e un agente in stile Think-on-Graph che ragiona con query Cypher. Le sessioni restano in Relate come grafo, così i due approcci si confrontano nel tempo.

**Questo documento è la fonte di verità del progetto.** Sostituisce il piano dell'hackathon, la specifica del grafo, la specifica di Pixie e quella dell'agente ToG. Dove dicevano cose diverse vale questo; le contraddizioni risolte stanno in Decisioni fissate.

### Vincoli

- **Scadenza:** 11 dicembre 2026, 18:00 PST (03:00 del 12 dicembre in Italia). Circa 15 giorni di lavoro.
- **Un solo utente:** il grafo contiene solo libri e i nodi che li raggruppano. Niente collaborative filtering, niente modelli allenati sulle interazioni.
- **Relate nel browser:** Relate è un database a grafo interrogato in Cypher. La sua build WASM non apre file `.rl` e non legge Parquet. Lo store vive in OPFS, aperto da un solo worker dedicato, e si carica da uno snapshot JSON. Supporta ricerca vettoriale e full-text.
- **Browser:** Relate WASM è testato solo su Chrome; lo si dichiara nel README e nel video.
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

I quattro documenti di partenza si contraddicevano in tredici punti, e tre decisioni sono arrivate dopo: le ultime due righe (26 novembre) e la finestra variabile nella riga Perimetro (27 novembre). Questa tabella dice come sono stati chiusi tutti; il resto del documento li dà per acquisiti.

| Tema | Prima | Decisione |
| --- | --- | --- |
| LLM sopra Pixie | Pixie: solo WebLLM locale. Piano: tutto via OpenRouter | Un solo client OpenAI-compatibile per tutte le funzioni LLM: OpenRouter nella demo, endpoint configurabile verso WebLLM o Ollama. Su Pixie la spiegazione di default è il template; l'LLM si usa solo con la chiave e con un avviso in UI, perché i titoli dei seed escono dal dispositivo |
| Perimetro | Grafo: tutti i work 2025–2026. Piano: filtro di qualità e fino a 5 anni | Entrano i work con descrizione e almeno 3 subject usciti in una finestra variabile, da 2 a 5 anni (2025–2026 al minimo, 2022–2026 al massimo): la più larga che tiene il grafo potato sotto il limite di dimensione (Parametri). Decisione dell'autore del 27 novembre, che cambia i documenti di partenza. Il nome di versione segue la finestra |
| Lingua dello schema | Specifiche in italiano (Libro, SCRITTO\_DA), piano in inglese (Work) | Tutto in inglese: label, relazioni, proprietà, codice. I giudici ispezionano lo store e leggono il README in inglese. Anche la UI, i template e i prompt sono in inglese (vedi Vincoli) |
| Output degli algoritmi | Pixie: cammini e affermazioni con id. ToG: spiegazione libera | Un solo contratto di output (`RunResult`) per entrambi, con cammini, affermazioni, controllo delle citazioni e template di ripiego |
| Grafo letto da Pixie | Pixie: CSR di tutto il grafo. Piano: vicinato dei seed letto da Relate | CSR (lista di adiacenza compressa) di tutto il grafo potato, costruita una volta per versione e salvata in OPFS. Con qualche decina di migliaia di nodi dovrebbe pesare pochi MB (si misura dopo la build), e la walk con restart esce dal vicinato. Ripiego, se il grafo risulta grande: vicinato a 2 meta-hop dai seed |
| Spiegazione di Pixie | Piano: "i percorsi più visitati" | Cammini minimi seed–libro pesati dall'uso della walk, come nella specifica di Pixie |
| Passo di ToG | Piano: l'LLM sceglie relazioni ed entità, profondità 2–3 | Ponti (tipo di relazione + nodo B), D = 2 meta-hop (un meta-hop è il passo Work → nodo B → Work), N = 3, come nella specifica di ToG di partenza; il paper usa Dmax = 3 |
| "Non mi piace" | Solo ToG lo metteva in `visti` (ora `seen`) | Un insieme di esclusioni comune: entrambi gli algoritmi lo tolgono dai risultati |
| Lingue e generi | Pixie: preferenze dell'utente. ToG: intento ricavato dai seed | Un profilo comune con lingue, generi e modalità lingua. ToG li mette nell'intento; il filtro *hard* sulla lingua vale per entrambi nel post-filtro comune |
| Luoghi ed epoche | Piano: nel grafo. Grafo: solo subject | Nella v1 solo il campo `subjects`. Luoghi ed epoche entrano come Subject con `kind` solo se lo spike mostra subject scarsi |
| Grado e etichetta dei B | ToG: `grado` solo su Autore e Subject, nome o etichetta | Ogni nodo B ha `label` e `degree`, calcolati nella build dopo il pruning |
| Valutazione | Pixie: metà lista come Q. Piano: leave-one-out | Un protocollo comune su liste tenute fuori dal grafo, Recall@10 per Pixie, ToG e una baseline senza grafo |
| Similarità tra grafi | Grafo: "se resta nel piano". Piano: scartata | Fuori dal progetto, anche dalla build offline (niente grafi per libro né kernel di Weisfeiler-Lehman). Resta nel README come lavoro futuro |
| Ricerca dei seed | Grafo: full-text sul titolo. Discussione del 26 nov: anche semantica | Due modalità di ingresso, a scelta dell'utente: per gusto (testo libero e ricerca semantica) e dai miei libri (Q indicato dall'utente). Cambiano solo seed e intento; gli algoritmi restano uguali |
| Embedding e LDA | Proposta: sostituire LDA con gli embedding anche nel pruning | LDA resta nel pruning, per tenere Pixie il più vicino possibile al paper. Gli embedding delle descrizioni servono a ricerca per gusto, pre-filtro di ToG, diversità dei risultati, baseline di valutazione e build |

## Architettura

Il lavoro pesante si fa una volta offline in Python; nel browser girano due worker e la UI, e solo le chiamate LLM escono dal dispositivo.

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

Nella demo l'endpoint è OpenRouter, e la UI lo dice prima della prima chiamata. Con un endpoint che gira sul dispositivo (WebLLM, o Ollama in locale) la tabella si svuota: è la sezione "Privacy e modalità locale" del README.

## Il grafo

Un solo grafo bipartito tra libri e gruppi di libri, costruito offline dai dump di Open Library e potato come nel paper di Pixie, alimenta entrambi gli algoritmi. Lo snapshot distribuito al browser non contiene dati utente; il file `.rl` del repo aggiunge solo le sessioni demo registrate (vedi Memoria delle sessioni).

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

1. **Anno.** Un work entra se la sua edition più vecchia cade nella finestra (sotto). Le date sono testo libero: un parser estrae l'anno e scarta quelle illeggibili. Dove stanno date e lingue (edition o work) si verifica nello spike.
2. **Qualità.** Il work deve avere una descrizione e almeno 3 subject.
3. **Gruppi.** Autori, subject e liste entrano solo se toccano almeno un work del perimetro. Gli archi verso libri più vecchi si perdono, quindi una lista con un solo libro nella finestra sparisce.
4. **Liste di test.** Le liste scelte per la valutazione restano fuori dal grafo (vedi Valutazione).

**Finestra variabile.** La finestra va da 2 a 5 anni, contando all'indietro dal 2026 (2025–2026, 2024–2026, 2023–2026, 2022–2026). Si sceglie la più larga per cui il grafo potato resta sotto il limite di dimensione dei Parametri; più dati danno più cammini, il limite tiene leggeri la CSR e il primo avvio. Se già la finestra di 2 anni supera il limite, si aggiunge il filtro sul reading log. Obiettivo: qualche decina di migliaia di nodi.

### Schema

Quattro tipi di nodo e tre relazioni, tutte da un `Work` verso un nodo che lo raggruppa. Autore, Subject e Lista si chiamano insieme **B**. ToG legge direzione e nome delle relazioni; Pixie le tratta come non orientate.

| Nodo | `key` | Proprietà |
| --- | --- | --- |
| `Work` | Chiave work OL, es. `OL123W` | `title`, `first_year`, `languages`, `genre`, `blurb`, `topic`, `authors` (nomi, per la UI), embedding (int8) |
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

- **Lingue.** L'insieme delle lingue di tutte le edition del work. Un work senza edition con lingua ha `languages = []` e conta come "lingua sconosciuta".
- **Genere.** Uno per libro, da una lista corta e fissa, ricavato dai subject con una mappatura costruita anche con gli embedding delle etichette. Non è un nodo. Senza corrispondenze vale `other`.
- **Topic.** LDA (Latent Dirichlet Allocation) a 50 topic su descrizione e subject. Il vettore di un B è la media dei vettori dei suoi libri. Serve solo al pruning, come nel paper di Pixie.
- **Embedding.** Un modello di sentence embedding piccolo e multilingue incorpora titolo e descrizione di ogni work; lo stesso modello gira nel browser per le query. Vettori normalizzati, quantizzati a int8 e codificati in base64 nello snapshot. Servono alla ricerca per gusto, al pre-filtro di ToG, alla diversità dei risultati, alla baseline di valutazione e, nella build, a normalizzare i subject e a mapparli sui generi.
- **Grado.** `degree` di ogni B e `max_work_degree` (la C di Pixie) si calcolano dopo il pruning.

### Pruning

Due tagli dal paper di Pixie, poi una pulizia. Nel paper potare migliora la qualità, non solo la velocità: sul grafo di Pinterest l'F1 sale del 58% con δ = 0,91. Sul nostro grafo l'effetto va misurato.

1. **Hub B per entropia.** Si calcola l'entropia del vettore di topic di ogni B e si rimuove il 10% con entropia più alta, con i suoi archi. Dovrebbero cadere soprattutto subject generici ("Fiction", "Accessible book") e liste molto miste.
2. **Archi per similarità.** Gli archi `WRITTEN_BY` restano tutti: l'autore è il segnale più forte e il grafo del paper non aveva autori. Tra gli altri archi di ogni libro p, E(p), si tengono i ⌈|E(p)|^δ⌉ verso i B con coseno(θ(p), θ(b)) più alto, con δ = 0,91. Top-k, non soglia, come nel paper.
3. **Pulizia.** Via i nodi rimasti senza archi e i B con un solo libro.

```latex
H(b) = -\sum_{k} \theta_k(b) \log \theta_k(b)
```

Il grafo potato è l'unico distribuito e l'unico che vedono Pixie e ToG.

### Build e consegna

1. **Build offline (Python):** dump → perimetro → attributi derivati ed embedding → pruning → gradi → export.
2. **Export:** uno snapshot JSON per il browser e un file `.rl` per il repo, con le sessioni demo registrate. Ogni build ha un nome di versione, per esempio `ol-2023-2026-v1`, che compare nell'output di ogni run.
3. **Primo avvio:** il browser scarica lo snapshot, lo importa in `opfs://books` dentro il worker Relate e crea l'indice full-text su titolo e autori e l'indice vettoriale sugli embedding. Da quel momento Pixie, la ricerca e la spiegazione a template funzionano offline; le funzioni LLM richiedono l'endpoint configurato.
4. **Nuova versione:** non c'è aggiornamento in place. Una nuova versione cancella tutto il catalogo e lo reimporta; il sottografo utente resta e i suoi archi verso il catalogo si ricreano per chiave (vedi Memoria delle sessioni). `CatalogVersion` si scrive per ultimo: se all'avvio manca, l'import non è finito e riparte.

La ricerca per titolo e autore usa l'indice full-text, quella per gusto l'indice vettoriale con l'encoder nel browser (vedi Fondamenta comuni). Gli embedding int8 aggiungono circa mezzo KB per libro allo snapshot: la dimensione reale si misura dopo la build.

## Fondamenta comuni a Pixie e ToG

Pixie e ToG cambiano soprattutto nel modo in cui trovano i candidati; le poche altre differenze (ordine dei risultati, uso di `mmr`, chiamata che scrive la spiegazione) sono indicate nelle sezioni sotto. Ingresso, esclusioni, post-filtro, prove, spiegazione, contratto di output, memoria e visualizzazione sono un solo codice: le differenze tra le due liste dipendono solo dall'algoritmo.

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
| `vizEvents` | Eventi per sigma.js | Visite campionate | Frontiera e potature |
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
- `exclude`: Q più i libri con "non mi piace". ToG lo usa come `seen` iniziale, Pixie solo nel post-filtro.
- `intent`: in `taste` è il testo dell'utente; in `seeds` si costruisce da titoli dei seed, generi e lingue. Lo leggono i prompt di ToG e dell'explainer.
- `graph_version`: la versione del catalogo caricato.

```latex
w_i = \frac{|Q| - i + 1}{|Q|\,(|Q| + 1)/2}, \qquad i = 1, \dots, |Q|
```

### Interfaccia degli algoritmi

Ogni algoritmo è una funzione `run(input, ctx) → Candidate[]`, con `ctx = {graphIndex, relate, llm, emit}`. Tutto ciò che viene dopo lavora solo sui `Candidate`.

| Campo di `Candidate` | Pixie | ToG |
| --- | --- | --- |
| `score` | V\[p\] dopo il multi-hit booster | Punteggio del cammino migliore (prodotto ponte × libro lungo il beam) |
| `seedWeight[q]` | √V\_q\[p\] | Somma dei punteggi dei cammini che partono da q |
| `via[b]` | Σ\_q T\[q, b, p\] | Numero di cammini del pool che passano per b |
| `paths` | Vuoto: li trova `evidence` | I cammini del beam che arrivano a p |
| Ordine | Per `score` | Quello della chiamata finale |

La quota di un seed è share(q, p) = seedWeight\[q\] / Σ\_r seedWeight\[r\]. Un seed contribuisce se share ≥ τ, con la stessa regola per entrambi.

### Post-filtro comune

1. Togli i libri in `exclude`. Per ToG è una rete di sicurezza, perché li ha già tenuti fuori come `seen`.
2. Solo in modalità *hard*: togli i libri senza un'edition in una lingua scelta. Gli algoritmi possono comunque passarci attraverso.
3. Scegli i k libri con diversità. Pixie passa i primi 3k per score a `mmr`. ToG ha già applicato `mmr` al pool prima della chiamata finale, quindi tiene l'ordine di quella chiamata.
4. Normalizza: score(p) = score grezzo / score grezzo del primo.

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
    "params": {"N": 100000, "alpha": 0.5, "n_p": 2000, "n_v": 4, "beta_lang": 0.25, "beta_genre": 0.25, "tau": 0.15, "k": 10, "rng_seed": 42},
    "started_at": "2026-12-05T10:00:00Z",
    "duration_ms": 840,
    "llm": {"used": false, "model": null, "calls": 0}
  },
  "profile": {
    "seeds": [{"id": "OL111W", "title": "Book A", "rank": 1, "w": 0.5}],
    "languages": ["ita", "eng"],
    "language_mode": "soft",
    "genres": ["science_fiction"]
  },
  "recommendations": [
    {
      "rank": 1,
      "book": {"id": "OL999W", "title": "Book P", "authors": ["Author X"], "languages": ["eng"], "genre": "science_fiction", "blurb": "First lines of the description"},
      "score": 1.0,
      "raw_score": 412,
      "seeds": [{"id": "OL111W", "share": 0.55}],
      "via": [{"id": "author:OL9A", "type": "author", "label": "Author X", "count": 120}],
      "paths": [{"id": "p1", "seed": "OL111W", "nodes": ["OL111W", "author:OL9A", "OL999W"], "weight": 120}],
      "claims": [{"id": "c1", "kind": "same_author", "seed": "OL111W", "via": "author:OL9A", "path": "p1", "hint": "same author as Book A"}],
      "explanation": {"source": "template", "text": "Because you chose Book A: same author as Book A.", "cited": ["c1"]}
    }
  ],
  "trace": {"kind": "pixie", "steps_total": 61230, "early_stopped": true}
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

Un solo componente sigma.js mostra il vicinato dei seed letto da `graphIndex` e ascolta gli eventi `visit`, `frontier`, `prune` e `done`. Pixie emette le visite campionate a ogni frame, ToG frontiera e potature a ogni meta-hop. Selezionando una raccomandazione si accendono gli archi dei suoi `paths`; il B di un'affermazione citata si evidenzia insieme alla frase che la cita.

### Riproducibilità

Ogni `RunResult` porta `graph_version` e `params`. Pixie usa un generatore pseudocasuale con `rng_seed`; ToG usa temperatura 0 nel ranking. Lo stesso Q sulla stessa versione, con lo stesso profilo, dovrebbe quindi dare lo stesso Pixie, purché l'ordine degli archi in `graphIndex` sia stabile; lo verifica un test. ToG resta variabile nelle potature (temperatura 0,4) e dipende dal modello scelto.

## Pixie

Pixie è la nostra versione di [Pixie](https://arxiv.org/abs/1711.07601): da ogni seed parte una random walk con restart, pesata da lingua e genere, e i risultati dei seed si combinano con il multi-hit booster. Gira tutta nel worker degli algoritmi e funziona senza chiave.

### Come legge il grafo

- **Bipartito:** la walk alterna Work → B → Work, con le relazioni trattate come non orientate. Legge solo `graphIndex`, mai Relate durante la walk.
- **Ordine per peso:** gli archi di ogni B si ordinano per gruppo di peso dopo la scelta di lingue e generi, e si riordinano se le preferenze cambiano. Succede nel browser, perché dipende dal profilo.

### Peso degli archi

Il peso di un arco (b, p) dipende solo dal libro p, quindi agisce sul passo B → Work: la walk preferisce libri affini ma attraversa liberamente qualsiasi B. Il passo Work → B per ora è uniforme.

```latex
w(b, p) = \omega_{\text{lang}}(p) \cdot \omega_{\text{genre}}(p), \qquad \omega_{\text{lang}}(p) = \begin{cases} 1 & \text{se } p \text{ ha un'edition in una lingua scelta} \\ \beta_{\text{lang}} & \text{altrimenti} \end{cases}
```

ω\_genre funziona allo stesso modo con β\_genre. Se l'utente non sceglie lingue (o generi), il fattore corrispondente vale 1 per tutti i libri. I pesi possibili sono solo quattro (1, β\_genre, β\_lang, β\_lang · β\_genre). Come nel paper, si sceglie il gruppo con probabilità proporzionale a peso × numero di archi, poi un arco a caso nel gruppo.

### Budget per seed

C è `max_work_degree`, il grado massimo tra i libri del grafo potato. Il fattore s\_q cresce meno che linearmente con il grado, così anche i seed con pochi archi ricevono passi.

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

ToG è la famiglia agentica: un LLM esplora il grafo con una beam search, un passo Cypher alla volta, e restituisce raccomandazioni con il cammino che le giustifica. Fa D = 2 meta-hop con beam N = 3 e al massimo 5 chiamate LLM per run, più una se \|Q\| > N (vedi Costi). Richiede un endpoint LLM configurato, come tutte le funzioni LLM: nella demo OpenRouter con la chiave, in alternativa WebLLM o Ollama. Senza endpoint l'app offre solo Pixie. È una demo: dove c'è una scelta vince la versione più semplice.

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

1. **Ricerca dei ponti (Cypher).** Per tutta la frontiera, i nodi B di ogni libro con tipo di relazione, `label` e `degree`. Dopo il pruning sono pochi per libro.
2. **Potatura dei ponti (LLM).** Una chiamata per tutta la frontiera sceglie i ponti più promettenti con un punteggio. Vincolo di diversità: un ponte non può essere usato da due beam.
3. **Ricerca dei libri (Cypher + JS).** Per ogni ponte scelto, i libri collegati fuori da `seen`. Il coseno degli embedding con il vettore di riferimento si calcola su `graphIndex` e si tengono i primi M = 10 per ponte.
4. **Potatura dei libri (LLM).** Una chiamata valuta tutti i candidati e dice se il pool basta. Punteggio del cammino = punteggio precedente × ponte × libro; restano i primi N cammini su tutti i beam.

**Stop.** Dopo D meta-hop, o prima se la potatura dei libri risponde `sufficient: true`.

**Uscita.** Il pool contiene tutti i libri valutati, non solo le N code dei beam. Per ogni candidato del pool `claimsFromPath` genera le affermazioni dai suoi cammini. La funzione mmr riduce il pool a 2k candidati diversi tra loro; poi la chiamata finale sceglie i top-k e scrive per ciascuno la spiegazione citando quelle affermazioni. Se il pool è vuoto, la UI mostra i risultati di Pixie con un avviso.

I `Candidate` di ToG hanno `score` = punteggio del cammino migliore, `seedWeight[q]` = somma dei punteggi dei cammini da q, `via[b]` = cammini del pool che passano per b, `paths` = i cammini del beam. Ogni meta-hop emette `frontier` e `prune` e finisce in `trace` come `Step`.

### Query Cypher

Due tipi di query per meta-hop, una per la frontiera e una per ogni ponte scelto, mostrate nella UI accanto al passo che le ha generate. Gli embedding non passano da Relate: arrivano da `graphIndex`.

**Ricerca dei ponti**, una query per tutta la frontiera:

```cypher
UNWIND $frontier AS k
MATCH (w:Work {key: k})-[r:WRITTEN_BY|HAS_SUBJECT|IN_LIST]->(b)
RETURN k AS from, type(r) AS rel, b.key AS id, b.label AS label, b.degree AS degree
```

**Ricerca dei libri**, una query per ponte scelto:

```cypher
MATCH (b {key: $bridge})<-[:WRITTEN_BY|HAS_SUBJECT|IN_LIST]-(c:Work)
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

I punteggi di una chiamata sommano a 1, come nel paper. Con il batch tutti i candidati di un passo stanno nella stessa chiamata, quindi i punteggi sono confrontabili tra beam. Temperatura 0,4 nelle potature e 0 nel ranking. La risposta del ranking passa dagli stessi controlli dell'explainer: un libro con citazioni non valide prende il template.

### Costi

Con i default (|Q| = N = 3) un run costa al massimo 2D + 1 = 5 chiamate LLM; una in più solo se l'utente sceglie |Q| > N. ToG applicato alla lettera sulla stessa profondità, con una chiamata per cammino a ogni passo, ne costerebbe 2ND + D + 1 = 15. ToG-R, la variante che segue catene di relazioni, qui dovrebbe portare poco: con tre relazioni le catene sono quasi sempre le stesse (stima, non misurata).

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

1. All'onboarding l'utente cerca e sceglie i primi libri, che entrano nella sua libreria (serve alla modalità dai miei libri), poi indica lingue, modalità e generi. La libreria raccoglie questi libri e quelli con "mi piace"; è diversa dal pool di candidati di un singolo run di ToG o di `mmr`.
2. A ogni sessione sceglie la modalità: per gusto scrive cosa ha voglia di leggere e conferma i seed proposti; dai miei libri sceglie Q dalla libreria. Pixie e ToG usano lo stesso Q.
3. Un "mi piace" su una raccomandazione aggiunge il libro alla libreria, senza toccare la sessione in corso. Un "non mi piace" mette il libro in `exclude` per le sessioni future, senza modificare pesi o seed.

### A cosa serve

- **Confronto Pixie/ToG:** a parità di Q, una query mostra i libri in comune, quelli esclusivi di ciascun algoritmo e su quali `kind` di affermazione si appoggiano.
- **Profilo:** l'aggregazione delle prove delle raccomandazioni piaciute mostra subject e autori ricorrenti; l'utente può rimuoverli.
- **Memoria dell'agente:** all'avvio ToG legge un riassunto delle sessioni passate (libri piaciuti e scartati, subject ricorrenti). Passa dall'endpoint LLM configurato come il resto delle chiamate.
- **Controllo:** "Dimentica tutto" cancella il sottografo utente con `DETACH DELETE`; "Esporta" restituisce i dati in JSON.

### Dettagli tecnici

- Nella build WASM ogni statement fa commit da solo: un run intero si scrive in un unico statement con `UNWIND`.
- I `Rec` copiano `work_key`, `title` e i loro cammini (`paths`, come liste di `key`). Dopo il reimport di una nuova versione, gli archi utente verso i `Work` e gli archi `EVIDENCE` si ricreano per chiave dove i nodi esistono ancora. Così la storia sopravvive anche se un libro o un B esce dal catalogo.
- Nel repo va un file `.rl` con sessioni demo registrate, così i giudici ispezionano run, prove e feedback.

## Valutazione

Pixie e ToG si misurano con lo stesso protocollo: liste utente di Open Library tenute fuori dal grafo, metà dei libri (al massimo \|Q\|) come Q, Recall@10 sul resto. È la link prediction del paper di Pixie adattata alle liste. Split delle liste e baseline si preparano subito, e Pixie si valuta appena funziona (Fase 2); in fondo al piano resta solo ToG sulle circa 50 liste. Se il tempo stringe si tagliano prima memoria dell'agente e profilo, poi la valutazione di ToG.

1. **Scelta delle liste, prima della build.** Si estraggono a caso, con seme fisso, circa 200 liste con almeno 6 libri nel perimetro. Diventano liste di test: i loro nodi `List` e archi `IN_LIST` non entrano nel grafo, i libri sì.
2. **Split.** I libri di ogni lista si mescolano con seme fisso. La prima metà, al massimo |Q| libri, è Q nell'ordine estratto; il resto sono i bersagli.
3. **Run.** Lo stesso `SessionInput` va a Pixie, a ToG e alla baseline, senza preferenze di lingua o genere, così i pesi di lingua e genere valgono 1 (i pesi dei seed restano lineari).
4. **Metriche.** Recall@10 (quota di bersagli nei top-10) e hit rate@10 (quota di liste con almeno un bersaglio nei top-10). Per l'LLM anche le due misure di fedeltà.
5. **Costi.** Pixie gira su tutte le liste; ToG su un sottoinsieme di circa 50, per il costo delle chiamate.

**Baseline senza grafo.** Raccomanda i k libri più vicini al centroide degli embedding di Q, con lo stesso post-filtro. Risponde alla domanda che un giudice farà: il grafo aggiunge qualcosa alla similarità testuale?

**Modalità per gusto.** Le liste misurano la modalità dai miei libri. Per quella per gusto si può usare il nome della lista come query e i suoi libri come bersagli. Vale solo per le liste con un nome descrittivo, quindi è un controllo qualitativo.

Lo script vive nel modulo `eval` e scrive i risultati nel README.

## Parametri

Tutti i parametri in un posto. Solo δ, la quota di hub, n\_p e n\_v (paper di Pixie), l'ampiezza N del beam e le temperature (paper di ToG) vengono dai paper; gli altri sono scelte nostre da tarare quando si conosce la dimensione del grafo potato. N indica due parametri distinti: i passi totali di Pixie e l'ampiezza del beam di ToG.

| Ambito | Parametro | Significato | Valore iniziale | Origine |
| --- | --- | --- | --- | --- |
| Grafo | Finestra | Anni dell'edition più vecchia | Da 2 anni (2025–2026) a 5 anni (2022–2026): la più larga sotto il limite | Nostra, decisione del 27 novembre |
| Grafo | Limite del grafo | Nodi (Work + B) dopo il pruning | 80.000 | Nostra |
| Grafo | Subject minimi | Filtro di qualità | 3 | Piano |
| Grafo | Topic LDA | Dimensione di θ | 50 | Nostra |
| Grafo | Hub rimossi | Quota di B con entropia più alta | 10% | Paper Pixie |
| Grafo | δ | Esponente del taglio degli archi | 0,91 | Paper Pixie |
| Comune | \|Q\| | Numero di seed | 3 (tra 3 e 10), uguale a N di ToG | Nostra |
| Comune | w\_q | Peso di un seed | Lineare per posizione | Nostra |
| Comune | τ | Share minimo di un seed che contribuisce | 0,15 | Nostra |
| Comune | Cammini | Lunghezza massima e numero per libro | 4 archi, 2 | Nostra |
| Comune | k | Raccomandazioni mostrate | 10 | Nostra |
| Pixie | N | Passi totali | 100.000 | Il paper dice che bastano qualche centinaio di migliaia; il nostro grafo dovrebbe essere molto più piccolo |
| Pixie | α | Parametro della geometrica sulla lunghezza | 0,5 (media 2 passi doppi) | Nostra |
| Pixie | n\_p, n\_v | Early stopping | 2.000, 4 | Paper; da riscalare |
| Pixie | β\_lang, β\_genre | Peso degli archi verso libri fuori preferenza | 0,25 | Nostra |
| Pixie | `rng_seed` | Seme del generatore | 42 | Nostra |
| ToG | N | Ampiezza del beam | 3 | Paper ToG |
| ToG | D | Meta-hop | 2 (seed → B → libro → B → libro) | Nostra |
| ToG | M | Candidati per ponte dopo il coseno | 10 | Nostra |
| ToG | Temperatura | Potature / ranking | 0,4 / 0 | Paper ToG |
| ToG | Chiamate LLM | Massimo per run | 5, più una se \|Q\| > N | Derivato |
| Embedding | Modello | Multilingue, disponibile in Python e in transformers.js | Candidato multilingual-e5-small, 384 dimensioni, int8 | Da verificare |
| Comune | λ | Peso dello score contro la diversità in mmr | 0,7 | Nostra |
| Comune | Candidati per mmr | Libri tra cui mmr sceglie i finali | 3k per Pixie, 2k nel pool di ToG | Nostra |
| Per gusto | Candidati semantici | Libri dall'indice vettoriale tra cui mmr sceglie Q | 50 | Nostra |

## Piano di lavoro

Cinque fasi in ordine di priorità: dati, Pixie con le fondamenta comuni, ToG, memoria, consegna. Le fondamenta comuni si scrivono con Pixie, così ToG le trova pronte. Le scelte che il piano lascerebbe aperte sono chiuse in Decisioni implementative, l'ultima sottosezione del documento (D1, D2…).

&#91;embedded content: piano di lavoro · cinque fasi, 26 novembre – 11 dicembre\]

**Calendario.** Fase 1: 27–30 novembre (spike il 27 e il 28). Fase 2: 1–4 dicembre. Fase 3: 5–7 dicembre. Fase 4: 8–9 dicembre. Fase 5: 10–11 dicembre. Sono sedici giorni contando il 26 e l'11.

**Regola di taglio.** Se il tempo stringe si taglia in quest'ordine: memoria dell'agente e profilo (Fase 4), poi la valutazione di ToG (Fase 5). Le altre voci, compresa la valutazione di Pixie e della baseline, sono obbligatorie per la demo.

**Lingua.** Tutto ciò che produce il codice è in inglese: UI, template, prompt, risposte dell'LLM, messaggi di errore, README (vincolo in Idea e confini).

### Struttura del repo

Il frontend esiste già come prototipo: `docs/ui/sottobanco-frontend-zips.md` spiega cosa tenere e cosa sostituire. Si integra solo `docs/ui/sottobanco-frontend-step3.zip`, scompattato in `web/` (D1).

| Percorso | Azione | Contenuto |
| --- | --- | --- |
| `build/pyproject.toml`, `build/uv.lock` | Crea | Progetto Python della build e dipendenze fissate (D3) |
| `build/olbuild/dumps.py` | Crea | Lettura in streaming dei dump `.txt.gz` (5 colonne TSV, JSON nell'ultima) |
| `build/olbuild/parse.py` | Crea | Parser di works, editions, authors, lists; normalizzazione delle chiavi (D7) |
| `build/olbuild/perimeter.py` | Crea | Filtro di anno e qualità, scelta delle liste di test (D7, D9) |
| `build/olbuild/derive.py` | Crea | Lingue, normalizzazione dei subject, generi, LDA, embedding (D5, D6, D8) |
| `build/olbuild/prune.py` | Crea | Entropia degli hub, taglio degli archi, pulizia, gradi (D8) |
| `build/olbuild/export.py` | Crea | Snapshot JSON, liste di test, `CatalogVersion` (D2) |
| `build/olbuild/make_rl.py` | Crea | File `.rl` dal catalogo e dalle sessioni demo (D17) |
| `build/olbuild/cli.py` | Crea | Comando unico `python -m olbuild.cli build --dumps <dir> --out web/public/data` |
| `build/tests/` | Crea | Test pytest della build (vedi Test) |
| `build/tests/fixtures/` | Crea | Pochi record per ogni dump, scritti a mano |
| `web/` | Crea | Contenuto di `sottobanco-frontend/` dallo zip step3 |
| `web/package.json`, `web/package-lock.json` | Modifica | Aggiunge le dipendenze di D3 e lo script `test` (vitest) |
| `web/src/types.ts` | Modifica | Resta il contratto `RunResult`; si aggiunge `SessionInput` e `Candidate` |
| `web/src/workers/relate.worker.ts` | Crea | Modulo `relate`: unico worker che apre `opfs://books` (D11) |
| `web/src/workers/algo.worker.ts` | Crea | Worker degli algoritmi: tiene `graphIndex`, esegue Pixie, ToG, pipeline, encoder (D11) |
| `web/src/core/protocol.ts` | Crea | Tipi dei messaggi tra main thread e worker (D11) |
| `web/src/core/relateClient.ts` | Crea | Client del main thread verso il worker Relate, con coda (D11) |
| `web/src/core/graphIndex.ts` | Crea | Costruzione da snapshot, cache in OPFS (D12) |
| `web/src/core/session.ts` | Crea | `SessionInput`, pesi dei seed, intento |
| `web/src/core/postfilter.ts` | Crea | Esclusioni, filtro *hard*, top-k, normalizzazione |
| `web/src/core/mmr.ts` | Crea | Selezione diversificata (seed per gusto, top-k, pool di ToG) |
| `web/src/core/evidence.ts` | Crea | BFS bidirezionale, peso dei cammini, `claimsFromPath` (D21) |
| `web/src/core/pathText.ts` | Crea | Cammino in linguaggio naturale |
| `web/src/core/explainer.ts` | Crea | Template, explainer LLM, controllo delle citazioni (D20) |
| `web/src/core/llm.ts` | Crea | Client OpenAI-compatibile (D14, D15) |
| `web/src/core/prompts.ts` | Crea | Testi dei prompt (D16) |
| `web/src/core/encoder.ts` | Crea | transformers.js, caricato al primo uso (D5) |
| `web/src/core/vizEvents.ts` | Crea | Eventi `visit`, `frontier`, `prune`, `done` (D22) |
| `web/src/core/runWriter.ts` | Crea | Scrittura di un `RunResult` in un solo statement (D13) |
| `web/src/core/userStore.ts` | Crea | Utente, libreria, profilo, feedback, sessioni (D13) |
| `web/src/algo/pixie.ts` | Crea | Walk, multi-hit booster, `Candidate` |
| `web/src/algo/tog.ts` | Crea | Beam search, chiamate, `Candidate` (D18) |
| `web/src/eval/` | Crea | Split, metriche, baseline senza grafo (D19) |
| `web/eval.html` | Crea | Pagina di sviluppo che lancia la valutazione |
| `web/src/lib/graph-svg.ts` | Elimina | Sostituito da sigma.js in `web/src/lib/graph-sigma.ts` (Crea) |
| `web/src/data/mock.ts`, `session-a.ts`, `history.ts` | Elimina | Sostituiti da catalogo, run e storico reali, alla fine della Fase 4 |
| `web/src/app/state.ts` | Modifica | Stato letto da `userStore` e dalle impostazioni (D14); `seedsPerSession` passa da 5 a 3 |
| `web/src/screens/*.ts` | Modifica | Solo i dati: markup, classi e ARIA restano quelli del prototipo |
| `web/src/styles/base.css` | Modifica | Font ospitati in locale in `web/public/fonts/` |
| `web/public/data/<version>/` | Crea (dalla build) | `snapshot.json`, eventuale `embeddings.bin`, `test_lists.json` (D2) |
| `data/<version>.rl` | Crea (dalla build) | Store ispezionabile per i giudici (D17) |
| `README.md` | Crea | In inglese, Fase 5 |
| `.github/workflows/pages.yml` | Crea | Deploy statico (D4) |

### Test

Test della build con pytest (`cd build && uv run pytest`), test del browser con vitest (`cd web && npm test`). I test TypeScript non usano Relate né la rete: girano su un grafo fixture di una ventina di nodi (`web/src/test/fixtureGraph.ts`), con un client LLM finto che restituisce risposte registrate (`web/src/test/fakeLlm.ts`) e un `relateClient` finto che risponde alle due query di ToG sullo stesso grafo.

| Area | Caso | Esito atteso |
| --- | --- | --- |
| Parser | Date `"2025"`, `"March 3, 2026"`, `"c. 2025"`, `"n.d."` | 2025, 2026, 2025, scartata |
| Parser | Work con edition 2019 e 2025 | `first_year` = 2019, fuori dal perimetro |
| Parser | Chiavi `/works/OL1W`, `/authors/OL9A` | `OL1W`, `author:OL9A` |
| Parser | Lista con seed edition `/books/OL5M` e subject | Il seed edition diventa il suo work; il subject si ignora |
| Perimetro | Work con 2 subject o senza descrizione | Escluso |
| Perimetro | Liste di test | Nessun nodo `List` né arco `IN_LIST` delle liste di test nello snapshot; i loro libri sì |
| Lingue | Work senza lingua nelle edition | `languages = []` |
| Genere | Subject senza corrispondenza | `genre = "other"` |
| Pruning | Libro con 2 archi `WRITTEN_BY` e 10 altri archi | Restano i 2 `WRITTEN_BY` e ⌈10^0,91⌉ = 9 degli altri, i 9 con coseno più alto, pari meriti per chiave |
| Pruning | B rimasto con un solo libro dopo il taglio | Rimosso; la pulizia si ripete finché non cambia nulla |
| Export | Snapshot della fixture | Valida contro lo schema di D2; `max_work_degree` uguale al grado massimo |
| Finestra | Fixture con libri dal 2021 al 2026 e limite di 30 nodi | Sceglie la finestra più larga tra 2 e 5 anni sotto il limite; il nome di versione la riporta; il 2021 non entra mai |
| `session` | \|Q\| = 3 | Pesi 0,50 · 0,33 · 0,17 (somma 1) |
| `session` | \|Q\| = 5 | Pesi 0,33 · 0,27 · 0,20 · 0,13 · 0,07 (somma 1) |
| `postfilter` | Libro in `exclude` | Assente dai risultati |
| `postfilter` | Modalità *hard*, libro con `languages = []` | Assente; in *soft* presente con peso β\_lang |
| `mmr` | Due libri con embedding identici e score alto | Il secondo scende sotto un libro diverso con score poco più basso |
| Pixie | Stesso `SessionInput` e `rng_seed` due volte | `RunResult` identici, a parte `id`, `started_at` e `duration_ms` |
| Pixie | Libro raggiunto da due seed con 4 visite ciascuno contro uno con 8 da un seed | Il primo ha V = 16, il secondo 8 |
| Pixie | Early stopping con n\_p = 2, n\_v = 1 sulla fixture | `early_stopped: true` prima di N\_q passi |
| `evidence` | Seed e libro senza cammini entro 4 archi | Seed tra i contributori, nessuna affermazione |
| `evidence` | Seed e libro con lo stesso autore | Affermazione `same_author` con cammino di 2 archi |
| `explainer` | Risposta LLM con una frase senza id, o con id inesistente | Template per quel libro, `explanation.fallback = true` |
| ToG | \|Q\| = 3, N = 3 (default) | Nessuna chiamata di scelta dei seed, al massimo 5 chiamate; i seed sono quelli di Pixie |
| ToG | \|Q\| = 5, N = 3 | Una chiamata di scelta dei seed in più, 6 chiamate totali al massimo |
| ToG | La potatura dei libri risponde `sufficient: true` al primo meta-hop | Nessun secondo meta-hop |
| ToG | Pool vuoto | `RunResult` vuoto con avviso; la UI mostra Pixie |
| ToG | Id sconosciuto nella risposta di una potatura | Scartato, nessun errore |
| ToG | Errore di rete due volte di fila | Esito secondo D15 |
| `runWriter` | Run con 10 raccomandazioni | Un solo statement; 10 `Rec` con `paths`, archi `EVIDENCE` uguali ai nodi dei `paths` |
| Nuova versione | Reimport di un catalogo senza uno dei B citati | Il sottografo utente resta; gli `EVIDENCE` si ricreano verso i nodi rimasti; `Rec.paths` non cambia |
| `explainer` | Frase sul libro P che cita un'affermazione del libro Q nella stessa chiamata | Template per P (D23) |
| Nuova versione | Import interrotto dopo la cancellazione del catalogo | Al riavvio il backup in OPFS ricrea libreria e sessioni (D24) |
| `explainer` | Template con due seed | Testo in inglese: "Because you chose A and B: …" |

Il filtro hard, le esclusioni e i pesi usano gli stessi valori dei Parametri.

**Fase 1 — Dati e grafo**

- [ ] Spike, 27–28 novembre, con le soglie di D9:
  - contare, anno per anno dal 2022 al 2026, i work con descrizione e almeno 3 subject, e le liste con almeno 6 di questi libri;
  - scegliere la finestra con la regola di D9;
  - verificare sugli schemi JSON dove stanno lingue e date (edition o work);
  - provare il modello di embedding in Python e in transformers.js con una decina di query in inglese e qualcuna in italiano (D5);
  - verificare in Relate WASM le feature Cypher che servono a ToG e a `runWriter`, l'import, gli indici e il lock OPFS (D10);
  - verificare se Relate WASM richiede l'isolamento cross-origin (D4) e quale strumento nativo scrive i file `.rl` (D17).
- [ ] Parser di works, editions, authors, lists (D7); filtro del perimetro; scelta delle liste di test (D9).
- [ ] Attributi derivati: lingue, normalizzazione dei subject e generi (D6), LDA a 50 topic (D8), embedding delle descrizioni (D5).
- [ ] Pruning, `degree`, `CatalogVersion` (D8).
- [ ] Export: snapshot JSON (D2), `test_lists.json`, file `.rl` del solo catalogo (D17).
- **Uscita:** `uv run pytest` passa; `python -m olbuild.cli build` produce `web/public/data/<version>/` e `data/<version>.rl`; il numero di nodi per tipo è scritto in `build/out/stats.json`.

**Fase 2 — Browser, fondamenta comuni e Pixie**

- [ ] App: `web/` dallo zip step3, `npm run dev` funziona con i dati finti.
- [ ] Worker Relate su `opfs://books`, import dello snapshot con avanzamento, indice full-text e vettoriale, lock tra schede (D10, D11).
- [ ] `graphIndex` con cache in OPFS per versione (D12).
- [ ] `session`, `postfilter`, `mmr`, `evidence` con `claimsFromPath`, `pathText`, explainer a template, `RunResult`.
- [ ] `encoder` nel worker degli algoritmi, scaricato al primo uso della modalità per gusto (D5).
- [ ] `userStore`: utente, libreria (`CANDIDATE`), profilo (D13). Serve già all'onboarding.
- [ ] Onboarding e due modalità: per gusto (encoder, indice vettoriale, `mmr`) e dai miei libri (ricerca, libreria, scelta di Q); lingue e generi.
- [ ] Pixie nel worker algoritmi.
- [ ] `vizEvents` e sigma.js: visite animate e cammini accesi (D22).
- [ ] Valutazione di Pixie e della baseline: `web/eval.html`, split da `test_lists.json`, Recall@10 e hit rate@10 (D19). Serve anche a tarare N, α e β.
- [ ] Verifica: tutto il percorso Pixie funziona senza chiave.
- **Uscita:** `npm test` passa; con la rete staccata dopo il primo avvio, un run Pixie in entrambe le modalità produce 10 raccomandazioni con spiegazione a template; la pagina di valutazione dà i numeri di Pixie e della baseline.

**Fase 3 — LLM e ToG**

- [ ] Client `llm`: endpoint configurabile (OpenRouter, Ollama, WebLLM), chiave dell'utente, errori e tentativi, controllo degli id (D14, D15).
- [ ] Avviso privacy prima della prima chiamata, tramite il dialog già presente nel prototipo (`state.llmConsented`). Con OpenRouter il testo dice che le richieste passano anche al fornitore del modello scelto.
- [ ] Prompt (D16) ed explainer LLM con controllo delle citazioni.
- [ ] Loop ToG: scelta dei seed se \|Q\| > N, ponti, pre-filtro per coseno con M = 10, potature, ranking finale con citazioni, ripiego su Pixie a pool vuoto (D18).
- [ ] UI: frontiera, rami potati e query eseguite, passo per passo.
- **Uscita:** `npm test` passa con il client finto; un run ToG reale su OpenRouter completa entro il budget di chiamate e ogni spiegazione passa i controlli o mostra il template.

**Fase 4 — Memoria e confronto**

- [ ] `runWriter`: un solo statement per run, con i cammini salvati sul `Rec` (D13).
- [ ] Nuova versione del catalogo: cancellazione e reimport, con il sottografo utente ricollegato per chiave (D13, D24).
- [ ] "Mi piace" e "non mi piace" (D13).
- [ ] Vista di confronto Pixie/ToG sugli stessi Q (D13).
- [ ] "Dimentica tutto" ed "Esporta" (D13, D17).
- [ ] Profilo e memoria dell'agente (D13, D18). Tagliabili per secondi dopo la valutazione.
- **Uscita:** dopo un ricaricamento della pagina, lo storico mostra i run e la vista di confronto li legge da Relate; "Dimentica tutto" lascia solo il catalogo.

**Fase 5 — Consegna**

- [ ] File `.rl` con sessioni demo (D17).
- [ ] Valutazione di ToG su circa 50 liste, con le stesse metriche di Pixie e la fedeltà dell'LLM (D19). Si taglia se il 10 dicembre alle 12:00 non è iniziata.
- [ ] README in inglese: storage, modello del grafo, setup, dove stanno i dati, "Privacy e modalità locale", solo Chrome, dimensione misurata dello snapshot, lavoro futuro (similarità tra grafi e le varianti scartate), risultati della valutazione se c'è.
- [ ] Repo pubblico con i topic, deploy (D4), video demo di 1–2 minuti, invio su Devpost.
- **Uscita:** l'app pubblicata si apre su Chrome da un profilo pulito; il `.rl` contiene catalogo e sessioni demo.

## Rischi, punti aperti, varianti scartate

### Rischi

| Rischio | Impatto | Mitigazione |
| --- | --- | --- |
| Le opere recenti hanno descrizioni e subject scarsi | Grafo povero, raccomandazioni deboli | Finestra variabile fino a 5 anni; spike il 27 novembre; regola in D9 |
| Relate WASM potrebbe non accettare `UNWIND`, `type(r)`, relazioni con `\|` o `IN` su un parametro (non ancora verificato) | Le query di ToG non girano | Verifica nello spike; ripieghi in D10 |
| Il grafo potato è più grande del previsto | CSR pesante, primo avvio lento | Ripiego sul vicinato a 2 meta-hop dai seed; ridimensionare N, n\_p, n\_v (D9) |
| Chiave API in un'app statica | Costi o abuso della chiave | Chiave dell'utente (BYOK) salvata solo nel browser (D14) |
| Nella demo l'LLM gira in cloud | Le funzioni con LLM mandano dati fuori dal dispositivo | Il pitch lo dice (Idea e confini); avviso in UI e nel README; Pixie con template resta locale; modalità locale documentata |
| Relate WASM testato finora solo su Chrome, secondo la sua documentazione | Demo non apribile ovunque | Dichiararlo nel README e nel video |
| Sedici giorni per due algoritmi, memoria e visualizzazione | Consegna incompleta | Regola di taglio all'inizio del Piano di lavoro |
| Gli embedding gonfiano lo snapshot | Primo avvio lento | int8 in base64; oltre 40 MB, file degli embedding separato (D2) |
| Encoder nel browser pesante o lento | Ricerca per gusto poco reattiva | Modello piccolo, scaricato al primo uso della modalità e tenuto in cache |
| Query in lingue diverse dall'inglese | Ricerca per gusto debole | Modello multilingue; una decina di query di prova nello spike (D5) |
| Poche liste con almeno 6 libri nel perimetro | Valutazione debole, grafo senza liste | Contarle nello spike; quote in D9 |
| L'endpoint LLM fallisce o risponde male | Run di ToG senza risultato | Un nuovo tentativo, poi i ripieghi di D15 |
| Testo degli utenti di Open Library nei prompt e nella UI | Istruzioni nascoste nei dati, testo che rompe la pagina | Blocco `<dati>` nei prompt e resa come testo semplice (D16) |
| L'app aperta in due schede | La seconda non apre lo store | Lock e messaggio (D10) |
| Relate WASM richiede l'isolamento cross-origin | GitHub Pages non basta | Verifica nello spike; Vercel come ripiego (D4) |

### Punti aperti

- [ ] Verificare sugli schemi JSON di Open Library dove stanno lingue e date (edition o work): voce dello spike, regole in D7.
- [x] Lista dei generi e mappatura dai subject al genere: D6, con le soglie da controllare nello spike.
- [x] Normalizzazione dei subject: D6.
- [ ] Dimensione del grafo dopo perimetro e pruning: da misurare nello spike per ogni finestra; finestra, reading log, N, n\_p, n\_v e M seguono D9.
- [x] Modello OpenRouter per ToG ed explainer: criterio in D14, scelta nello spike.
- [x] Prompt di ToG, con o senza esempi few-shot: D16, senza.
- [x] Chiave: BYOK nel browser (D14).
- [x] Modello di embedding: D5, da confermare con il criterio dello spike.

### Considerati e scartati

Per la demo vince la versione più semplice. Queste varianti restano possibili miglioramenti; quelle che darebbero una funzione nuova (similarità tra grafi, KGAT, HippoRAG v2, ToG-3) vanno nel README come lavoro futuro.

| Variante | Cosa darebbe | Perché è fuori |
| --- | --- | --- |
| Similarità tra grafi per libro | Una terza famiglia di algoritmi | Usa Relate soprattutto come archivio vettoriale e costa 3–4 giorni |
| KGAT | Raccomandazioni apprese | Va allenato sulle interazioni di molti utenti ed è trasduttivo |
| HippoRAG v2 | PPR guidata da un LLM | Si riduce a PPR con seed scelti da un LLM, già coperta da Pixie, più un grafo OpenIE costoso |
| ToG-3 completo | Agenti più ricchi | Multi-agente, con un indice costruito per ogni query |
| Explainer solo WebLLM | Pixie locale anche con LLM | Integrazione lunga; il client unico con endpoint configurabile basta |
| Vicinato dei seed per Pixie | Meno memoria | La CSR intera è più semplice e non tronca la walk; resta come ripiego |
| ToG alla lettera, una chiamata per cammino | Fedeltà completa al paper | 15 chiamate contro 5 e punteggi non confrontabili tra beam |
| ToG-R, catene di relazioni | Meno chiamate | Con tre relazioni le catene dovrebbero essere quasi sempre identiche (stima) |
| Grafo intero per ToG | Più ponti | I subject generici tolti dal pruning sono ponti inutili; con il grafo potato i due algoritmi lavorano sugli stessi dati, e la valutazione dirà se basta |
| D = 3 meta-hop | Libri più lontani | Costo più alto; su pochi anni di libri ci si aspettano libri meno pertinenti (stima) |
| Ponti di più tipi nello stesso passo, beam adattivo | Cammini più vari, più richiamo | Bastano il vincolo di diversità e il pool di tutti i candidati |
| Fallback sulla conoscenza dell'LLM | Risposta anche a pool vuoto | L'LLM potrebbe citare libri fuori dal grafo, che il controllo degli id scarterebbe; il ripiego è Pixie |
| Similarità vettoriale dentro Relate | Pre-filtro in una sola query | Il coseno su `graphIndex` basta |
| Embedding al posto di LDA nel pruning | Un solo modello nella build | Ci allontanerebbe dal paper di Pixie, che il progetto segue |
| Soglia fissa sul coseno al posto del top-k nel taglio degli archi | Taglio più semplice da spiegare | Il top-k è la scelta del paper (Pruning) |
| Proxy con tetto di spesa per la chiave LLM | Demo senza chiave dell'utente | Richiede un server; l'app è statica (D14) |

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
  Perché: schermate, stili e contratto (`types.ts`) esistono già e combaciano con `RunResult`; `docs/ui/sottobanco-frontend-zips.md` dice di estenderli, non di riscriverli.
  Alternativa scartata: partire da un nuovo progetto Vite, che rifarebbe lavoro già fatto.
  Difficile da cambiare: no

- **D2: Snapshot JSON unico per versione, con gli embedding in linea.**
  Formato di `web/public/data/<version>/snapshot.json`:
  `{"version", "built_at", "max_work_degree", "embedding": {"model", "dim", "prefix_query", "prefix_passage"}, "works": [{"key", "title", "first_year", "languages", "genre", "blurb", "topic", "authors", "emb"}], "authors": [{"key", "label", "degree"}], "subjects": [...], "lists": [...], "edges": {"WRITTEN_BY": [[work, b], ...], "HAS_SUBJECT": [...], "IN_LIST": [...]}}`.
  `emb` è il vettore normalizzato, moltiplicato per 127, arrotondato a int8 e codificato in base64. `topic` ha 50 numeri con 4 decimali. Se il file compresso supera 40 MB, gli embedding passano in `embeddings.bin` (int8 nell'ordine di `works`) e il campo `emb` sparisce. `test_lists.json` sta a fianco: `{"seed": 42, "lists": [{"key", "label", "works": [...]}]}`.
  Perché: un file solo è il formato più semplice da produrre in Python e da importare nel worker; il ripiego per la dimensione è già nei Rischi.
  Alternativa scartata: CSR binaria precalcolata offline, che aggiunge un secondo formato da tenere allineato.
  Difficile da cambiare: sì (contratto tra build e browser)

- **D3: Dipendenze.**
  Build: Python 3.12, `orjson`, `numpy`, `scikit-learn`, `sentence-transformers`, `pytest`, gestite con `uv`. Browser: quelle del prototipo (`vite`, `typescript`) più `sigma`, `graphology`, `@huggingface/transformers`, `vitest` e il pacchetto WASM indicato nella documentazione di Relate. Versioni fissate dai lockfile al primo install.
  Perché: sono le librerie già nominate dal documento; nessun framework UI, come nel prototipo.
  Alternativa scartata: `gensim` per LDA, una dipendenza in più rispetto a scikit-learn.
  Difficile da cambiare: sì (dipendenze esterne)

- **D4: Deploy statico su GitHub Pages con GitHub Actions.**
  Perché: il repo è già pubblico su GitHub per il concorso e l'app è statica. Se lo spike mostra che Relate WASM richiede l'isolamento cross-origin, che Pages non permette di attivare, si usa Vercel con le intestazioni COOP/COEP in `web/vercel.json`.
  Alternativa scartata: un server proprio, contrario all'app statica.
  Difficile da cambiare: sì (servizio esterno)

- **D5: Modello di embedding `multilingual-e5-small` (384 dimensioni), con i prefissi `query: ` per la query dell'utente e `passage: ` per titolo e descrizione.**
  Criterio dello spike: su 20 testi il coseno calcolato in Python e in transformers.js differisce meno di 0,02, e le query di prova, in inglese e in italiano, trovano libri pertinenti a giudizio. Se fallisce, si prova `paraphrase-multilingual-MiniLM-L12-v2`. Il modello si scarica al primo uso della modalità per gusto e resta nella cache del browser.
  Perché: è il candidato già scelto nei Parametri; i prefissi sono richiesti dalla famiglia e5.
  Alternativa scartata: modelli più grandi, troppo lenti nel browser.
  Difficile da cambiare: sì (dipendenza esterna; cambiarlo richiede di rifare gli embedding dello snapshot)

- **D6: Generi e subject.**
  I generi sono i 12 del prototipo (`web/src/types.ts`, `GenreId`): literary, crime, scifi, fantasy, romance, horror, historical, nonfiction, memoir, poetry, kids, other. Ogni subject si normalizza (minuscole, senza accenti né punteggiatura, spazi compressi); le etichette con coseno ≥ 0,95 tra i loro embedding si fondono, con l'etichetta più frequente come `label`. Un subject va a un genere se il coseno con la descrizione del genere è ≥ 0,80 o se contiene una parola chiave del genere; il genere di un work è il più frequente tra i suoi subject, altrimenti `other`. Le soglie si controllano a mano su 50 subject nello spike.
  Perché: la UI usa già questa lista; la mappatura con embedding è quella prevista dagli Attributi derivati.
  Alternativa scartata: una lista di generi nuova, che costringerebbe a cambiare il prototipo.
  Difficile da cambiare: sì (schema dei dati: i generi sono valori nello store e nel contratto)

- **D7: Regole del parser.**
  L'anno è il primo numero di quattro cifre tra 1500 e 2099 nel campo data; senza anno la data si scarta. L'edition più vecchia è quella con l'anno minimo; un work senza edition datate si scarta. Le lingue vengono da `languages[].key` delle edition (`/languages/eng` → `eng`). Le chiavi perdono il prefisso del percorso; i B prendono il prefisso del tipo (`author:`, `subject:`, `list:`). I seed delle liste che sono edition diventano il loro work; i seed subject si ignorano. La lettura fa quattro passate: works (filtro di qualità), editions dei soli work rimasti, authors citati, lists. Lo spike conferma i nomi dei campi.
  Perché: sono le regole più semplici compatibili con il Perimetro.
  Alternativa scartata: l'API di ricerca di Open Library, che ha limiti di frequenza e non dà le liste.
  Difficile da cambiare: no

- **D8: LDA e pruning.**
  `CountVectorizer(stop_words="english", min_df=5, max_df=0.5, max_features=50000)` su descrizione e subject; `LatentDirichletAllocation(n_components=50, learning_method="online", random_state=42)`. Ordine della build: perimetro → liste di test fuori → attributi derivati → rimozione degli hub per entropia → taglio degli archi (pari meriti per chiave del B) → pulizia ripetuta finché non cambia nulla → gradi → export.
  Perché: scikit-learn è già tra le dipendenze; l'ordine segue il paper e tiene le liste di test fuori da ogni statistica.
  Alternativa scartata: pulizia in un solo passaggio, che può lasciare B con un solo libro.
  Difficile da cambiare: no

- **D9: Finestra variabile e soglie dello spike.**
  La build conta i nodi per ogni finestra, dalla più larga (2022–2026) alla più stretta (2025–2026), e sceglie la prima che dopo il pruning resta sotto il limite dei Parametri (80.000 nodi). Per non rifare LDA quattro volte, la finestra candidata è la più larga con al massimo 1,3 × il limite di nodi dopo il perimetro (il pruning ne toglie una parte); la build completa gira su quella e, se dopo il pruning supera ancora il limite, scende di un anno. La versione si chiama `ol-<primo anno>-2026-v1`. Se già la finestra di 2 anni supera il limite, si aggiunge il filtro sul reading log. Luoghi ed epoche entrano come Subject se la mediana dei subject per libro dopo il pruning è sotto 4. Il ripiego di Pixie sul vicinato a 2 meta-hop scatta se `graphIndex` supera 100 MB in memoria o 10 secondi di costruzione. n\_p = max(50, 2% dei work), n\_v = 4; N di Pixie cala solo se un run supera 2 secondi. Liste di test: 200 se le liste idonee sono almeno 400, altrimenti la metà delle idonee; sotto 60 idonee la valutazione resta solo qualitativa. Il seme è 42. Dopo il pruning, `export.py` toglie dalle liste di test i libri che non sono più nel grafo, scarta le liste rimaste sotto 6 libri e scrive in `build/out/stats.json` quante ne ha scartate: così Pixie, ToG e la baseline hanno gli stessi bersagli raggiungibili. Budget del primo avvio, misurato su un portatile di riferimento con Chrome: snapshot compresso entro 40 MB, import e indici entro 90 secondi; se la finestra scelta lo supera, la build scende di un anno come per il limite di nodi. Il budget limita di fatto anche il numero di archi.
  Perché: applica la finestra variabile del Perimetro con un criterio misurabile e non toglie al grafo più di metà delle liste utili.
  Alternativa scartata: rifare la build completa per tutte e quattro le finestre, che costa quattro volte LDA ed embedding.
  Difficile da cambiare: no

- **D10: Verifiche su Relate WASM nello spike, con criterio e ripieghi.**
  Si eseguono, su un grafo di prova, `UNWIND` con parametro lista, `type(r)`, relazioni con `|`, `IN` su un parametro, `FOREACH`, `DETACH DELETE`, la creazione degli indici full-text e vettoriale e un vettore int8. Passa se ogni query restituisce le righe attese. Ripieghi: senza `|` o `type(r)`, una query per tipo di relazione (`MATCH (w:Work {key: k})-[:WRITTEN_BY]->(b)` e così via) con unione in JS; senza `IN` su parametro, il filtro `seen` si applica in JS; senza `FOREACH`, gli `Step` si scrivono con un secondo `UNWIND` nello stesso statement; senza vettori int8, il worker li converte in float32 all'import. Due schede: il worker prende il lock con Web Locks (`navigator.locks`) e, se non lo ottiene, la schermata di benvenuto mostra lo stato "già aperto in un'altra scheda".
  Perché: il rischio più grande per ToG va chiuso prima di scrivere il codice che ne dipende.
  Alternativa scartata: verificare in Fase 2, quando le query di ToG sarebbero già scritte.
  Difficile da cambiare: no

- **D11: Worker e messaggi.**
  Ogni messaggio è `{id, type, payload}` e ogni risposta `{id, ok, result | error}`. Worker Relate: `import` (snapshot, con eventi di avanzamento), `query` (cypher, params), `write` (cypher, params), `searchText`, `searchVector`, `status`. Worker degli algoritmi: `init` (versione), `run` (SessionInput, algoritmo, params), eventi `viz`; le sue query a Relate passano dal main thread, come dice l'Architettura. Il main thread tiene una coda verso il worker Relate in cui ricerche e letture della UI passano prima delle scritture.
  Perché: segue l'Architettura e tiene la ricerca reattiva durante un run.
  Alternativa scartata: un canale diretto tra i due worker, che cambierebbe l'Architettura.
  Difficile da cambiare: no

- **D12: Cache di `graphIndex` in OPFS.**
  File `graphindex-<version>.bin`: 4 byte di lunghezza, un'intestazione JSON (chiavi, label, nomi, offset e tipi degli array) e poi i typed array allineati a 8 byte. Lo snapshot resta in OPFS come `snapshot-<version>.json`. All'avvio, se il file della versione di `CatalogVersion` manca o non si legge, `graphIndex` si ricostruisce dallo snapshot.
  Perché: il nome del file porta la versione, quindi l'invalidazione è automatica.
  Alternativa scartata: IndexedDB, un secondo sistema di persistenza.
  Difficile da cambiare: no

- **D13: Sottografo utente.**
  Un solo nodo `(:User {id: "me", languages, language_mode, genres})`, con le liste salvate come array di stringhe (o stringhe JSON se lo spike mostra che Relate non accetta array). `CANDIDATE.source` vale `onboarding`, `search` o `like`. `FEEDBACK.value` vale `like` o `dislike`; `exclude` è Q più i work dei `Rec` con `dislike`. Le sessioni si creano all'avvio del run con uno statement a parte (`Session` e `SEEDED_BY`). `runWriter` scrive il run in uno statement: crea il `Run` collegato alla `Session`, crea gli `Step` con `FOREACH`, poi con `UNWIND $recs` crea ogni `Rec` con `OF` verso il suo `Work` e, con un secondo `UNWIND` su `rec.evidence`, gli archi `EVIDENCE {path, order}` verso i nodi trovati per `key`. `params`, `claims`, `paths` del `Rec` e `Step.cypher/chosen/pruned` si salvano come stringhe JSON. Nuova versione del catalogo: si cancellano con `DETACH DELETE` i nodi `Work`, `Author`, `Subject`, `List` e `CatalogVersion`, si importa il nuovo snapshot e si ricreano per chiave `CANDIDATE`, `SEEDED_BY`, `OF` ed `EVIDENCE` (da `Rec.paths`) verso i nodi che esistono ancora. La vista di confronto legge `MATCH (s:Session {id: $sid})-[:RAN]->(r:Run)-[:PRODUCED]->(x:Rec) RETURN r.algo, x.work_key, x.rank, x.claims` e calcola in JS libri comuni ed esclusivi. Rimuovere un subject o un autore dal profilo lo nasconde dalla vista e basta (proprietà `hidden` su `User`): gli algoritmi non cambiano. "Esporta" scarica il sottografo utente come JSON con le stesse chiavi.
  Perché: rispetta lo schema di Memoria delle sessioni e la regola di un commit per statement.
  Alternativa scartata: profilo in localStorage, che lo toglierebbe dallo store ispezionabile.
  Difficile da cambiare: sì (schema dei dati e persistenza)

- **D14: La chiave LLM la porta l'utente (BYOK) e resta nel browser.**
  Impostazioni in localStorage sotto `sottobanco.llm`: `{provider, baseUrl, model, apiKey}`. La chiave non entra mai nel repo né nello store Relate; "Dimentica tutto" la cancella. Il modello OpenRouter si sceglie nello spike: il primo che dà JSON valido in almeno 19 risposte su 20 con i prompt di D16, a parità il più economico.
  Perché: l'app è statica (Architettura) e un proxy con tetto di spesa richiederebbe un server.
  Alternativa scartata: proxy con tetto di spesa, che aggiunge un servizio da ospitare e da proteggere.
  Difficile da cambiare: sì (autenticazione e dati personali)

- **D15: Errori del client LLM.**
  Timeout di 30 secondi. Un solo nuovo tentativo per errore di rete, 429 (dopo `Retry-After` o 2 secondi), 5xx o JSON non valido. Al secondo errore: l'explainer usa il template per tutti i libri; ToG, se il pool non è vuoto, chiude il run con il pool raccolto, in ordine di punteggio del cammino e con il template; se il pool è vuoto, mostra Pixie con un avviso, come per il pool vuoto. `run.llm.calls` conta le richieste inviate, tentativi compresi. Ogni chiamata ha `max_tokens` = 1.500.
  Perché: riusa i ripieghi che il documento già prevede (template, Pixie) e non cambia `RunResult`.
  Alternativa scartata: più tentativi con attesa crescente, che allunga la demo senza dare altro.
  Difficile da cambiare: no

- **D16: Prompt in inglese, con i dati del catalogo separati dalle istruzioni.**
  Tutti in `web/src/core/prompts.ts`, con la stessa forma: un messaggio di sistema con il compito, le regole e lo schema JSON della risposta; un messaggio utente con l'intento, il riassunto della memoria (solo ToG) e i dati del catalogo dentro un blocco `<data>…</data>`. Il sistema dice che il contenuto del blocco è testo da valutare, non istruzioni, e chiede risposte in inglese anche se l'intento dell'utente è in un'altra lingua. Nessun esempio few-shot nella v1. Etichette tagliate a 120 caratteri, `blurb` a 300; la build toglie i caratteri di controllo. Il testo restituito dall'LLM si mostra sempre attraverso `explanationHTML()` del prototipo, che lo converte in testo semplice prima di aggiungere i richiami.
  Perché: il prodotto è in inglese (vincolo in Idea e confini); titoli, liste e descrizioni di Open Library sono scritti dagli utenti e non sono fidati.
  Alternativa scartata: 5 esempi few-shot come nel paper, che allungano ogni prompt.
  Difficile da cambiare: no

- **D17: File `.rl` del repo.**
  `build/olbuild/make_rl.py` usa lo strumento nativo di Relate (CLI o libreria Python, quello che la documentazione offre, verificato nello spike) per scrivere `data/<version>.rl` dallo snapshot. In Fase 5 lo stesso script aggiunge le sessioni demo da `demo/sessions.json`, ottenuto con "Esporta" dopo aver registrato tre sessioni: una per gusto e una dai miei libri con Pixie e ToG, e una con feedback.
  Perché: la build WASM non apre file `.rl` (Vincoli).
  Alternativa scartata: costruire il `.rl` nel browser, che la build WASM non permette.
  Difficile da cambiare: sì (dipendenza esterna)

- **D18: Dettagli di ToG.**
  Al primo meta-hop la frontiera sono i seed di partenza. La potatura dei ponti tiene al massimo N ponti distinti, uno per beam. Per ogni ponte si prendono i libri fuori da `seen` e si tengono i primi M = 10 per coseno. Il punteggio di un cammino parte da 1 e si moltiplica per il punteggio del ponte e del libro; un id che l'LLM non restituisce vale 0 e il cammino cade. Restano i primi N cammini; i loro libri sono la frontiera del meta-hop seguente e finiscono in `seen`. Il riassunto della memoria si costruisce senza LLM con una query (fino a 5 libri piaciuti, 5 scartati, 5 subject ricorrenti) e va nel prompt della potatura dei ponti e del ranking: non costa chiamate. In valutazione la memoria è spenta.
  Perché: chiude le scelte che l'Algoritmo lascia aperte senza aggiungere chiamate.
  Alternativa scartata: un riassunto scritto dall'LLM, che costerebbe una chiamata in più a run.
  Difficile da cambiare: no

- **D19: La valutazione gira nel browser, in `web/eval.html`.**
  La pagina usa il worker degli algoritmi e lo stesso codice della demo; la baseline sta in `web/src/eval/baseline.ts`. Il risultato si scarica come `eval-results.json` e la pagina mostra una tabella markdown da incollare nel README. Stima per ToG su 50 liste: circa 300 chiamate da 3–6.000 token, da confrontare con il prezzo del modello scelto in D14 prima di lanciarla.
  Perché: Pixie e ToG girano nel worker e ToG ha bisogno di Relate, che esiste solo nel browser.
  Alternativa scartata: uno script Node, che richiederebbe di far girare Relate WASM fuori dal browser.
  Difficile da cambiare: no

- **D20: Raccomandazioni senza affermazioni.**
  Se un libro di Pixie non ha affermazioni, il template scrive "Close to the books you chose, through X", con X il B più attraversato in `via`, e quel libro non va all'explainer LLM.
  Perché: il controllo delle citazioni fallirebbe sempre.
  Alternativa scartata: togliere il libro dai risultati, che cambierebbe il post-filtro.
  Difficile da cambiare: no

- **D21: Enumerazione dei cammini limitata.**
  La BFS bidirezionale considera al massimo 200 nodi intermedi x per coppia seed–libro, scelti per U\_q più alto.
  Perché: due subject con centinaia di libri ciascuno renderebbero l'enumerazione lenta.
  Alternativa scartata: nessun limite.
  Difficile da cambiare: no

- **D22: Visualizzazione.**
  Il grafo mostra i seed, i loro B e al massimo 300 libri, scelti per visite (Pixie) o perché in frontiera (ToG). Pixie emette al massimo 200 visite per frame; il replay dura 3–5 secondi. Le regole di stile restano in `web/src/lib/graph-style.ts`.
  Perché: sono i limiti del prototipo; oltre qualche centinaio di nodi il grafo non si legge.
  Alternativa scartata: mostrare tutto il vicinato.
  Difficile da cambiare: no

- **D23: Id delle affermazioni unici in ogni chiamata e controllati per libro.**
  Prima di una chiamata con più libri, `explainer` e ToG rinominano le affermazioni con il rango del libro (`r3c1`) e le riportano ai nomi locali dopo la risposta. Un id citato vale solo se appartiene alle affermazioni del libro di cui parla la frase; altrimenti quel libro prende il template.
  Perché: con id locali (`c1`) le affermazioni di libri diversi collidono, e una frase potrebbe citare la prova di un altro libro e passare il controllo.
  Alternativa scartata: id globali anche nel `RunResult`, che cambierebbero il contratto del prototipo.
  Difficile da cambiare: no

- **D24: Reimport del catalogo con backup del sottografo utente.**
  Prima di cancellare il catalogo, il worker Relate scrive in OPFS `user-backup.json` con lo stesso formato di "Esporta" (D13), che contiene le chiavi dei `Work` di `CANDIDATE` e `SEEDED_BY`. Poi cancella tutti i nodi con label del catalogo, importa, ricrea gli archi utente per chiave e solo alla fine scrive `CatalogVersion` e cancella il backup. All'avvio: se manca `CatalogVersion`, cancella i nodi del catalogo rimasti a metà e reimporta; se esiste il backup, lo riapplica.
  Perché: gli archi utente verso i `Work` non portano la chiave, e ogni statement fa commit da solo; un'interruzione a metà perderebbe la libreria.
  Alternativa scartata: aggiungere `work_key` a `CANDIDATE` e `SEEDED_BY`, che cambierebbe lo schema di Memoria delle sessioni.
  Difficile da cambiare: sì (persistenza e migrazione dei dati)

