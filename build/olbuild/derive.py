import base64
from collections import Counter
from collections.abc import Callable
from typing import Any

import numpy as np
from sklearn.decomposition import LatentDirichletAllocation
from sklearn.feature_extraction.text import CountVectorizer

from olbuild.genres import GENRES
from olbuild.parse import Work, normalize_label

Encoder = Callable[[list[str], str], np.ndarray]

QUERY_PREFIX = "query: "
PASSAGE_PREFIX = "passage: "
EMBEDDING_MODEL = "intfloat/multilingual-e5-small"
EMBEDDING_DIM = 384
EMBED_BATCH_SIZE = 256
INT8_SCALE = 127
GENRE_SIMILARITY_THRESHOLD = 0.80
SUBJECT_MERGE_THRESHOLD = 0.95
MERGE_BLOCK_SIZE = 512
LDA_TOPICS = 50
LDA_RANDOM_STATE = 42
PROD_VECTORIZER_PARAMS: dict[str, Any] = {
    "stop_words": "english",
    "min_df": 5,
    "max_df": 0.5,
    "max_features": 50000,
}
TEST_VECTORIZER_PARAMS: dict[str, Any] = {
    "stop_words": "english",
    "min_df": 1,
    "max_df": 1.0,
    "max_features": 50000,
}

GENRE_RANK: dict[str, int] = {genre.id: index for index, genre in enumerate(GENRES)}
DESCRIBED_GENRES = [genre for genre in GENRES if genre.description]
NORMALIZED_KEYWORDS: list[tuple[str, tuple[str, ...]]] = [
    (genre.id, tuple(normalize_label(keyword) for keyword in genre.keywords))
    for genre in GENRES
    if genre.keywords
]


def _normalize_rows(matrix: np.ndarray) -> np.ndarray:
    arr = np.asarray(matrix, dtype=np.float64)
    norms = np.linalg.norm(arr, axis=1, keepdims=True)
    safe_norms = np.where(norms > 0, norms, 1.0)
    return arr / safe_norms


def keyword_genre(label: str) -> str | None:
    normalized = normalize_label(label)
    if not normalized:
        return None
    padded = f" {normalized} "
    for genre_id, keywords in NORMALIZED_KEYWORDS:
        for keyword in keywords:
            if keyword and f" {keyword} " in padded:
                return genre_id
    return None


def subject_genres(labels: list[str], encode: Encoder | None) -> dict[str, str | None]:
    unique_labels = list(dict.fromkeys(labels))
    assigned: dict[str, str | None] = {label: keyword_genre(label) for label in unique_labels}
    unmatched = [label for label, genre in assigned.items() if genre is None]
    if encode is None or not unmatched:
        return assigned
    genre_vectors = _normalize_rows(encode([genre.description for genre in DESCRIBED_GENRES], QUERY_PREFIX))
    label_vectors = _normalize_rows(encode(unmatched, QUERY_PREFIX))
    similarities = label_vectors @ genre_vectors.T
    for index, label in enumerate(unmatched):
        row = similarities[index]
        best_index = int(np.argmax(row))
        if float(row[best_index]) >= GENRE_SIMILARITY_THRESHOLD:
            assigned[label] = DESCRIBED_GENRES[best_index].id
    return assigned


def work_genre(genres: list[str | None]) -> str:
    counts = Counter(genre for genre in genres if genre is not None and genre != "other")
    if not counts:
        return "other"
    return min(counts, key=lambda genre: (-counts[genre], GENRE_RANK.get(genre, len(GENRES))))


class _UnionFind:
    def __init__(self, size: int) -> None:
        self.parent = list(range(size))

    def find(self, index: int) -> int:
        while self.parent[index] != index:
            self.parent[index] = self.parent[self.parent[index]]
            index = self.parent[index]
        return index

    def union(self, first: int, second: int) -> None:
        root_a = self.find(first)
        root_b = self.find(second)
        if root_a != root_b:
            self.parent[root_b] = root_a


def merge_subjects(label_counts: dict[str, int], encode: Encoder | None) -> dict[str, tuple[str, str]]:
    by_norm: dict[str, list[str]] = {}
    for raw in label_counts:
        normalized = normalize_label(raw)
        if normalized:
            by_norm.setdefault(normalized, []).append(raw)
    if not by_norm:
        return {}
    norms = sorted(by_norm)
    uf = _UnionFind(len(norms))
    if encode is not None and len(norms) > 1:
        vectors = _normalize_rows(encode(norms, QUERY_PREFIX))
        count = len(norms)
        for start in range(0, count, MERGE_BLOCK_SIZE):
            end = min(start + MERGE_BLOCK_SIZE, count)
            block = vectors[start:end] @ vectors[start:].T
            rows, cols = np.where(block >= SUBJECT_MERGE_THRESHOLD)
            for r, c in zip(rows.tolist(), cols.tolist()):
                left = start + r
                right = start + c
                if right > left:
                    uf.union(left, right)
    components: dict[int, list[str]] = {}
    for index, normalized in enumerate(norms):
        components.setdefault(uf.find(index), []).extend(by_norm[normalized])
    merged: dict[str, tuple[str, str]] = {}
    for members in components.values():
        chosen = min(members, key=lambda raw: (-label_counts[raw], raw))
        key = f"subject:{normalize_label(chosen).replace(' ', '_')}"
        for raw in members:
            merged[raw] = (key, chosen)
    return merged


def passage_text(work: Work) -> str:
    return f"{work.title}. {work.description}"


def encode_int8_base64(vector: np.ndarray) -> str:
    unit = _normalize_rows(np.asarray(vector, dtype=np.float64).reshape(1, -1))[0]
    quantized = np.clip(np.rint(unit * INT8_SCALE), -INT8_SCALE, INT8_SCALE).astype(np.int8)
    return base64.b64encode(quantized.tobytes()).decode("ascii")


def cached_encoder(encode: Encoder) -> Encoder:
    cache: dict[tuple[str, str], np.ndarray] = {}

    def wrapped(texts: list[str], prefix: str) -> np.ndarray:
        missing = list(dict.fromkeys(text for text in texts if (prefix, text) not in cache))
        if missing:
            vectors = encode(missing, prefix)
            for text, vector in zip(missing, vectors):
                cache[(prefix, text)] = vector
        return np.asarray([cache[(prefix, text)] for text in texts])

    return wrapped


def work_embeddings(works: dict[str, Work], encode: Encoder) -> dict[str, str]:
    keys = sorted(works)
    by_text: dict[str, str] = {}
    unique_texts = list(dict.fromkeys(passage_text(works[key]) for key in keys))
    for start in range(0, len(unique_texts), EMBED_BATCH_SIZE):
        batch = unique_texts[start : start + EMBED_BATCH_SIZE]
        vectors = encode(batch, PASSAGE_PREFIX)
        for text, vector in zip(batch, vectors):
            by_text[text] = encode_int8_base64(vector)
    return {key: by_text[passage_text(works[key])] for key in keys}


class EmptyTopicVocabularyError(ValueError):
    pass


def topic_text(work: Work) -> str:
    return " ".join([work.description, *work.subjects])


def work_topics(
    works: dict[str, Work],
    vectorizer_params: dict[str, Any] | None = None,
) -> dict[str, np.ndarray]:
    if not works:
        return {}
    keys = sorted(works)
    texts = [topic_text(works[key]) for key in keys]
    params = TEST_VECTORIZER_PARAMS if vectorizer_params is None else {**PROD_VECTORIZER_PARAMS, **vectorizer_params}
    try:
        dtm = CountVectorizer(**params).fit_transform(texts)
    except ValueError as err:
        raise EmptyTopicVocabularyError(
            f"LDA found no terms for {len(works)} works (min_df={params.get('min_df')}, max_df={params.get('max_df')}): {err}"
        ) from err
    if dtm.shape[1] == 0:
        raise EmptyTopicVocabularyError(
            f"LDA found no terms for {len(works)} works (min_df={params.get('min_df')}, max_df={params.get('max_df')})"
        )
    lda = LatentDirichletAllocation(
        n_components=LDA_TOPICS,
        learning_method="online",
        random_state=LDA_RANDOM_STATE,
    )
    matrix = lda.fit_transform(dtm)
    return {key: np.asarray(vector, dtype=np.float64) for key, vector in zip(keys, matrix)}


def sentence_encoder(model_name: str = EMBEDDING_MODEL) -> Encoder:
    from sentence_transformers import SentenceTransformer

    model = SentenceTransformer(model_name)

    def encode(texts: list[str], prefix: str) -> np.ndarray:
        return model.encode([prefix + text for text in texts], normalize_embeddings=True, batch_size=64)

    return encode

