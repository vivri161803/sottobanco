import base64
import gzip
import json
import re
import shutil
from pathlib import Path

import jsonschema
import pytest

FIXTURES = Path(__file__).resolve().parent / "fixtures"
SCHEMA_PATH = Path(__file__).resolve().parents[1] / "olbuild" / "snapshot_schema.json"
VERSION = "ol-2022-2026-v1"

EXPECTED_WORKS = {"OL1W", "OL2W", "OL3W", "OL4W"}
EXPECTED_AUTHORS = {"author:OL1A", "author:OL2A"}
EXPECTED_SUBJECTS = {
    "subject:space_opera",
    "subject:science_fiction",
    "subject:adventure",
    "subject:harbors",
    "subject:mystery",
    "subject:sea_stories",
    "subject:fiction",
    "subject:gardening",
    "subject:nature",
    "subject:seasons",
    "subject:voyages",
}
EXPECTED_LISTS = {"list:OL1L", "list:OL2L"}
EXPECTED_WRITTEN_BY = {
    ("OL1W", "author:OL1A"),
    ("OL2W", "author:OL1A"),
    ("OL2W", "author:OL2A"),
    ("OL3W", "author:OL2A"),
    ("OL4W", "author:OL1A"),
}
EXPECTED_IN_LIST = {
    ("OL1W", "list:OL1L"),
    ("OL2W", "list:OL1L"),
    ("OL3W", "list:OL2L"),
    ("OL4W", "list:OL2L"),
}


@pytest.fixture(scope="module")
def build(tmp_path_factory):
    from olbuild.cli import main

    root = tmp_path_factory.mktemp("t1_build")
    dumps = root / "dumps"
    dumps.mkdir()
    for kind in ("works", "editions", "authors", "lists"):
        shutil.copy(FIXTURES / f"{kind}.txt.gz", dumps / f"ol_dump_{kind}_2026-10-31.txt.gz")
    out = root / "out"
    rl = root / "rl"
    stats = root / "stats" / "stats.json"
    code = main(
        [
            "build",
            "--dumps", str(dumps),
            "--out", str(out),
            "--rl-out", str(rl),
            "--stats-out", str(stats),
        ]
    )
    return {"code": code, "out": out, "rl": rl}


@pytest.fixture(scope="module")
def snapshot(build):
    path = build["out"] / VERSION / "snapshot.json.gz"
    with gzip.open(path, "rt", encoding="utf-8") as fh:
        return json.load(fh)


@pytest.fixture(scope="module")
def current(build):
    return json.loads((build["out"] / "current.json").read_text())


def test_t1_a1_build_exits_with_zero(build):
    assert build["code"] == 0


def test_t1_a1_current_json_has_required_fields(build, current):
    assert set(current) >= {"version", "built_at", "works", "nodes", "edges", "size_bytes"}
    assert current["version"] == VERSION
    assert isinstance(current["built_at"], str) and current["built_at"]
    assert current["works"] == len(EXPECTED_WORKS)
    assert current["nodes"] == len(EXPECTED_WORKS) + len(EXPECTED_AUTHORS) + len(EXPECTED_SUBJECTS) + len(EXPECTED_LISTS)
    assert current["edges"] == len(EXPECTED_WRITTEN_BY) + len(EXPECTED_IN_LIST) + 13
    assert isinstance(current["size_bytes"], int) and current["size_bytes"] > 0


def test_t1_a1_snapshot_is_written_gzipped_under_version_directory(build):
    path = build["out"] / VERSION / "snapshot.json.gz"
    assert path.is_file()
    assert path.read_bytes()[:2] == b"\x1f\x8b"


def test_t1_a1_snapshot_validates_against_schema(snapshot):
    schema = json.loads(SCHEMA_PATH.read_text())
    jsonschema.validate(snapshot, schema)


def test_t1_a1_snapshot_version_matches_current(snapshot, current):
    assert snapshot["version"] == VERSION
    assert snapshot["version"] == current["version"]
    assert snapshot["built_at"] == current["built_at"]


def test_t1_a1_only_window_works_with_description_and_three_subjects(snapshot):
    keys = {w["key"] for w in snapshot["works"]}
    assert keys == EXPECTED_WORKS
    assert all(re.fullmatch(r"OL\d+W", k) for k in keys)


def test_t1_a1_groups_have_prefixed_normalized_keys_and_only_touch_kept_works(snapshot):
    assert {a["key"] for a in snapshot["authors"]} == EXPECTED_AUTHORS
    assert {s["key"] for s in snapshot["subjects"]} == EXPECTED_SUBJECTS
    assert {x["key"] for x in snapshot["lists"]} == EXPECTED_LISTS


def test_t1_a1_edges_use_keys_and_connect_only_kept_nodes(snapshot):
    edges = snapshot["edges"]
    assert set(edges) == {"WRITTEN_BY", "HAS_SUBJECT", "IN_LIST"}
    assert {tuple(e) for e in edges["WRITTEN_BY"]} == EXPECTED_WRITTEN_BY
    assert len(edges["HAS_SUBJECT"]) == 13
    assert {e[0] for e in edges["HAS_SUBJECT"]} == EXPECTED_WORKS
    assert {e[1] for e in edges["HAS_SUBJECT"]} <= EXPECTED_SUBJECTS
    assert {tuple(e) for e in edges["IN_LIST"]} == EXPECTED_IN_LIST


def test_t1_a1_list_seed_edition_becomes_its_work(snapshot):
    assert ["OL3W", "list:OL2L"] in snapshot["edges"]["IN_LIST"]


def test_t1_a1_subject_seeds_and_out_of_window_works_in_lists_are_ignored(snapshot):
    assert not any(e[0] == "OL7W" for e in snapshot["edges"]["IN_LIST"])
    assert all(e[1].startswith("list:") for e in snapshot["edges"]["IN_LIST"])


def test_t1_a1_subject_labels_keep_original_text(snapshot):
    labels = {s["key"]: s["label"] for s in snapshot["subjects"]}
    assert labels["subject:space_opera"] == "Space Opera"
    assert labels["subject:science_fiction"] == "Science fiction"


def test_t1_a1_work_fields_title_year_languages_authors(snapshot):
    works = {w["key"]: w for w in snapshot["works"]}
    assert works["OL1W"]["title"] == "Alpha Saga"
    assert works["OL1W"]["first_year"] == 2023
    assert works["OL1W"]["languages"] == ["eng"]
    assert works["OL1W"]["authors"] == ["Ada Writer"]
    assert works["OL2W"]["first_year"] == 2022
    assert set(works["OL2W"]["languages"]) == {"eng", "ita"}
    assert works["OL2W"]["authors"] == ["Ada Writer", "Bruno Pen"]
    assert works["OL4W"]["languages"] == []


def test_t1_a1_blurb_from_description_string_and_text_object(snapshot):
    works = {w["key"]: w for w in snapshot["works"]}
    assert works["OL1W"]["blurb"] == "A saga of stars and ships."
    assert works["OL2W"]["blurb"] == "A harbor town and its secrets."


def test_t1_a1_neutral_derived_fields(snapshot):
    for w in snapshot["works"]:
        assert w["genre"] == "other"
        raw = base64.b64decode(w["emb"])
        assert raw == bytes(384)
    assert snapshot["embedding"]["dim"] == 384


def test_t1_a1_degrees_and_max_work_degree_match_edges(snapshot):
    edges = snapshot["edges"]
    per_work = {}
    per_b = {}
    for kind in edges.values():
        for work, b in kind:
            per_work[work] = per_work.get(work, 0) + 1
            per_b[b] = per_b.get(b, 0) + 1
    assert snapshot["max_work_degree"] == max(per_work.values())
    for group in ("authors", "subjects", "lists"):
        for node in snapshot[group]:
            assert node["degree"] == per_b[node["key"]]


def test_t1_a1_rl_out_is_accepted_and_writes_nothing(build):
    rl = build["rl"]
    assert not rl.exists() or list(rl.iterdir()) == []
