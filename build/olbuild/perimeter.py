import random

from olbuild.graph import Graph
from olbuild.parse import Work

MIN_SUBJECTS = 3


def passes_quality(work: Work) -> bool:
    return bool(work.description) and len(work.subjects) >= MIN_SUBJECTS


def in_window(work: Work, first: int, last: int) -> bool:
    year = work.first_year
    return year is not None and first <= year <= last


MIN_TEST_LIST_WORKS = 6
TEST_LIST_SEED = 42
FULL_TEST_LIST_COUNT = 200
FULL_TEST_LIST_THRESHOLD = 400
QUANTITATIVE_EVAL_THRESHOLD = 60


def list_members(graph: Graph) -> dict[str, list[str]]:
    members: dict[str, dict[str, None]] = {key: {} for key in graph.list_labels}
    for work, list_key in graph.edges.get("IN_LIST", []):
        if work in graph.works and list_key in members:
            members[list_key][work] = None
    return {key: list(works) for key, works in members.items()}


def eligible_test_lists(members: dict[str, list[str]]) -> list[str]:
    return sorted(key for key, works in members.items() if len(works) >= MIN_TEST_LIST_WORKS)


def test_list_count(eligible: int) -> int:
    if eligible >= FULL_TEST_LIST_THRESHOLD:
        return FULL_TEST_LIST_COUNT
    if eligible >= QUANTITATIVE_EVAL_THRESHOLD:
        return eligible // 2
    return eligible


def choose_test_lists(graph: Graph, members: dict[str, list[str]]) -> list[dict]:
    eligible = eligible_test_lists(members)
    rng = random.Random(TEST_LIST_SEED)
    chosen = rng.sample(eligible, test_list_count(len(eligible)))
    candidates = []
    for key in chosen:
        works = sorted(members[key])
        rng.shuffle(works)
        candidates.append({"key": key, "label": graph.list_labels[key], "works": works})
    return candidates


def without_lists(graph: Graph, list_keys: set[str]) -> Graph:
    return Graph(
        works=graph.works,
        author_names=graph.author_names,
        subject_labels=graph.subject_labels,
        list_labels={k: v for k, v in graph.list_labels.items() if k not in list_keys},
        edges={
            kind: [(w, b) for w, b in pairs if b not in list_keys] if kind == "IN_LIST" else pairs
            for kind, pairs in graph.edges.items()
        },
        work_genres=graph.work_genres,
        subject_genres=graph.subject_genres,
        work_embeddings=graph.work_embeddings,
        embedding_model=graph.embedding_model,
        all_author_names=graph.all_author_names,
        subject_kinds=graph.subject_kinds,
    )
