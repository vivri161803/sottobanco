<p align="center">
  <img src="docs/media/sottobanco-logo-paper.png" alt="Sottobanco logo" width="360">
</p>

# Sottobanco

Recent books picked for you. Pixie runs entirely on your device; ToG and LLM explanations are optional and send data only to the service you choose.

Sottobanco is a book recommender for books published from 2022 to 2026, built on a graph made from the [Open Library](https://openlibrary.org/developers/dumps) dumps. The graph, the database and the algorithms all run in the browser, on [Relate](https://relatedb.ai) compiled to WebAssembly. Two algorithm families work on the same graph and the same starting books, so they can be compared side by side:

- **Pixie**: a random walk with restart, after the Pinterest [Pixie paper](https://arxiv.org/abs/1711.07601). It needs no LLM and runs entirely in a web worker.
- **ToG**: an agent in the style of [Think-on-Graph](https://arxiv.org/abs/2307.07697). An LLM explores the graph with Cypher queries, using a beam search of 3 paths over 2 hops.

Every recommendation comes with the graph paths that justify it. Explanations cite those paths, and a check drops any citation that does not match a real path.

<p align="center">
  <a href="https://vivri161803.github.io/sottobanco/"><img src="https://img.shields.io/badge/Live%20demo-Open%20Sottobanco-2ea44f?style=for-the-badge" alt="Live demo: open Sottobanco"></a>
  <a href="https://youtu.be/yN-mhc63Yyk"><img src="https://img.shields.io/badge/Video-Watch%20the%20demo-c4302b?style=for-the-badge&logo=youtube&logoColor=white" alt="Video: watch the demo on YouTube"></a>
</p>

<p align="center">Chrome only, see <a href="#browser-support">Browser support</a>.</p>

## Why

Recommender systems collect a lot of private information about the people who use them: what they read, what they like, what they skip. AI agents with memory collect even more. Today, though, recommendation and retrieval are much closer than they used to be: a graph, a vector index and a small model are enough to suggest something worth reading. So a recommender with current data can run inside the browser, keep the user's data in the browser's own storage and keep working offline. Sottobanco is built on this idea. After the catalogue is downloaded on first launch, your library, your likes and your history never leave your device. Pixie calls no server at all, and the LLM features can run on localhost with Ollama or a similar service, so no request goes to an outside provider (see [Privacy and local mode](#privacy-and-local-mode)).

## Try it

**1. In the browser.** Open the [live demo](https://vivri161803.github.io/sottobanco/) in Chrome on a desktop. The first launch imports the catalogue into Relate in a few seconds. Pick three books you like, or describe your taste in a sentence, and run Pixie: it needs no account and no API key. To try ToG and the LLM explanations, add an [OpenRouter](https://openrouter.ai) key or a local [Ollama](#privacy-and-local-mode) endpoint in Settings.

Without a key you can still see ToG at work: in History, or in your Profile, press **Load demo sessions** to load 8 sessions recorded by the authors, 5 of them with a ToG run. Open a run to replay its recommendations, its graph paths and the bookseller's notebook with each hop. **Import my data** in the Profile brings in a file saved with "Export my data", from this or another computer. **Explore the graph**, in the menu, runs read-only Cypher queries on the Relate store in your browser, with the queries of [Exploring the demo store](#exploring-the-demo-store) ready to try.

**2. On your machine.** With Node.js 22 and Chrome:

```sh
git clone https://github.com/vivri161803/sottobanco.git
cd sottobanco/web && npm ci
npm run dev       # then open http://localhost:5173/relate-hackaton/ in Chrome
```

**3. Inspect the Relate store.** `data/ol-2022-2026-v1.rl.gz` is a native Relate database with the catalogue and 8 recorded demo sessions. Unzip it and query it with the Python client:

```sh
gunzip -k data/ol-2022-2026-v1.rl.gz
pip install relate-db==1.3.0
python -c 'import relate; c = relate.connect("data/ol-2022-2026-v1.rl"); print(c.execute("MATCH (n) RETURN labels(n)[0] AS label, count(*) AS n ORDER BY n DESC").fetchall())'
```

More queries to explore it are in [Exploring the demo store](#exploring-the-demo-store).

## How it uses Relate

**Mode: directory**, with a single-file copy for inspection.

- **Directory, in the app.** The app opens one durable store, `opfs://books`, with [`@relate/relate-wasm`](https://www.npmjs.com/package/@relate/relate-wasm) in a dedicated web worker (`web/src/workers/relate.worker.ts`). Relate keeps it as a directory in Chrome's Origin Private File System. It holds the catalogue graph and your own subgraph: library, sessions, runs, recommendations with their evidence paths, likes, and ToG's steps. Pixie, ToG, the search, the comparison and the ToG memory all read and write it with Cypher.
- **Single file, in the repo.** `data/ol-2022-2026-v1.rl.gz` is the same graph with 8 recorded demo sessions, written as a native `.rl` file by the build with `relate-db`.

**Why.** Sottobanco runs entirely in the browser and keeps your reading history on your device, so it needs a store that survives reloads without a server. An in-memory database would lose your history at every reload. The OPFS directory store is the durable option that Relate WASM offers. A browser store cannot be copied out of Chrome, so the repo also ships the `.rl` file: judges can open the graph and the demo sessions with the Python client without running the app.

## Storage

Everything the app knows lives in one Relate database inside the browser: the store `opfs://books`, kept in OPFS (the Origin Private File System). Only one dedicated web worker opens the store. The main thread and the algorithm worker reach it through that worker, and every read and write is a Cypher statement.

- **Catalogue.** On first launch the app downloads a JSON snapshot of the graph (gzip), imports it into `opfs://books` and builds a full-text index on titles and authors and a vector index on the book embeddings. A `CatalogVersion` node is written last. If it is missing at startup, the import did not finish and starts again.
- **Your data.** Library, sessions, runs, recommendations, the evidence behind them and your likes live in the same store, as a separate user subgraph (see [Graph model](#graph-model)). Each run is written in a single statement, so a run is either saved whole or not at all.
- **New catalogue versions.** A new version deletes the catalogue and imports it again. The user subgraph stays, and its links to books are recreated by key.
- **Persistence.** The app asks Chrome for persistent storage (`navigator.storage.persist()`), so OPFS is not cleared when the disk fills up. Settings shows whether Chrome granted it.
- **Control.** "Forget everything" deletes the user subgraph (`DETACH DELETE`) and the LLM settings. "Export" downloads your data as JSON.

The algorithm worker also keeps an in-memory adjacency index of the whole graph (`graphIndex`), cached in OPFS, which Pixie walks without a query per step.

The LLM settings (provider, endpoint, model and your API key) are kept in `localStorage`, never in the store, in the repo or in the `.rl` file.

## Graph model

One bipartite graph links books to the things that group them. Authors, subjects and lists are called **B** nodes. All relationships go from a `Work` to a B node. ToG reads their names and direction; Pixie treats them as undirected.

| Node | `key` | Properties |
| --- | --- | --- |
| `Work` | Open Library work key, e.g. `OL123W` | `title`, `first_year`, `languages`, `genre`, `blurb`, `authors`, embedding (int8) |
| `Author` | `author:OL9A` | `label`, `degree` |
| `Subject` | `subject:space_opera` (normalized) | `label`, `degree` |
| `List` | `list:OL77L` | `label`, `degree` |
| `CatalogVersion` | — | `version`, `built_at`, `max_work_degree` |

| Relationship | From → to | Meaning |
| --- | --- | --- |
| `WRITTEN_BY` | Work → Author | The author is among the authors of the work |
| `HAS_SUBJECT` | Work → Subject | The subject is among the subjects of the work |
| `IN_LIST` | Work → List | The book is in a list made by an Open Library user |

How the catalogue is built (offline, in Python):

1. **Scope.** A work enters if its earliest year falls in the window (2022–2026), and it has a description and at least 3 subjects. The build picks the widest window, from 2 to 5 years, that keeps the pruned graph under the size limit.
2. **Derived attributes.** Languages from the editions; one of 12 genres mapped from the subjects; a 50-topic LDA model, used only for pruning; a sentence embedding of title and description (`intfloat/multilingual-e5-small`), normalized and quantized to int8.
3. **Pruning, as in the Pixie paper.** B nodes with a single book are dropped. Then the 10% of subjects and lists with the highest topic entropy are cut (authors are never cut), and the leftovers are cleaned again.

The user subgraph sits next to the catalogue, in the same store. How the two connect:

```mermaid
graph LR
  subgraph Catalogue
    Work -- WRITTEN_BY --> Author
    Work -- HAS_SUBJECT --> Subject
    Work -- IN_LIST --> List
  end
  subgraph Your data
    User -- CANDIDATE --> Work
    User -- HAD --> Session
    Session -- SEEDED_BY --> Work
    Session -- RAN --> Run
    Run -- PRODUCED --> Rec
    Rec -- OF --> Work
    Rec -- EVIDENCE --> Author
    Rec -- EVIDENCE --> Subject
    Rec -- EVIDENCE --> List
    Run -- STEP --> Step
    User -- FEEDBACK --> Rec
  end
```

`EVIDENCE` also points to the `Work` nodes on a path. With their properties:

```
(:User)-[:CANDIDATE {source, at}]->(:Work)
(:User)-[:HAD]->(:Session {at, mode, query})-[:SEEDED_BY {rank, w}]->(:Work)
(:Session)-[:RAN]->(:Run {id, algo, graph_version, params, at, duration_ms})
(:Run)-[:PRODUCED]->(:Rec {rank, score, work_key, title, explanation, explanation_source, claims, paths})-[:OF]->(:Work)
(:Rec)-[:EVIDENCE {path, order}]->(node on the path)
(:Run)-[:STEP {i}]->(:Step {cypher, chosen, pruned})
(:User)-[:FEEDBACK {value, at}]->(:Rec)
```

- `CANDIDATE` is your library: the books you picked at onboarding and the ones you liked.
- A `Session` is one request; its `SEEDED_BY` books are the starting set Q, shared by Pixie and ToG.
- Each `Run` produces `Rec` nodes linked through `EVIDENCE` to every node on the paths that justify them. `Step` nodes keep the Cypher queries and choices of each ToG hop.
- From this subgraph, queries build the Pixie/ToG comparison, the profile (subjects and authors that recur in liked recommendations) and the memory that ToG reads at the start of a run (liked and dismissed books, recurring subjects, built with a query and no LLM).

## Getting started

The repo has two parts: `build/` (Python, the offline build of the catalogue) and `web/` (TypeScript and Vite, the app). The catalogue is already built and committed, so you only need the build to make a new one.

### App

Requirements: Node.js 22 and Chrome.

```sh
cd web
npm ci            # also copies the ONNX runtime into web/public/ort/
npm run dev       # http://localhost:5173/relate-hackaton/
```

- `npm test` runs the unit tests (Vitest).
- `npm run build` checks the types and builds the static site in `web/dist/`. Set `VITE_BASE` to change the base path; it defaults to `/relate-hackaton/`. The deploy workflow sets it to the repository name, so the live demo is served under `/sottobanco/`.
- `eval.html` is the evaluation page. It uses its own store (`opfs://books-eval`) with the evaluation graphs.
- Pushing to `main` builds the site and publishes it on GitHub Pages (`.github/workflows/pages.yml`).

### Build

Requirements: Python 3.12 and [uv](https://docs.astral.sh/uv/). The build reads the monthly Open Library dumps (works, editions, authors, lists and reading log, as `.txt.gz`) from a folder of your choice.

```sh
cd build
uv sync
uv run python -m olbuild.cli build --dumps dumps/ --out ../web/public/data --rl-out ../data
uv run pytest
```

`build` writes the snapshots for the app and the `.rl` file. To add the demo sessions to the `.rl` file, export them from the app ("Export") and run:

```sh
uv run python -m olbuild.cli rl --snapshot ../web/public/data/ol-2022-2026-v1/snapshot.json.gz --sessions ../demo/demo-session.json --rl-out ../data
```

## Where the data lives

- `web/public/data/current.json`: the catalogue version the app loads, with its counts.
- `web/public/data/ol-2022-2026-v1/snapshot.json.gz`: the demo graph that the browser imports.
- `web/public/data/ol-2022-2026-v1/eval.json.gz` and `eval-unpruned.json.gz`: the evaluation graphs, without the test lists, with and without the hub cut. Only `eval.html` reads them.
- `web/public/data/ol-2022-2026-v1/test_lists.json` and `stats.json`: the held-out lists and the build statistics.
- `data/ol-2022-2026-v1.rl.gz`: a native Relate database with the demo graph and 8 recorded demo sessions (8 Pixie runs, 5 ToG runs, 809 `EVIDENCE` links, 6 feedbacks), so the sessions can be inspected outside the browser. The browser build of Relate cannot open `.rl` files, so this file is written by the build with the Python client `relate-db`. To inspect it, unzip it and open it with `relate-db` (`relate.connect("ol-2022-2026-v1.rl")`) or the Relate CLI (`relate query --database ol-2022-2026-v1.rl < query.cypher`).

### Exploring the demo store

Each query below runs on the unzipped `data/ol-2022-2026-v1.rl`; all of them were checked against the file in the repo. With the Python client, pass a query to `conn.execute(...).fetchall()`.

The demo sessions, with the time each algorithm took (Pixie runs in tens of milliseconds, ToG in seconds):

```cypher
MATCH (:User)-[:HAD]->(s:Session)-[:RAN]->(r:Run)
RETURN s.at, s.mode, s.query, r.algo, r.duration_ms
ORDER BY s.at, r.algo
```

The graph paths behind each top Pixie recommendation, node by node:

```cypher
MATCH (r:Run {algo: 'pixie'})-[:PRODUCED]->(rec:Rec {rank: 1})-[e:EVIDENCE]->(n)
RETURN r.id, rec.title, e.path, e.order, labels(n)[0] AS kind, coalesce(n.title, n.label) AS node
ORDER BY r.id, e.path, e.order
```

Books that Pixie and ToG both recommended in the same session:

```cypher
MATCH (s:Session)-[:RAN]->(r:Run)-[:PRODUCED]->(:Rec)-[:OF]->(w:Work)
WITH s, w, collect(DISTINCT r.algo) AS algos
WHERE size(algos) = 2
RETURN s.at AS session, w.title
ORDER BY session
```

The Cypher queries ToG wrote at each hop:

```cypher
MATCH (r:Run {algo: 'tog'})-[st:STEP]->(step:Step)
RETURN r.id, st.i AS hop, step.cypher, step.chosen, step.pruned
ORDER BY r.id, hop
```

Your likes and dislikes, and which algorithm produced the book:

```cypher
MATCH (:User)-[f:FEEDBACK]->(rec:Rec)<-[:PRODUCED]-(r:Run)
RETURN rec.title, r.algo, f.value
ORDER BY f.at
```

The catalogue itself: books that share an author, subject or list with *Fourth Wing*:

```cypher
MATCH (a:Work)-[e1]->(b)<-[e2]-(c:Work)
WHERE a.title STARTS WITH 'Fourth Wing' AND c <> a
RETURN type(e1) AS via, coalesce(b.label, b.key) AS shared, c.title AS other
LIMIT 20
```

## Browser support

Sottobanco runs only on Chrome (desktop). It keeps the catalogue and a graph database inside the browser, using OPFS and Relate WASM, which the Relate documentation supports only on Chrome. Other browsers are not supported: they see a screen that says so, on every page of the app.

## Privacy and local mode

Pixie, the search and the template explanations work entirely on your device: they send nothing. Only the LLM features send data, and only to the endpoint you configure. The app tells you before the first call and lets you withdraw consent in Settings.

| Feature | What leaves the device | To |
| --- | --- | --- |
| Pixie with template explanations | Nothing | — |
| Search by title or author | Nothing | — |
| Search by taste | Nothing: your text is embedded on your device | — |
| LLM explanations for Pixie | Titles, authors and blurbs of the top results, your starting books and the graph claims | Your LLM endpoint |
| ToG | Your request or starting books, the candidate books with their blurbs, the graph paths and the memory summary of your past sessions | Your LLM endpoint |
| Embedding model download (first search by taste) | No user data; the service sees your IP address and the model request | Hugging Face |

**LLM endpoint.** The demo uses [OpenRouter](https://openrouter.ai) with your own API key (the demo model is `google/gemma-4-31b-it`). The key stays in your browser. You can also use any OpenAI-compatible URL, or Ollama for a model that runs on your computer.

**Local mode with Ollama.** With Ollama nothing leaves your computer. Ollama only answers browser requests from origins it trusts, so start it with the app's origin in `OLLAMA_ORIGINS`:

```sh
OLLAMA_ORIGINS="https://vivri161803.github.io,http://localhost:5173" ollama serve
ollama pull qwen2.5:7b-instruct
```

Then pick Ollama in Settings (endpoint `http://localhost:11434/v1`) and choose the model. Chrome asks for permission to access your local network the first time the app calls Ollama.

**Embedding model.** The search by taste embeds your text in the browser with `Xenova/multilingual-e5-small` (the browser build of `intfloat/multilingual-e5-small`, quantized to 8 bits), through transformers.js. The model is too big for the repo and for GitHub Pages, so the browser downloads it from Hugging Face the first time you search by taste and keeps it in its cache. The ONNX runtime is served by the app itself (`web/public/ort/`), not by a CDN. Your query is embedded on your device; it reaches your LLM endpoint only if you then run ToG, as the request in its prompt.

**Untrusted text.** Titles, descriptions and list names on Open Library are written by users. In the prompts they sit in a separate data block, every id the LLM returns is checked against the candidates, and the app shows catalogue text and LLM answers as plain text only.

## Measurements

Catalogue `ol-2022-2026-v1` (window 2022–2026): 10,452 books, 20,048 nodes and 55,176 edges after pruning.

| What | Measured |
| --- | --- |
| Snapshot download (`snapshot.json.gz`) | 6.0 MB |
| Native `.rl` file with the demo sessions (`.rl.gz`) | 24.6 MB |
| ONNX runtime for the embedding model | 27 MB |
| First launch, import and indexes (MacBook Pro M1 Pro, 16 GB, Chrome) | about 7 s |
| First launch, import and indexes (Intel i7-8665U, 2 cores, 6 GB, headless Chromium) | 12.7 s |
| Building `graphIndex` | 56 ms, about 9 MB of heap; cached in OPFS (1.4 MB) |
| One Pixie run (N = 100,000 steps, α = 0.5), measured in Node | 49 ms median, 84 ms max over 10 runs |

After the first launch, Pixie, the search by title or author and the template explanations work offline. The search by taste works offline too, once its model has been downloaded.

## Evaluation

The question is whether the graph adds anything to plain text similarity. The protocol is the link prediction of the Pixie paper, adapted to lists. The build sets aside 34 Open Library user lists as test lists: their `List` nodes and `IN_LIST` edges are removed from the evaluation graph, but their books stay. For each list, the first half of its books (in a fixed shuffled order) is the starting set Q, and the rest are the targets. Every method gets the same input, with no language or genre preferences.

- **Recall@10**: the share of targets in the top 10.
- **Hit rate@10**: the share of lists with at least one target in the top 10.
- **Valid citations**: the share of citations in the LLM explanations that match a real graph path.
- **Baseline**: the 10 books closest to the centroid of the embeddings of Q, with the same post-filter. No graph.

Results on all 34 test lists, with 95% confidence intervals:

| Method | Lists | Recall@10 | Hit rate@10 | Valid citations |
| --- | ---: | --- | --- | --- |
| Pixie | 34 | 0.406 [0.273, 0.549] | 0.706 [0.529, 0.853] | 0.582 [0.424, 0.732] |
| ToG | 34 | 0.156 [0.092, 0.226] | 0.559 [0.382, 0.735] | 0.667 [0.519, 0.806] |
| Baseline | 34 | 0.175 [0.103, 0.257] | 0.500 [0.353, 0.647] | — |
| Pixie without the hub cut | 34 | 0.415 [0.284, 0.554] | 0.735 [0.588, 0.882] | — |

- Pixie beats the text-only baseline on Recall@10, and the two intervals do not overlap: on this catalogue the graph helps.
- ToG and the baseline are within each other's intervals, so the table does not show an advantage for either.
- With and without the hub cut, Pixie scores about the same: here the pruning of the paper neither helps nor hurts.
- With 34 lists the intervals are wide. Only differences outside them should be read as real.

Why ToG does not beat the baseline: it explores 2 hops (seed → author, subject or list → book, twice) and keeps a beam of 3 paths at each hop, so it sees far fewer candidates than Pixie, whose random walks spread over a much wider part of the graph from the same seeds. When the targets sit outside those few paths, ToG cannot find them. Its strength is elsewhere: in this sample ToG's citations are valid more often than Pixie's, though the two intervals overlap; a likely reason is that the LLM explains paths it picked itself, hop by hop.

## Future work

- **Graph similarity.** A third family of algorithms: compare small graphs built around each book (for example with Weisfeiler-Lehman kernels). It was left out because it would use Relate mostly as a vector store and would take several days.
- **KGAT.** Recommendations learned with a knowledge-graph attention network. It needs interactions from many users and is transductive, while Sottobanco has a single user.
- **HippoRAG v2.** Personalized PageRank guided by an LLM. Pixie already covers most of it, and it needs a costly OpenIE graph.
- **ToG-3.** A richer multi-agent ToG, with an index built for each query.
- **Smaller variants considered and set aside:** ToG with one LLM call per path, as in the paper (15 calls instead of 5); 3 hops instead of 2; ToG on the unpruned graph; the edge-similarity cut of the Pixie paper; edge weights per B type in Pixie (for example authors above lists); embeddings instead of LDA in the pruning; a proxy with a spending cap, so that the demo works without your own key.
