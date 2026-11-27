import math
from collections import Counter

import numpy as np

from olbuild.graph import Graph

HUB_CUT_SHARE = 0.10
MIN_GROUP_DEGREE = 2


def topic_entropy(vector: np.ndarray) -> float:
    arr = np.asarray(vector, dtype=np.float64)
    positive = arr[arr > 0]
    if positive.size == 0:
        return 0.0
    return float(-np.sum(positive * np.log(positive)))


def _clean(
    edges: dict[str, list[tuple[str, str]]],
    works: dict,
    author_names: dict[str, str],
    subject_labels: dict[str, str],
    list_labels: dict[str, str],
) -> tuple[dict[str, list[tuple[str, str]]], dict, dict[str, str], dict[str, str], dict[str, str]]:
    current_edges = {kind: list(pairs) for kind, pairs in edges.items()}
    current_works = dict(works)
    current_authors = dict(author_names)
    current_subjects = dict(subject_labels)
    current_lists = dict(list_labels)
    while True:
        b_counts: Counter[str] = Counter()
        for pairs in current_edges.values():
            for work, b in pairs:
                if work in current_works:
                    b_counts[b] += 1
        kept_authors = {k: v for k, v in current_authors.items() if b_counts[k] >= MIN_GROUP_DEGREE}
        kept_subjects = {k: v for k, v in current_subjects.items() if b_counts[k] >= MIN_GROUP_DEGREE}
        kept_lists = {k: v for k, v in current_lists.items() if b_counts[k] >= MIN_GROUP_DEGREE}
        kept_b = set(kept_authors) | set(kept_subjects) | set(kept_lists)
        filtered_edges = {
            kind: [(w, b) for w, b in pairs if w in current_works and b in kept_b]
            for kind, pairs in current_edges.items()
        }
        active_works = {w for pairs in filtered_edges.values() for w, _ in pairs}
        kept_works = {k: v for k, v in current_works.items() if k in active_works}
        if (
            len(kept_works) == len(current_works)
            and len(kept_authors) == len(current_authors)
            and len(kept_subjects) == len(current_subjects)
            and len(kept_lists) == len(current_lists)
            and all(len(filtered_edges[k]) == len(current_edges[k]) for k in current_edges)
        ):
            return filtered_edges, kept_works, kept_authors, kept_subjects, kept_lists
        current_edges = filtered_edges
        current_works = kept_works
        current_authors = kept_authors
        current_subjects = kept_subjects
        current_lists = kept_lists


def _hub_keys_to_cut(
    edges: dict[str, list[tuple[str, str]]],
    subject_labels: dict[str, str],
    list_labels: dict[str, str],
    work_topics: dict[str, np.ndarray],
) -> set[str]:
    candidates = set(subject_labels) | set(list_labels)
    if not candidates:
        return set()
    members: dict[str, list[str]] = {key: [] for key in candidates}
    for kind in ("HAS_SUBJECT", "IN_LIST"):
        for work, b in edges.get(kind, ()):
            if b in members:
                members[b].append(work)
    entropies: dict[str, float] = {}
    for key, work_keys in members.items():
        vectors = [work_topics[w] for w in sorted(work_keys) if w in work_topics]
        if vectors:
            mean_vector = np.mean(vectors, axis=0)
            entropies[key] = topic_entropy(mean_vector)
        else:
            entropies[key] = 0.0
    cut_count = math.ceil(HUB_CUT_SHARE * len(candidates))
    ranked = sorted(candidates, key=lambda key: (-entropies[key], key))
    return set(ranked[:cut_count])


def prune_graph(graph: Graph, work_topics: dict[str, np.ndarray], cut_hubs: bool = True) -> Graph:
    edges, works, author_names, subject_labels, list_labels = _clean(
        graph.edges,
        graph.works,
        graph.author_names,
        graph.subject_labels,
        graph.list_labels,
    )
    dropped_hubs = _hub_keys_to_cut(edges, subject_labels, list_labels, work_topics) if cut_hubs else set()
    if dropped_hubs:
        subject_labels = {k: v for k, v in subject_labels.items() if k not in dropped_hubs}
        list_labels = {k: v for k, v in list_labels.items() if k not in dropped_hubs}
        edges = {
            kind: [(w, b) for w, b in pairs if b not in dropped_hubs]
            for kind, pairs in edges.items()
        }
        edges, works, author_names, subject_labels, list_labels = _clean(
            edges,
            works,
            author_names,
            subject_labels,
            list_labels,
        )
    return Graph(
        works=works,
        author_names=author_names,
        subject_labels=subject_labels,
        list_labels=list_labels,
        edges=edges,
        work_genres={k: v for k, v in graph.work_genres.items() if k in works},
        subject_genres={k: v for k, v in graph.subject_genres.items() if k in subject_labels},
        work_embeddings={k: v for k, v in graph.work_embeddings.items() if k in works},
        embedding_model=graph.embedding_model,
        all_author_names=dict(graph.all_author_names or graph.author_names),
        subject_kinds={k: v for k, v in graph.subject_kinds.items() if k in subject_labels},
    )
