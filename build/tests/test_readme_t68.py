import re

import pytest

from test_readme import _section

NODES = ["Work", "Author", "Subject", "List", "User", "Session", "Run", "Rec", "Step"]
EDGES = [
    "WRITTEN_BY",
    "HAS_SUBJECT",
    "IN_LIST",
    "CANDIDATE",
    "HAD",
    "SEEDED_BY",
    "RAN",
    "PRODUCED",
    "OF",
    "EVIDENCE",
    "STEP",
    "FEEDBACK",
]


def _mermaid(body):
    blocks = re.findall(r"```mermaid\s*\n(.*?)```", body, re.S)
    assert blocks, "no mermaid block in Graph model"
    return "\n".join(blocks)


def _table_text(body):
    return "\n".join(ln for ln in body.splitlines() if ln.strip().startswith("|"))


def _prose(body):
    return "\n".join(ln for ln in body.splitlines() if not ln.strip().startswith("|"))


def test_t68_a1_mermaid_diagram_in_graph_model():
    _mermaid(_section("Graph model"))


@pytest.mark.parametrize("name", NODES)
def test_t68_a1_mermaid_names_node(name):
    assert re.search(r"\b" + name + r"\b", _mermaid(_section("Graph model")))


@pytest.mark.parametrize("name", EDGES)
def test_t68_a1_mermaid_names_edge(name):
    assert re.search(r"\b" + name + r"\b", _mermaid(_section("Graph model")))


def test_t68_a2_evaluation_explains_hops_and_paths():
    low = _prose(_section("Evaluation")).lower()
    assert re.search(r"2 hops|two hops|2 steps|two steps", low)
    assert re.search(r"3 paths|three paths", low)


def test_t68_a2_evaluation_explains_fewer_candidates_than_pixie():
    low = _prose(_section("Evaluation")).lower()
    assert re.search(r"fewer candidates|fewer books|smaller candidate|fewer (?:\w+ )?candidates", low)
    assert "pixie" in low


def test_t68_a2_evaluation_says_tog_citations_valid_more_often():
    low = _prose(_section("Evaluation")).lower()
    assert re.search(r"tog[^.]*(citations?)[^.]*(more often|more valid|higher)|citations?[^.]*tog[^.]*(more often|more valid|higher)", low)


def test_t68_a2_evaluation_numbers_come_from_table():
    body = _section("Evaluation")
    table = _table_text(body)
    for number in re.findall(r"\d+\.\d+", _prose(body)):
        assert number in table, number


def test_t68_a3_try_it_names_app_features():
    body = _section("Try it")
    for name in ["Load demo sessions", "Import my data", "Explore the graph"]:
        assert name in body, name
