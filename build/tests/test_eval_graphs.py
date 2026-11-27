import gzip
import json
from pathlib import Path

import pytest

from conftest import author_row, edition_row, list_row, work_row
from olbuild.graph import Graph
from olbuild.parse import Work

VERSION = "ol-2022-2026-v1"
LIST_COUNT = 4
PER_LIST = 6


def _scenario():
    works, editions, authors, lists = [], [], [], []
    for i in range(1, LIST_COUNT + 1):
        authors.append(author_row(f"A{i}", f"Author {i}"))
        keys = []
        for j in range(1, PER_LIST + 1):
            wkey = f"L{i}W{j}"
            keys.append(f"/works/{wkey}")
            works.append(
                work_row(wkey, authors=[f"A{i}"], subjects=["Alpha topic", "Beta topic", f"Only {i}"])
            )
            editions.append(edition_row(f"E{wkey}", wkey, publish_date="2024"))
        lists.append(list_row(f"L{i}", keys, name=f"List {i}"))
    lists.append(list_row("SMALL", ["/works/L1W1", "/works/L1W2", "/works/L2W1"], name="Small"))
    return works, editions, authors, lists


def _read_gz(path: Path) -> dict:
    with gzip.open(path, "rt", encoding="utf-8") as fh:
        return json.load(fh)


@pytest.fixture
def built(tmp_path, make_dumps):
    from olbuild.cli import main

    works, editions, authors, lists = _scenario()
    dumps = make_dumps(works, editions, authors, lists)
    out = tmp_path / "out"
    stats_path = tmp_path / "stats" / "stats.json"
    code = main(
        [
            "build",
            "--dumps", str(dumps),
            "--out", str(out),
            "--rl-out", str(tmp_path / "rl"),
            "--stats-out", str(stats_path),
        ]
    )
    folder = out / VERSION
    return {
        "code": code,
        "folder": folder,
        "stats": json.loads(stats_path.read_text()) if stats_path.exists() else None,
    }


def _test_lists(built) -> dict:
    return json.loads((built["folder"] / "test_lists.json").read_text())


def _list_keys(graph: dict) -> set[str]:
    return {item["key"] for item in graph["lists"]}


def _in_list_edges(graph: dict) -> set[tuple[str, str]]:
    return {tuple(pair) for pair in graph["edges"]["IN_LIST"]}


def _work_keys(graph: dict) -> set[str]:
    return {item["key"] for item in graph["works"]}


def _b_keys(graph: dict) -> set[str]:
    return {item["key"] for kind in ("authors", "subjects", "lists") for item in graph[kind]}


def test_t8_a1_i_file_di_valutazione_non_hanno_le_liste_di_test(built):
    assert built["code"] == 0
    test_lists = _test_lists(built)
    assert test_lists["seed"] == 42
    assert test_lists["lists"]
    test_keys = {item["key"] for item in test_lists["lists"]}
    for name in ("eval.json.gz", "eval-unpruned.json.gz"):
        graph = _read_gz(built["folder"] / name)
        assert not test_keys & _list_keys(graph)
        assert not {pair for pair in _in_list_edges(graph) if pair[1] in test_keys}


def test_t8_a1_i_file_di_valutazione_hanno_i_libri_delle_liste_di_test(built):
    test_lists = _test_lists(built)
    for name in ("eval.json.gz", "eval-unpruned.json.gz"):
        works = _work_keys(_read_gz(built["folder"] / name))
        for item in test_lists["lists"]:
            assert len(item["works"]) >= PER_LIST
            assert set(item["works"]) <= works


def test_t8_a1_lo_snapshot_della_demo_ha_le_liste_di_test(built):
    snapshot = _read_gz(built["folder"] / "snapshot.json.gz")
    test_keys = {item["key"] for item in _test_lists(built)["lists"]}
    assert test_keys <= _list_keys(snapshot)
    in_list = _in_list_edges(snapshot)
    for item in _test_lists(built)["lists"]:
        assert {(w, item["key"]) for w in item["works"]} <= in_list


def test_t8_a1_la_versione_del_grafo_di_valutazione_ha_il_suffisso_eval(built):
    assert _read_gz(built["folder"] / "eval.json.gz")["version"] == f"{VERSION}-eval"


def test_t8_a1_le_liste_di_test_hanno_il_formato_del_design(built):
    test_lists = _test_lists(built)
    assert set(test_lists) == {"seed", "lists"}
    for item in test_lists["lists"]:
        assert set(item) == {"key", "label", "works"}
        assert len(set(item["works"])) == len(item["works"])


def test_t8_a2_il_grafo_senza_taglio_ha_gli_stessi_libri_o_piu(built):
    pruned = _read_gz(built["folder"] / "eval.json.gz")
    unpruned = _read_gz(built["folder"] / "eval-unpruned.json.gz")
    assert _work_keys(pruned) <= _work_keys(unpruned)


def test_t8_a2_il_grafo_senza_taglio_ha_tutti_i_gruppi_del_potato_e_di_piu(built):
    pruned = _read_gz(built["folder"] / "eval.json.gz")
    unpruned = _read_gz(built["folder"] / "eval-unpruned.json.gz")
    assert _b_keys(pruned) <= _b_keys(unpruned)
    assert len(_b_keys(unpruned)) > len(_b_keys(pruned))


def test_t8_a2_ogni_gruppo_del_grafo_senza_taglio_ha_almeno_due_libri(built):
    unpruned = _read_gz(built["folder"] / "eval-unpruned.json.gz")
    members: dict[str, set[str]] = {}
    for pairs in unpruned["edges"].values():
        for work, b in pairs:
            members.setdefault(b, set()).add(work)
    assert _b_keys(unpruned) == {b for b, works in members.items() if len(works) >= 2}


def test_t8_a2_i_gruppi_con_almeno_due_libri_dello_snapshot_senza_liste_di_test_ci_sono_tutti(built):
    snapshot = _read_gz(built["folder"] / "snapshot.json.gz")
    unpruned = _read_gz(built["folder"] / "eval-unpruned.json.gz")
    test_keys = {item["key"] for item in _test_lists(built)["lists"]}
    assert (_b_keys(snapshot) - test_keys) <= _b_keys(unpruned)


def _graph_with_lists(lists: dict[str, list[str]], work_keys: list[str]) -> Graph:
    works = {
        k: Work(key=k, title=k, description="d", subjects=[], author_keys=[], first_publish_year=2025)
        for k in work_keys
    }
    return Graph(
        works=works,
        author_names={},
        subject_labels={},
        list_labels={k: k for k in lists},
        edges={
            "WRITTEN_BY": [],
            "HAS_SUBJECT": [],
            "IN_LIST": [(w, k) for k, members in lists.items() for w in members],
        },
    )


def _candidate(key: str, works: list[str]) -> dict:
    return {"key": key, "label": key, "works": works}


def test_t8_a3_la_lista_da_sette_con_due_libri_potati_e_scartata_e_i_conteggi_sono_nelle_statistiche():
    from olbuild.export import finalize_test_lists

    in_graph = [f"U{i}" for i in range(7)] + [f"V{i}" for i in range(6)] + [f"T{i}" for i in range(5)]
    graph = _graph_with_lists({"list:E": [f"U{i}" for i in range(6)]}, in_graph)
    candidates = [
        _candidate("list:T", [f"T{i}" for i in range(5)] + ["GONE1", "GONE2"]),
        _candidate("list:U", [f"U{i}" for i in range(7)]),
        _candidate("list:V", [f"V{i}" for i in range(6)]),
    ]
    lists, stats = finalize_test_lists(candidates, graph)
    assert {item["key"] for item in lists} == {"list:U", "list:V"}
    assert stats["test_lists_discarded"] == 1
    assert stats["test_lists_near_duplicates"] == 1


def test_t8_a3_i_libri_fuori_dal_grafo_sono_tolti_dalle_liste_rimaste():
    from olbuild.export import finalize_test_lists

    in_graph = [f"U{i}" for i in range(6)]
    graph = _graph_with_lists({}, in_graph)
    lists, stats = finalize_test_lists([_candidate("list:U", in_graph + ["GONE"])], graph)
    assert [set(item["works"]) for item in lists] == [set(in_graph)]
    assert stats["test_lists_discarded"] == 0
    assert stats["test_lists_near_duplicates"] == 0


def test_t8_a3_jaccard_esattamente_un_mezzo_non_conta_come_quasi_uguale():
    from olbuild.export import finalize_test_lists

    in_graph = [f"U{i}" for i in range(6)] + ["X0", "X1", "X2"]
    graph = _graph_with_lists({"list:E": ["U0", "U1", "U2", "X0", "X1", "X2"]}, in_graph)
    lists, stats = finalize_test_lists([_candidate("list:U", [f"U{i}" for i in range(6)])], graph)
    assert len(lists) == 1
    assert stats["test_lists_near_duplicates"] == 0


def test_t8_a3_le_statistiche_della_build_riportano_i_conteggi(built):
    stats = built["stats"]
    assert isinstance(stats["test_lists_discarded"], int)
    assert isinstance(stats["test_lists_near_duplicates"], int)


def test_t8_a4_con_meno_di_sessanta_liste_idonee_scrive_comunque_tutto(built):
    assert built["code"] == 0
    for name in ("snapshot.json.gz", "eval.json.gz", "eval-unpruned.json.gz", "test_lists.json"):
        assert (built["folder"] / name).exists()
    assert _test_lists(built)["lists"]


def test_t8_a4_con_meno_di_sessanta_liste_idonee_la_valutazione_e_solo_qualitativa(built):
    assert built["stats"]["eval_quantitative"] is False
