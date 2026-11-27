import gzip
import json
import math
import shutil
from pathlib import Path

import numpy as np
import pytest

from olbuild.graph import Graph
from olbuild.parse import Work

FIXTURES = Path(__file__).parent / "fixtures"
VERSION = "ol-2022-2026-v1"
TOPICS = 5


def _vector(x: float) -> np.ndarray:
    return np.array([1 - x] + [x / (TOPICS - 1)] * (TOPICS - 1))


def _entropy(vector: np.ndarray) -> float:
    return float(-sum(p * math.log(p) for p in vector if p > 0))


def _work(key: str, authors: list[str]) -> Work:
    return Work(key=key, title=f"Title {key}", description="d", subjects=[], author_keys=authors, first_publish_year=2025)


class Scenario:
    def __init__(self):
        self.works: dict[str, Work] = {}
        self.topics: dict[str, np.ndarray] = {}
        self.author_names: dict[str, str] = {}
        self.subject_labels: dict[str, str] = {}
        self.list_labels: dict[str, str] = {}
        self.edges: dict[str, list[tuple[str, str]]] = {"WRITTEN_BY": [], "HAS_SUBJECT": [], "IN_LIST": []}

    def add_author(self, key: str, works: list[str], vector: np.ndarray) -> str:
        akey = f"author:{key}"
        self.author_names[akey] = f"Author {key}"
        for wkey in works:
            if wkey not in self.works:
                self.works[wkey] = _work(wkey, [akey])
            self.works[wkey].author_keys.append(akey) if akey not in self.works[wkey].author_keys else None
            self.edges["WRITTEN_BY"].append((wkey, akey))
            self.topics.setdefault(wkey, vector)
        return akey

    def add_group(self, kind: str, key: str, works: list[str], vector: np.ndarray) -> str:
        if kind == "subject":
            gkey = f"subject:{key}"
            self.subject_labels[gkey] = key
            edge = "HAS_SUBJECT"
        else:
            gkey = f"list:{key}"
            self.list_labels[gkey] = key
            edge = "IN_LIST"
        for wkey in works:
            self.edges[edge].append((wkey, gkey))
            self.topics[wkey] = vector
        return gkey

    def graph(self) -> Graph:
        return Graph(
            works=self.works,
            author_names=self.author_names,
            subject_labels=self.subject_labels,
            list_labels=self.list_labels,
            edges=self.edges,
        )


def _ten_groups(top_kind: str, extra: bool = False) -> tuple[Scenario, dict[str, str], str]:
    sc = Scenario()
    keys: dict[str, str] = {}
    for i in range(10):
        kind = top_kind if i == 9 else ("subject" if i % 2 == 0 else "list")
        works = [f"OL{i}A{j}W" for j in range(2)]
        sc.add_author(f"OL{i}A", works, _vector(0.05 * i))
        keys[f"g{i}"] = sc.add_group(kind, f"g{i}", works, _vector(0.05 * i))
    uniform = np.full(TOPICS, 1 / TOPICS)
    sc.add_author("OLTOPA", ["OLTOP1W", "OLTOP2W"], uniform)
    return sc, keys, "author:OLTOPA"


def _prune(sc: Scenario) -> Graph:
    from olbuild.prune import prune_graph

    return prune_graph(sc.graph(), sc.topics)


def _b_keys(graph: Graph) -> set[str]:
    return set(graph.author_names) | set(graph.subject_labels) | set(graph.list_labels)


def test_t7_a1_entropy_ordering_of_the_scenario_is_as_designed():
    assert _entropy(np.full(TOPICS, 1 / TOPICS)) > _entropy(_vector(0.45)) > _entropy(_vector(0.4))


@pytest.mark.parametrize("top_kind", ["subject", "list"])
def test_t7_a1_only_the_highest_entropy_group_falls_and_the_author_stays(top_kind):
    sc, keys, top_author = _ten_groups(top_kind)
    before = _b_keys(sc.graph())
    pruned = _prune(sc)
    assert before - _b_keys(pruned) == {keys["g9"]}
    assert top_author in pruned.author_names


@pytest.mark.parametrize("top_kind", ["subject", "list"])
def test_t7_a1_edges_of_the_fallen_group_are_removed_and_others_kept(top_kind):
    sc, keys, _ = _ten_groups(top_kind)
    pruned = _prune(sc)
    all_edges = [pair for pairs in pruned.edges.values() for pair in pairs]
    assert not [pair for pair in all_edges if pair[1] == keys["g9"]]
    for i in range(9):
        assert len([pair for pair in all_edges if pair[1] == keys[f"g{i}"]]) == 2


def test_t7_a1_all_authors_stay():
    sc, _, _ = _ten_groups("subject")
    before = set(sc.graph().author_names)
    assert set(_prune(sc).author_names) == before


def test_t7_a1_labels_of_the_fallen_group_are_gone():
    sc, keys, _ = _ten_groups("list")
    pruned = _prune(sc)
    assert keys["g9"] not in pruned.list_labels
    assert len(pruned.list_labels) + len(pruned.subject_labels) == 9


def test_t7_a1_tie_on_entropy_cuts_exactly_one_and_is_deterministic():
    sc = Scenario()
    keys = []
    for i in range(10):
        works = [f"OL{i}A{j}W" for j in range(2)]
        sc.add_author(f"OL{i}A", works, _vector(0.1))
        keys.append(sc.add_group("subject", f"g{i}", works, _vector(0.1)))
    first = set(keys) - set(_prune(sc).subject_labels)
    second = set(keys) - set(_prune(sc).subject_labels)
    assert len(first) == 1
    assert first == second


def _scenario_with_single_book_group() -> tuple[Scenario, str, str]:
    sc, keys, _ = _ten_groups("subject")
    sc.add_author("OLSOLOA", ["OLSOLOW"], np.full(TOPICS, 1 / TOPICS))
    single = sc.add_group("subject", "solo", ["OLSOLOW"], np.full(TOPICS, 1 / TOPICS))
    return sc, single, keys["g9"]


def test_t7_a2_group_with_one_book_falls_in_the_cleaning():
    sc, single, _ = _scenario_with_single_book_group()
    assert single not in _b_keys(_prune(sc))


def test_t7_a2_cleaning_comes_before_the_cut_so_the_cut_still_takes_one_of_ten():
    sc, single, top = _scenario_with_single_book_group()
    before = _b_keys(sc.graph())
    removed = before - _b_keys(_prune(sc))
    assert removed == {single, top, "author:OLSOLOA"}


def test_t7_a2_the_author_of_a_single_book_falls_in_the_cleaning():
    sc, _, _ = _scenario_with_single_book_group()
    assert "author:OLSOLOA" not in _prune(sc).author_names


def test_t7_a2_work_left_without_edges_is_not_in_the_pruned_graph():
    sc, _, _ = _scenario_with_single_book_group()
    pruned = _prune(sc)
    assert "OLSOLOW" not in pruned.works
    assert not [pair for pairs in pruned.edges.values() for pair in pairs if "OLSOLOW" in pair]


def test_t7_a2_no_group_left_with_fewer_than_two_books():
    sc, _, _ = _scenario_with_single_book_group()
    pruned = _prune(sc)
    counts: dict[str, int] = {}
    for kind in ("HAS_SUBJECT", "IN_LIST"):
        for _, b in pruned.edges[kind]:
            counts[b] = counts.get(b, 0) + 1
    assert counts
    assert all(n >= 2 for n in counts.values())
    assert set(pruned.subject_labels) | set(pruned.list_labels) == set(counts)


def test_t7_a2_pruning_again_changes_nothing():
    sc, _, _ = _scenario_with_single_book_group()
    once = _prune(sc)
    sc2 = Scenario()
    sc2.works, sc2.topics = once.works, sc.topics
    sc2.author_names, sc2.subject_labels, sc2.list_labels = once.author_names, once.subject_labels, once.list_labels
    sc2.edges = once.edges
    from olbuild.prune import prune_graph

    twice = prune_graph(sc2.graph(), sc.topics)
    assert _b_keys(twice) == _b_keys(once)
    assert {k: sorted(v) for k, v in twice.edges.items()} == {k: sorted(v) for k, v in once.edges.items()}


def test_t7_a3_snapshot_of_a_pruned_graph_has_degrees_of_the_pruned_edges():
    from olbuild.export import snapshot_dict

    sc, keys, _ = _ten_groups("subject")
    snap = snapshot_dict(_prune(sc), "v", "2026-01-01T00:00:00Z")
    assert keys["g9"] not in {s["key"] for s in snap["subjects"]}
    edges = [tuple(pair) for pairs in snap["edges"].values() for pair in pairs]
    per_b: dict[str, int] = {}
    per_work: dict[str, int] = {}
    for work, b in edges:
        per_b[b] = per_b.get(b, 0) + 1
        per_work[work] = per_work.get(work, 0) + 1
    for group in ("authors", "subjects", "lists"):
        for node in snap[group]:
            assert node["degree"] == per_b[node["key"]]
    assert snap["max_work_degree"] == max(per_work[w["key"]] for w in snap["works"] if w["key"] in per_work)


def _keys_anywhere(node) -> set[str]:
    found: set[str] = set()
    if isinstance(node, dict):
        for key, value in node.items():
            found.add(key)
            found |= _keys_anywhere(value)
    elif isinstance(node, list):
        for value in node:
            found |= _keys_anywhere(value)
    return found


def test_t7_a3_topic_vectors_do_not_appear_in_the_snapshot():
    from olbuild.export import snapshot_dict

    sc, _, _ = _ten_groups("subject")
    snap = snapshot_dict(_prune(sc), "v", "t")
    names = {k.lower() for k in _keys_anywhere(snap)}
    assert not [n for n in names if "topic" in n or "theta" in n or "lda" in n]


@pytest.fixture(scope="module")
def fixture_snapshot(tmp_path_factory):
    from olbuild.cli import main

    root = tmp_path_factory.mktemp("t7_build")
    dumps = root / "dumps"
    dumps.mkdir()
    for kind in ("works", "editions", "authors", "lists"):
        shutil.copy(FIXTURES / f"{kind}.txt.gz", dumps / f"ol_dump_{kind}_2026-10-31.txt.gz")
    code = main(
        [
            "build",
            "--dumps", str(dumps),
            "--out", str(root / "out"),
            "--rl-out", str(root / "rl"),
            "--stats-out", str(root / "stats" / "stats.json"),
        ],
        vectorizer_params={"min_df": 1, "max_df": 1.0},
    )
    assert code == 0
    with gzip.open(root / "out" / VERSION / "snapshot.json.gz", "rt", encoding="utf-8") as fh:
        return json.load(fh)


def test_t7_a3_fixture_snapshot_every_group_has_its_degree(fixture_snapshot):
    per_b: dict[str, int] = {}
    for pairs in fixture_snapshot["edges"].values():
        for _, b in pairs:
            per_b[b] = per_b.get(b, 0) + 1
    for group in ("authors", "subjects", "lists"):
        for node in fixture_snapshot[group]:
            assert node["degree"] == per_b[node["key"]]


def test_t7_a3_fixture_snapshot_max_work_degree_is_the_highest_work_degree(fixture_snapshot):
    per_work: dict[str, int] = {}
    for pairs in fixture_snapshot["edges"].values():
        for work, _ in pairs:
            per_work[work] = per_work.get(work, 0) + 1
    assert fixture_snapshot["max_work_degree"] == max(per_work.values())


def test_t7_a3_fixture_snapshot_is_pruned_no_group_with_one_book(fixture_snapshot):
    for group in ("subjects", "lists"):
        for node in fixture_snapshot[group]:
            assert node["degree"] >= 2


def test_t7_a3_fixture_snapshot_has_no_topic_vectors(fixture_snapshot):
    names = {k.lower() for k in _keys_anywhere(fixture_snapshot)}
    assert not [n for n in names if "topic" in n or "theta" in n or "lda" in n]
