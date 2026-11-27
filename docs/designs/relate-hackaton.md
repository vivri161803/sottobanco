# Relate Hackathon — Book recommender su grafo: documento di progetto

Nov 26, 2026 · @Carlo Bianchi

## Idea e confini

Un recommender di libri usciti nel 2025–2026 che gira interamente nel browser: grafo e profilo restano sul dispositivo. Pitch: "i libri migliori per te degli ultimi due anni, senza che nessuno sappia cosa leggi".

L'utente parte in uno di due modi: racconta cosa ha voglia di leggere, come a un libraio, oppure indica libri che gli sono già piaciuti. Da qui nasce l'insieme Q dei seed; poi lancia Pixie, ToG o entrambi e riceve raccomandazioni spiegate. Mentre l'algoritmo lavora vede sul grafo archi che si accendono, nodi che si scaldano e rami potati.

Il progetto confronta due famiglie sullo stesso grafo e sugli stessi seed: Pixie, una random walk che funziona senza LLM, e un agente in stile Think-on-Graph che ragiona con query Cypher. Le sessioni restano in Relate come grafo, così i due approcci si confrontano nel tempo.

**Questo documento è la fonte di verità del progetto.** Sostituisce il piano dell'hackathon, la specifica del grafo, la specifica di Pixie e quella dell'agente ToG. Dove dicevano cose diverse vale questo; le contraddizioni risolte stanno in Decisioni fissate.

**Vincoli**

- **Scadenza:** 11 dicembre 2026, 18:00 PST (03:00 del 12 dicembre in Italia). Circa 15 giorni di lavoro.
- **Un solo utente:** il grafo contiene solo libri e i nodi che li raggruppano. Niente collaborative filtering, niente modelli allenati sulle interazioni.
- **Relate nel browser:** la build WASM non apre file `.rl` e non legge Parquet. Lo store vive in OPFS, aperto da un solo worker dedicato, e si carica da uno snapshot JSON. Supporta ricerca vettoriale e full-text.
- **Browser:** Relate WASM è testato solo su Chrome; lo si dichiara nel README e nel video.
- **Concorso:** repo GitHub pubblico con topic `relate` e `relate-neo4j-hackathon`, README che spiega storage e modello del grafo, store persistente ispezionabile, video demo di 1–2 minuti.

[Regole dell'hackathon](https://relate.devpost.com) · [Dump Open Library](https://openlibrary.org/developers/dumps) · [Relate nel browser](https://relatedb.ai/docs/get-started/browser/) · [API WASM](https://relatedb.ai/docs/reference/api/wasm/)

## Decisioni fissate

I quattro documenti di partenza si contraddicevano in tredici punti, e due decisioni sono arrivate dopo (le ultime due righe). Questa tabella dice come sono stati chiusi tutti; il resto del documento li dà per acquisiti.

| Tema | Prima | Decisione |
| --- | --- | --- |
| LLM sopra Pixie | Pixie: solo WebLLM locale. Piano: tutto via OpenRouter | Un solo client OpenAI-compatibile per tutte le funzioni LLM: OpenRouter nella demo, endpoint configurabile verso WebLLM o Ollama. Su Pixie la spiegazione di default è il template; l'LLM si usa solo con la chiave e con un avviso in UI, perché i titoli dei seed escono dal dispositivo |
| Perimetro | Grafo: tutti i work 2025–2026. Piano: filtro di qualità e fino a 5 anni | Entrano i work 2025–2026 con descrizione e almeno 3 subject. Reading log e finestra fino a 5 anni solo se lo spike del giorno 1 mostra un grafo troppo povero. Il nome di versione segue la finestra |
| Lingua dello schema | Specifiche in italiano (Libro, SCRITTO\_DA), piano in inglese (Work) | Tutto in inglese: label, relazioni, proprietà, codice. I giudici ispezionano lo store e leggono il README in inglese. La UI resta in italiano |
| Output degli algoritmi | Pixie: cammini e affermazioni con id. ToG: spiegazione libera | Un solo contratto di output (`RunResult`) per entrambi, con cammini, affermazioni, controllo delle citazioni e template di ripiego |
| Grafo letto da Pixie | Pixie: CSR di tutto il grafo. Piano: vicinato dei seed letto da Relate | CSR di tutto il grafo potato, costruita una volta per versione e salvata in OPFS. Con qualche decina di migliaia di nodi pesa pochi MB, e la walk con restart esce dal vicinato. Ripiego, se il grafo risulta grande: vicinato a 2 meta-hop dai seed |
| Spiegazione di Pixie | Piano: "i percorsi più visitati" | Cammini minimi seed–libro pesati dall'uso della walk, come nella specifica di Pixie |
| Passo di ToG | Piano: l'LLM sceglie relazioni ed entità, profondità 2–3 | Ponti (tipo di relazione + nodo B), D = 2 meta-hop, N = 3, come nella specifica di ToG |
| "Non mi piace" | Solo ToG lo metteva in `visti` | Un insieme di esclusioni comune: entrambi gli algoritmi lo tolgono dai risultati |
| Lingue e generi | Pixie: preferenze dell'utente. ToG: intento ricavato dai seed | Un profilo comune con lingue, generi e modalità lingua. ToG li mette nell'intento; il filtro *hard* sulla lingua vale per entrambi nel post-filtro comune |
| Luoghi ed epoche | Piano: nel grafo. Grafo: solo subject | Nella v1 solo il campo `subjects`. Luoghi ed epoche entrano come Subject con `kind` solo se lo spike mostra subject scarsi |
| Grado e etichetta dei B | ToG: `grado` solo su Autore e Subject, nome o etichetta | Ogni nodo B ha `label` e `degree`, calcolati nella build dopo il pruning |
| Valutazione | Pixie: metà lista come Q. Piano: leave-one-out | Un protocollo comune su liste tenute fuori dal grafo, Recall@10 per Pixie, ToG e una baseline senza grafo |
| Similarità tra grafi | Grafo: "se resta nel piano". Piano: scartata | Fuori dal progetto, anche dalla build offline (niente grafi per libro né WL). Resta nel README come lavoro futuro |
| Ricerca dei seed | Grafo: full-text sul titolo. Discussione del 26 nov: anche semantica | Due modalità di ingresso, a scelta dell'utente: per gusto (testo libero e ricerca semantica) e dai miei libri (Q indicato dall'utente). Cambiano solo seed e intento; gli algoritmi restano uguali |
| Embedding e LDA | Proposta: sostituire LDA con gli embedding anche nel pruning | LDA resta nel pruning, per tenere Pixie il più vicino possibile al paper. Gli embedding delle descrizioni servono a ricerca per gusto, pre-filtro di ToG, diversità dei risultati, baseline di valutazione e build |

## Architettura

Il lavoro pesante si fa una volta offline in Python; nel browser girano due worker e la UI, e solo le chiamate LLM escono dal dispositivo.

&#91;embedded content: architettura · build offline, due worker nel browser, LLM opzionale\]

Solo il worker Relate può tenere aperto lo store, quindi il main thread fa da ponte. Il worker degli algoritmi tiene `graphIndex` in memoria ed esegue Pixie, ToG, la pipeline comune e l'encoder delle query (transformers.js). Stack: app statica Vite in TypeScript, sigma.js per il grafo, Python per la build.

**Cosa esce dal dispositivo**

| Funzione | Cosa esce | Verso |
| --- | --- | --- |
| Pixie con template | Niente | — |
| Explainer LLM su Pixie | Vista ridotta dei top-k: titoli, autori, `blurb`, seed, affermazioni | Endpoint LLM configurato |
| ToG | Intento, titoli dei seed, cammini, candidati con `blurb` | Endpoint LLM configurato |
| Memoria dell'agente | Riassunto delle sessioni passate | Endpoint LLM configurato |
| Ricerca per gusto | Niente: la query si incorpora nel browser | — |

Nella demo l'endpoint è OpenRouter, e la UI lo dice prima della prima chiamata. Con WebLLM o Ollama la tabella si svuota: è la sezione "Privacy e modalità locale" del README.

## Il grafo

Un solo grafo bipartito tra libri e gruppi di libri, costruito offline dai dump di Open Library e potato come nel paper di Pixie, alimenta entrambi gli algoritmi. Il file distribuito non contiene dati utente.

### Sorgente

Servono quattro dump mensili, più un quinto solo se lo spike lo chiede. Quasi tutti sono TSV con cinque colonne (type, key, revision, last\_modified, JSON) e il record completo nella colonna JSON.

| Dump | Dimensione circa | Cosa ci prendiamo |
| --- | --- | --- |
| Works | 2,9 GB | Titolo, autori, subject, descrizione |
| Editions | 9,2 GB | Lingue e date di pubblicazione |
| Authors | 0,5 GB | Nomi degli autori |
| Lists | 30 MB | Liste create dagli utenti |
| Reading log | da verificare | Solo se serve il filtro "presente nel reading log" |

### Perimetro

1. **Anno.** Un work entra se la sua edition più vecchia cade nel 2025 o nel 2026. Le date sono testo libero: un parser estrae l'anno e scarta quelle illeggibili.
2. **Qualità.** Il work deve avere una descrizione e almeno 3 subject.
3. **Gruppi.** Autori, subject e liste entrano solo se toccano almeno un work del perimetro. Gli archi verso libri più vecchi si perdono, quindi una lista con un solo libro 2025–2026 sparisce.
4. **Liste di test.** Le liste scelte per la valutazione restano fuori dal grafo (vedi Valutazione).

Se lo spike conta troppi pochi work, si allarga la finestra fino a 5 anni e si valuta il reading log. Obiettivo: qualche decina di migliaia di nodi.

### Schema

Quattro tipi di nodo e tre relazioni, tutte da un `Work` verso un nodo che lo raggruppa. Autore, Subject e Lista si chiamano insieme **B**. ToG legge verso e nome delle relazioni; Pixie le tratta come non orientate.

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
- **Topic.** LDA a 50 topic su descrizione e subject. Il vettore di un B è la media dei vettori dei suoi libri. Serve solo al pruning, come nel paper di Pixie.
- **Embedding.** Un modello di sentence embedding piccolo e multilingue incorpora titolo e descrizione di ogni work; lo stesso modello gira nel browser per le query. Vettori normalizzati, quantizzati a int8 e codificati in base64 nello snapshot. Servono alla ricerca per gusto, al pre-filtro di ToG, alla diversità dei risultati, alla baseline di valutazione e, nella build, a normalizzare i subject e a mapparli sui generi.
- **Grado.** `degree` di ogni B e `max_work_degree` (la C di Pixie) si calcolano dopo il pruning.

### Pruning

Due tagli dal paper di Pixie, poi una pulizia. Nel paper potare migliora la qualità, non solo la velocità: l'F1 sale del 58% con δ = 0,91.

1. **Hub B per entropia.** Si calcola l'entropia del vettore di topic di ogni B e si rimuove il 10% con entropia più alta, con i suoi archi. Cadono soprattutto subject generici ("Fiction", "Accessible book") e liste molto miste.
2. **Archi per similarità.** Per ogni libro p si tengono i ⌈|E(p)|^δ⌉ archi verso i B con coseno(θ(p), θ(b)) più alto, con δ = 0,91. Top-k, non soglia: riproduce la riduzione del grado del paper.
3. **Pulizia.** Via i nodi rimasti senza archi e i B con un solo libro.

```latex
H(b) = -\sum_{k} \theta_k(b) \log \theta_k(b)
```

Il grafo potato è l'unico distribuito e l'unico che vedono Pixie e ToG.

### Build e consegna

1. **Build offline (Python):** dump → perimetro → attributi derivati ed embedding → pruning → gradi → export.
2. **Export:** uno snapshot JSON per il browser e un file `.rl` per il repo, con le sessioni demo registrate. Ogni build ha un nome di versione, per esempio `ol-2025-2026-v1`, che compare nell'output di ogni run.
3. **Primo avvio:** il browser scarica lo snapshot, lo importa in `opfs://books` dentro il worker Relate e crea l'indice full-text su titolo e autori e l'indice vettoriale sugli embedding. Da quel momento funziona offline.
4. **Aggiornamento:** una nuova versione sostituisce solo i nodi del catalogo. Il sottografo utente resta (vedi Memoria delle sessioni).

La ricerca per titolo e autore usa l'indice full-text, quella per gusto l'indice vettoriale con l'encoder nel browser (vedi Fondamenta comuni). Gli embedding int8 aggiungono circa mezzo KB per libro allo snapshot: la dimensione reale si misura dopo la build.

## Fondamenta comuni a Pixie e ToG

Pixie e ToG cambiano solo nel modo in cui trovano i candidati. Ingresso, esclusioni, post-filtro, prove, spiegazione, contratto di output, memoria e visualizzazione sono un solo codice: le differenze tra le due liste dipendono solo dall'algoritmo.

&#91;embedded content: pipeline di un run · un solo passo specifico dell'algoritmo\]

Ogni run attraversa la stessa pipeline; solo il riquadro Algoritmo ha due implementazioni.

### Moduli condivisi

| Modulo | Cosa fa | Pixie lo usa per | ToG lo usa per |
| --- | --- | --- | --- |
| `relate` | Unico worker che apre `opfs://books`; query Cypher e scritture batch con `UNWIND` | Leggere il grafo al primo avvio | Ricerca dei ponti e dei libri a ogni meta-hop |
| `graphIndex` | Grafo potato in memoria: CSR in typed array, mappe `key` ↔ indice, lingue come bitmask, genere, topic in `Float32Array`, label, embedding in Int8Array. Salvato in OPFS per versione | Walk e pesi degli archi | Coseno del pre-filtro, centroide, etichette nei prompt |
| `session` | Costruisce `SessionInput` (sotto) | Budget per seed e pesi | Intento, seed di partenza, `visti` |
| `postfilter` | Esclusioni, filtro *hard*, top-k, score normalizzato | Sì | Sì |
| `evidence` | Cammini di al massimo 4 archi e affermazioni | Cammini minimi pesati dalla walk | Cammini del beam |
| `pathText` | Scrive un cammino in linguaggio naturale: *Libro A —scritto da→ Autore X ←scritto da— Libro B* | Prompt dell'explainer | Prompt di ogni chiamata |
| `explainer` | Template e LLM con controllo delle citazioni | Spiegazione | Spiegazione nella chiamata finale |
| `llm` | Client OpenAI-compatibile, JSON mode, scarto degli id sconosciuti | Explainer opzionale | Tutte le chiamate |
| `runWriter` | Scrive un `RunResult` in Relate in un solo statement | Sì | Sì, più gli `Step` |
| `vizEvents` | Eventi per sigma.js | Visite campionate | Frontiera e potature |
| `eval` | Split delle liste e Recall@10 | Sì | Sì |
| `encoder` | Embedding della query nel browser con transformers.js, stesso modello della build; caricato al primo uso della modalità per gusto | Solo tramite i seed (modalità per gusto) | Vettore di riferimento del pre-filtro (modalità per gusto) |
| `mmr` | Selezione diversificata sugli embedding: scelta dei seed per gusto e diversità dei risultati | Top-k finali | Pool prima della chiamata finale |

### Due modalità di ingresso

A ogni sessione l'utente sceglie come costruire Q. Sono due casi d'uso diversi: nel primo chiede consiglio come a un libraio ("cosa mi consigli, oggi mi sento così, fai tu"); nel secondo vuole altri libri simili a quelli che conosce già. Le modalità cambiano solo i seed e l'intento: dal `SessionInput` in poi la pipeline è identica.

| Aspetto | Per gusto (`taste`) | Dai miei libri (`seeds`) |
| --- | --- | --- |
| Cosa fa l'utente | Scrive cosa ha voglia di leggere, anche in modo vago: "oggi mi sento triste, cosa leggo per sentirmi meno solo?" | Indica libri che gli sono già piaciuti, in ordine di preferenza |
| Come nasce Q | L'encoder nel browser incorpora il testo; l'indice vettoriale restituisce i 50 libri più vicini; `mmr` ne sceglie \|Q\| diversi tra loro | L'utente li sceglie dal pool dei candidati o con la ricerca full-text su titolo e autore |
| Ordine di Q | Quello della selezione MMR | Quello di preferenza dell'utente |
| Intento | Il testo dell'utente | Titoli dei seed, generi e lingue scelti |
| Controllo | L'utente vede i seed proposti e può toglierne prima di lanciare | L'utente decide tutto |
| Cold start | Risolto per natura: basta una frase | Servono almeno 3 libri noti |

La query non esce dal dispositivo: l'encoder gira nel browser con lo stesso modello usato nella build.

### Ingresso: SessionInput

Una sessione costruisce un solo `SessionInput` e lo passa identico a entrambi gli algoritmi.

- `mode`: `taste` (per gusto) o `seeds` (dai miei libri).
- `query` e `query_vector`: il testo dell'utente e il suo embedding, solo in modalità `taste`.
- `seeds`: Q ordinato, per preferenza in `seeds` e per selezione MMR in `taste`. |Q| = 5 di default, iperparametro tra 3 e 10. Ogni seed ha un peso lineare per posizione (formula sotto); con |Q| = 5: 0,33 · 0,27 · 0,20 · 0,13 · 0,07.
- `languages` e `language_mode`: una o più lingue, *soft* (solo peso) o *hard* (peso più filtro finale).
- `genres`: uno o più, sempre solo come peso o come contesto.
- `exclude`: Q più i libri con "non mi piace". ToG lo usa come `visti` iniziale, Pixie solo nel post-filtro.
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

1. Togli i libri in `exclude`. Per ToG è una rete di sicurezza, perché li ha già tenuti fuori come `visti`.
2. Solo in modalità *hard*: togli i libri senza un'edition in una lingua scelta. Gli algoritmi possono comunque passarci attraverso.
3. Scegli i k libri con diversità. Pixie passa i primi 3k per score a `mmr`. ToG ha già applicato `mmr` al pool prima della chiamata finale, quindi tiene l'ordine di quella chiamata.
4. Normalizza: score(p) = score grezzo / score grezzo del primo.

Pixie aggiunge prima una soglia sua (V\[p\] ≥ n\_v), descritta nella sua sezione.

`mmr` sceglie un libro alla volta: quello che massimizza lo score normalizzato meno la somiglianza con i libri già scelti, misurata sugli embedding. Evita dieci libri della stessa serie o dello stesso autore. Lo stesso modulo sceglie i seed nella modalità per gusto, con la somiglianza alla query al posto dello score.

```latex
\mathrm{MMR}(p) = \lambda \, \mathrm{score}(p) - (1 - \lambda) \max_{s \in S} \cos(e_p, e_s)
```

### Prove: cammini e affermazioni

Nessuna affermazione si basa sui soli contatori o sul giudizio dell'LLM: ognuna punta a un cammino reale nel grafo potato, lungo al massimo 4 archi.

| Cammino | `kind` | `hint` |
| --- | --- | --- |
| q – Author – p | `same_author` | stesso autore di A |
| q – Subject – p | `shared_subject` | condivide il subject S con A |
| q – List – p | `same_list` | è nella lista L insieme a A |
| q – B – x – B' – p | `indirect` | collegato a A tramite X |

La stessa funzione `claimsFromPath` genera le affermazioni per entrambi; cambia solo da dove arrivano i cammini. Pixie li cerca dopo la walk, ToG usa quelli che il beam ha già percorso. Per ogni libro si tengono al massimo 2 cammini, i più pesanti. Un seed che contribuisce senza cammini entro 4 archi resta tra i contributori ma senza affermazioni.

### Spiegazione

Le varianti partono dalle stesse affermazioni. Il template le mette in frase con regole fisse; l'LLM le racconta ma può citare solo quelle. Il template è anche il ripiego quando l'LLM non passa i controlli.

**Template, senza LLM.** Con due o più seed che contribuiscono: "Perché hai scelto A e B"; con uno: "Perché hai scelto A". Poi l'`hint` dell'affermazione con il cammino più pesante. Fedeltà 1 per costruzione: è il riferimento per misurare l'LLM.

**LLM.**

1. Input: la vista ridotta della raccomandazione, cioè titolo, autori, `blurb`, seed con share, `via` e `claims` con i loro id. Niente `params` né profilo completo.
2. Istruzione: una o due frasi in italiano, solo con le affermazioni fornite, ognuna chiusa dagli id che la sostengono, per esempio \[c1\].
3. Output: `{"text": "...", "cited": ["c1", "c2"]}`.
4. Controlli: ogni frase cita almeno un id e tutti gli id esistono. Se un controllo fallisce, per quel libro si mostra il template.

Pixie fa una sola chiamata per tutti i top-k, e solo se c'è la chiave. ToG non aggiunge chiamate: la sua chiamata finale sceglie i top-k e restituisce per ciascuno `text` e `cited`, con nel prompt le affermazioni di ogni candidato del pool.

**Fedeltà dell'LLM**, misurata uguale per i due algoritmi:

- *Citazioni valide:* quota di frasi con almeno un id esistente. Automatica.
- *Supporto:* quota di frasi in cui le affermazioni citate sostengono davvero ciò che la frase dice. A mano su un campione o con un modello NLI.

### Contratto di output: RunResult

Ogni run produce un solo oggetto JSON, che servono l'interfaccia, l'LLM, la visualizzazione e la memoria. Le parti specifiche dell'algoritmo stanno solo in `params` e `trace`.

```json
{
  "run": {
    "id": "run_20261205_01",
    "algo": "pixie",
    "graph_version": "ol-2025-2026-v1",
    "params": {"N": 100000, "alpha": 0.5, "n_p": 2000, "n_v": 4, "beta_lang": 0.25, "beta_genre": 0.25, "tau": 0.15, "k": 10, "rng_seed": 42},
    "started_at": "2026-12-05T10:00:00Z",
    "duration_ms": 840,
    "llm": {"used": false, "model": null, "calls": 0}
  },
  "profile": {
    "seeds": [{"id": "OL111W", "title": "Libro A", "rank": 1, "w": 0.33}],
    "languages": ["ita", "eng"],
    "language_mode": "soft",
    "genres": ["science_fiction"]
  },
  "recommendations": [
    {
      "rank": 1,
      "book": {"id": "OL999W", "title": "Libro P", "authors": ["Autore X"], "languages": ["eng"], "genre": "science_fiction", "blurb": "Prime righe della descrizione"},
      "score": 1.0,
      "raw_score": 412,
      "seeds": [{"id": "OL111W", "share": 0.55}],
      "via": [{"id": "author:OL9A", "type": "author", "label": "Autore X", "count": 120}],
      "paths": [{"id": "p1", "seed": "OL111W", "nodes": ["OL111W", "author:OL9A", "OL999W"], "weight": 120}],
      "claims": [{"id": "c1", "kind": "same_author", "seed": "OL111W", "via": "author:OL9A", "path": "p1", "hint": "stesso autore di Libro A"}],
      "explanation": {"source": "template", "text": "Perché hai scelto Libro A: stesso autore di Libro A.", "cited": ["c1"]}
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

Ogni `RunResult` porta `graph_version` e `params`. Pixie usa un generatore pseudocasuale con `rng_seed`; ToG usa temperatura 0 nel ranking. Lo stesso Q sulla stessa versione dà quindi lo stesso Pixie e un ToG il più stabile possibile.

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

ω\_genre funziona allo stesso modo con β\_genre. I pesi possibili sono solo quattro (1, β\_genre, β\_lang, β\_lang · β\_genre). Come nel paper, si sceglie il gruppo con probabilità proporzionale a peso × numero di archi, poi un arco a caso nel gruppo.

### Budget per seed

C è `max_work_degree`, il grado massimo tra i libri del grafo potato. Il fattore s\_q cresce meno che linearmente con il grado, così anche i seed con pochi archi ricevono passi.

```latex
s_q = |E(q)| \cdot \left(C - \log |E(q)|\right), \qquad N_q = N \cdot \frac{w_q \, s_q}{\sum_{r \in Q} w_r \, s_r}
```

### Walk di un seed q

1. Riparti da q e campiona la lunghezza L, in passi doppi, da una geometrica di parametro α. Il paper non specifica la distribuzione; la geometrica dà la Personalized PageRank.
2. Per ogni passo doppio: Work → B uniforme, B → Work p' con il peso sopra. Incrementa V\_q\[p'\] e la tripla T\[q, B, p'\].
3. Fermati quando i passi del seed arrivano a N\_q, oppure quando n\_p libri hanno V\_q ≥ n\_v (early stopping).

Con N = 100.000 le triple distinte sono al più N: la memoria non è un problema.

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
3. Il peso di un cammino è la somma di U\_q\[b\] sui suoi B: vince il cammino che la walk ha battuto di più. Si tengono i 2 più pesanti e si passano a `claimsFromPath`.

Lo stesso sottografo dei cammini è quello che la visualizzazione accende.

### Lavoro futuro

- Pesi per tipo di B (per esempio autore più di lista), applicati al passo Work → B.
- Pesi w\_q che tengano conto di qualcosa oltre all'ordine, come un voto dell'utente.

## Agente ToG

ToG è la famiglia agentica: un LLM esplora il grafo con una beam search, un passo Cypher alla volta, e restituisce raccomandazioni con il cammino che le giustifica. Fa D = 2 meta-hop con beam N = 3 e al massimo 5 chiamate LLM per run. Richiede la chiave OpenRouter; senza chiave l'app offre solo Pixie. È una demo: dove c'è una scelta vince la versione più semplice.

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

**Ingresso.** `SessionInput` e un vettore di riferimento: l'embedding della query in modalità per gusto, altrimenti il centroide degli embedding dei seed, letti da `graphIndex`. `visti` parte da `exclude`. Se |Q| > N, una prima chiamata LLM sceglie gli N seed da cui partire.

**Ogni meta-hop, quattro passi:**

1. **Ricerca dei ponti (Cypher).** Per tutta la frontiera, i nodi B di ogni libro con tipo di relazione, `label` e `degree`. Dopo il pruning sono pochi per libro.
2. **Potatura dei ponti (LLM).** Una chiamata per tutta la frontiera sceglie i ponti più promettenti con un punteggio. Vincolo di diversità: un ponte non può essere usato da due beam.
3. **Ricerca dei libri (Cypher + JS).** Per ogni ponte scelto, i libri collegati fuori da `visti`. Il coseno degli embedding con il vettore di riferimento si calcola su `graphIndex` e si tengono i primi M = 10 per ponte.
4. **Potatura dei libri (LLM).** Una chiamata valuta tutti i candidati e dice se il pool basta. Punteggio del cammino = punteggio precedente × ponte × libro; restano i primi N cammini su tutti i beam.

**Stop.** Dopo D meta-hop, o prima se la potatura dei libri risponde `sufficient: true`.

**Uscita.** Il pool contiene tutti i libri valutati, non solo le N code dei beam. Per ogni candidato del pool `claimsFromPath` genera le affermazioni dai suoi cammini. La funzione mmr riduce il pool a 2k candidati diversi tra loro; poi la chiamata finale sceglie i top-k e scrive per ciascuno la spiegazione citando quelle affermazioni. Se il pool è vuoto, la UI mostra i risultati di Pixie con un avviso.

I `Candidate` di ToG hanno `score` = punteggio del cammino migliore, `seedWeight[q]` = somma dei punteggi dei cammini da q, `via[b]` = cammini del pool che passano per b, `paths` = i cammini del beam. Ogni meta-hop emette `frontier` e `prune` e finisce in `trace` come `Step`.

### Query Cypher

Due query per meta-hop, mostrate nella UI accanto al passo che le ha generate. Gli embedding non passano da Relate: arrivano da `graphIndex`.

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

Con i default un run costa al massimo 2D + 1 = 5 chiamate LLM, più una se |Q| > N. ToG applicato alla lettera sulla stessa profondità, con una chiamata per cammino a ogni passo, ne costerebbe 2ND + D + 1 = 15. ToG-R, la variante che segue catene di relazioni, qui non porta niente: con tre relazioni le catene sono quasi sempre le stesse.

## Memoria delle sessioni

Le sessioni sono un sottografo dell'utente nello stesso store `opfs://books`, separato dal catalogo tramite le label. Ogni raccomandazione è un nodo collegato alle prove che la giustificano, ed entrambi gli algoritmi la scrivono con lo stesso `runWriter`.

```
(:User)-[:CANDIDATE {source, at}]->(:Work)                 // pool da cui scegliere Q
(:User)-[:HAD]->(:Session {at, mode, query})-[:SEEDED_BY {rank, w}]->(:Work)   // Q della sessione
(:Session)-[:RAN]->(:Run {id, algo, graph_version, params, at, duration_ms})
(:Run)-[:PRODUCED]->(:Rec {rank, score, work_key, title, explanation, explanation_source, claims})-[:OF]->(:Work)
(:Rec)-[:EVIDENCE {path, order}]->(nodo del cammino)
(:Run)-[:STEP {i}]->(:Step {cypher, chosen, pruned})       // solo ToG
(:User)-[:FEEDBACK {value, at}]->(:Rec)
```

**Ciclo dei seed**

1. All'onboarding l'utente cerca e sceglie i primi libri, che entrano nel pool dei candidati (serve alla modalità dai miei libri), poi indica lingue, modalità e generi.
2. A ogni sessione sceglie la modalità: per gusto scrive cosa ha voglia di leggere e conferma i seed proposti; dai miei libri sceglie Q dal pool. Pixie e ToG usano lo stesso Q.
3. Un "mi piace" su una raccomandazione aggiunge il libro al pool, senza toccare la sessione in corso. Un "non mi piace" mette il libro in `exclude` per le sessioni future, senza modificare pesi o seed.

**A cosa serve**

- **Confronto Pixie/ToG:** a parità di Q, una query mostra i libri in comune, quelli esclusivi di ciascun algoritmo e su quali `kind` di affermazione si appoggiano.
- **Profilo:** l'aggregazione delle prove delle raccomandazioni piaciute mostra subject e autori ricorrenti; l'utente può rimuoverli.
- **Memoria dell'agente:** all'avvio ToG legge un riassunto delle sessioni passate (libri piaciuti e scartati, subject ricorrenti). Passa da OpenRouter come il resto delle chiamate.
- **Controllo:** "Dimentica tutto" cancella il sottografo utente con `DETACH DELETE`; "Esporta" restituisce i dati in JSON.

**Dettagli tecnici**

- Nella build WASM ogni statement fa commit da solo: un run intero si scrive in un unico statement con `UNWIND`.
- I `Rec` copiano `work_key` e `title`, e gli archi utente verso i `Work` si ricreano per chiave dopo un aggiornamento del catalogo. Così la storia sopravvive anche se un libro esce dal catalogo.
- Nel repo va un file `.rl` con sessioni demo registrate, così i giudici ispezionano run, prove e feedback.

## Valutazione

Pixie e ToG si misurano con lo stesso protocollo: liste utente di Open Library tenute fuori dal grafo, metà dei libri come Q, Recall@10 sull'altra metà. È la link prediction del paper di Pixie adattata alle liste. La valutazione è in Fase 5 e si taglia per prima se il tempo stringe; resta la demo qualitativa.

1. **Scelta delle liste, prima della build.** Si estraggono a caso, con seme fisso, circa 200 liste con almeno 6 libri nel perimetro. Diventano liste di test: i loro nodi `List` e archi `IN_LIST` non entrano nel grafo, i libri sì.
2. **Split.** I libri di ogni lista si mescolano con seme fisso. La prima metà, al massimo |Q| libri, è Q nell'ordine estratto; il resto sono i bersagli.
3. **Run.** Lo stesso `SessionInput` va a Pixie, a ToG e alla baseline, senza preferenze di lingua o genere, così tutti i pesi valgono 1.
4. **Metriche.** Recall@10 (quota di bersagli nei top-10) e hit rate@10 (quota di liste con almeno un bersaglio nei top-10). Per l'LLM anche le due misure di fedeltà.
5. **Costi.** Pixie gira su tutte le liste; ToG su un sottoinsieme di circa 50, per il costo delle chiamate.

**Baseline senza grafo.** Raccomanda i k libri più vicini al centroide degli embedding di Q, con lo stesso post-filtro. Risponde alla domanda che un giudice farà: il grafo aggiunge qualcosa alla similarità testuale?

**Modalità per gusto.** Le liste misurano la modalità dai miei libri. Per quella per gusto si può usare il nome della lista come query e i suoi libri come bersagli. Vale solo per le liste con un nome descrittivo, quindi è un controllo qualitativo.

Lo script vive nel modulo `eval` e scrive i risultati nel README.

## Parametri

Tutti i parametri in un posto. Solo δ, la quota di hub, n\_p, n\_v, N e D del beam vengono dai paper; gli altri sono scelte nostre da tarare quando si conosce la dimensione del grafo potato.

| Ambito | Parametro | Significato | Valore iniziale | Origine |
| --- | --- | --- | --- | --- |
| Grafo | Finestra | Anni di prima pubblicazione | 2025–2026, fino a 5 anni | Nostra, decide lo spike |
| Grafo | Subject minimi | Filtro di qualità | 3 | Piano |
| Grafo | Topic LDA | Dimensione di θ | 50 | Nostra |
| Grafo | Hub rimossi | Quota di B con entropia più alta | 10% | Paper Pixie |
| Grafo | δ | Esponente del taglio degli archi | 0,91 | Paper Pixie |
| Comune | \|Q\| | Numero di seed | 5 (tra 3 e 10) | Nostra |
| Comune | w\_q | Peso di un seed | Lineare per posizione | Nostra |
| Comune | τ | Share minimo di un seed che contribuisce | 0,15 | Nostra |
| Comune | Cammini | Lunghezza massima e numero per libro | 4 archi, 2 | Nostra |
| Comune | k | Raccomandazioni mostrate | 10 | Nostra |
| Pixie | N | Passi totali | 100.000 | Il paper dice che bastano qualche centinaio di migliaia; il nostro grafo è molto più piccolo |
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

Cinque fasi in ordine di priorità: dati, Pixie con le fondamenta comuni, ToG, memoria, consegna. Le fondamenta comuni si scrivono con Pixie, così ToG le trova pronte.

&#91;embedded content: piano di lavoro · cinque fasi, 26 novembre – 11 dicembre\]

**Fase 1 — Dati e grafo**

- [ ] Spike: contare i work 2025–2026 con descrizione e almeno 3 subject; decidere finestra e reading log; scegliere il modello di embedding e provarlo in transformers.js
- [ ] Verificare sugli schemi JSON dove stanno lingue e date
- [ ] Parser di works, editions, authors, lists; filtro del perimetro; scelta delle liste di test
- [ ] Attributi derivati: lingue, lista dei generi e mappatura, LDA a 50 topic, embedding delle descrizioni
- [ ] Pruning, `degree`, `CatalogVersion`
- [ ] Export: snapshot JSON e file `.rl`

**Fase 2 — Browser, fondamenta comuni e Pixie**

- [ ] App Vite: worker Relate su `opfs://books`, import dello snapshot, indice full-text
- [ ] Verificare in Relate WASM le feature Cypher che servono a ToG
- [ ] `graphIndex` con cache in OPFS per versione
- [ ] `session`, `postfilter`, `evidence`, `pathText`, explainer a template, `RunResult`
- [ ] Onboarding e due modalità: per gusto (encoder nel browser, indice vettoriale, mmr) e dai miei libri (ricerca, pool, scelta di Q); lingue e generi
- [ ] Pixie nel worker algoritmi
- [ ] sigma.js: visite animate e cammini accesi
- [ ] Verifica: tutto il percorso Pixie funziona senza chiave

**Fase 3 — LLM e ToG**

- [ ] Client `llm`: OpenRouter, endpoint configurabile, chiave, controllo degli id
- [ ] Explainer LLM con controllo delle citazioni
- [ ] Loop ToG: ponti, potature, ranking finale con citazioni
- [ ] UI: frontiera, rami potati e query eseguite, passo per passo

**Fase 4 — Memoria e confronto**

- [ ] `runWriter`: un solo statement per run
- [ ] "Mi piace" e "non mi piace"
- [ ] Vista di confronto Pixie/ToG sugli stessi Q
- [ ] Profilo, "Dimentica tutto", "Esporta", memoria dell'agente

**Fase 5 — Consegna**

- [ ] File `.rl` con sessioni demo
- [ ] Valutazione, se c'è tempo: Recall@10 per Pixie, ToG e la baseline senza grafo
- [ ] README in inglese: storage, modello del grafo, setup, dove stanno i dati, "Privacy e modalità locale"
- [ ] Repo pubblico con i topic, video demo di 1–2 minuti, invio su Devpost

## Rischi, punti aperti, varianti scartate

### Rischi

| Rischio | Impatto | Mitigazione |
| --- | --- | --- |
| Le opere 2025–2026 hanno descrizioni e subject scarsi | Grafo povero, raccomandazioni deboli | Spike il giorno 1; se la copertura è bassa, finestra fino a 5 anni |
| Relate WASM non accetta `UNWIND`, `type(r)`, relazioni con `\|` o `IN` su un parametro | Le query di ToG non girano | Verifica il 29 novembre; ripiego: una query per tipo di relazione e filtro in JS |
| Il grafo potato è più grande del previsto | CSR pesante, primo avvio lento | Ripiego sul vicinato a 2 meta-hop dai seed; riscalare N, n\_p, n\_v |
| Chiave API in un'app statica | Costi o abuso della chiave | BYOK salvata nel browser, oppure proxy con tetto di spesa |
| Nella demo l'LLM gira in cloud | Lo slogan sulla privacy non vale per le funzioni con LLM | Dirlo in UI e nel README; Pixie con template resta locale; modalità locale documentata |
| Relate WASM testato solo su Chrome | Demo non apribile ovunque | Dichiararlo nel README e nel video |
| Quindici giorni per due algoritmi, memoria e visualizzazione | Consegna incompleta | Si taglia dal fondo del piano; la valutazione è la prima a cadere |
| Gli embedding gonfiano lo snapshot | Primo avvio lento | int8 in base64; se serve, file degli embedding separato e scaricato al primo uso |
| Encoder nel browser pesante o lento | Ricerca per gusto poco reattiva | Modello piccolo, scaricato al primo uso della modalità e tenuto in cache |
| Query in italiano su descrizioni in inglese | Ricerca per gusto debole | Modello multilingue; una decina di query di prova nello spike |

### Punti aperti

- [ ] Verificare sugli schemi JSON di Open Library dove stanno lingue e date (edition o work), prima di scrivere il parser.
- [ ] Lista dei generi e mappatura dai subject al genere, aiutandosi con gli embedding delle etichette.
- [ ] Normalizzazione dei subject: maiuscole, varianti, sinonimi, raggruppando le etichette vicine negli embedding.
- [ ] Dimensione del grafo dopo perimetro e pruning: decide finestra, reading log, N, n\_p, n\_v e M.
- [ ] Modello OpenRouter per ToG ed explainer: deve reggere JSON mode con risposte affidabili.
- [ ] Prompt di ToG, con o senza esempi few-shot (il paper ne usa 5).
- [ ] Chiave: BYOK nel browser o proxy con tetto di spesa.
- [ ] Modello di embedding: multilingue, disponibile in Python e in transformers.js, con dimensione e qualità accettabili.
- [ ] Soglia fissa sul coseno come alternativa al top-k nel taglio degli archi.

### Considerati e scartati

Per la demo vince la versione più semplice. Queste varianti restano possibili miglioramenti, e le prime vanno nel README come lavoro futuro.

| Variante | Cosa darebbe | Perché è fuori |
| --- | --- | --- |
| Similarità tra grafi per libro | Una terza famiglia di algoritmi | Usa Relate soprattutto come archivio vettoriale e costa 3–4 giorni |
| KGAT | Raccomandazioni apprese | Va allenato sulle interazioni di molti utenti ed è trasduttivo |
| HippoRAG v2 | PPR guidata da un LLM | Si riduce a PPR con seed scelti da un LLM, già coperta da Pixie, più un grafo OpenIE costoso |
| ToG-3 completo | Agenti più ricchi | Multi-agente, con un indice costruito per ogni query |
| Explainer solo WebLLM | Pixie locale anche con LLM | Integrazione lunga; il client unico con endpoint configurabile basta |
| Vicinato dei seed per Pixie | Meno memoria | La CSR intera è più semplice e non tronca la walk; resta come ripiego |
| ToG alla lettera, una chiamata per cammino | Fedeltà completa al paper | 15 chiamate contro 5 e punteggi non confrontabili tra beam |
| ToG-R, catene di relazioni | Meno chiamate | Con tre relazioni le catene sono quasi sempre identiche |
| Grafo intero per ToG | Più ponti | I subject generici tolti dal pruning sono ponti inutili; il potato tiene il confronto alla pari |
| D = 3 meta-hop | Libri più lontani | Costo più alto e libri meno pertinenti su due anni |
| Ponti di più tipi nello stesso passo, beam adattivo | Cammini più vari, più richiamo | Bastano il vincolo di diversità e il pool di tutti i candidati |
| Fallback sulla conoscenza dell'LLM | Risposta anche a pool vuoto | L'LLM inventerebbe libri fuori dal grafo; il ripiego è Pixie |
| Similarità vettoriale dentro Relate | Pre-filtro in una sola query | Il coseno su `graphIndex` basta |
| Embedding al posto di LDA nel pruning | Un solo modello nella build | Ci allontanerebbe dal paper di Pixie, che vogliamo seguire il più possibile |

### Fonti

- [Eksombatchai et al., Pixie, 2017](https://arxiv.org/abs/1711.07601)
- [Sun et al., Think-on-Graph, ICLR 2024](https://arxiv.org/abs/2307.07697)
- [ToG-3](https://arxiv.org/pdf/2509.21710)
- [Open Library, data dumps](https://openlibrary.org/developers/dumps)
- [Relate nel browser](https://relatedb.ai/docs/get-started/browser/) · [API WASM](https://relatedb.ai/docs/reference/api/wasm/)
- [Regole dell'hackathon](https://relate.devpost.com)
