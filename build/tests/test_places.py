import gzip
import json

from conftest import author_row, edition_row, row, write_dump
from fake_encoder import fake_encode

PARAMS = {"min_df": 1, "max_df": 1.0}
PLACES = ["Paris", "Rome", "London", "Berlin", "Madrid", "Vienna"]
TIMES = ["19th century", "Middle Ages", "20th century", "Renaissance", "Roman era", "Victorian era"]
COUNT = 36


def _work(i):
    key = f"W{i}"
    record = {
        "key": f"/works/{key}",
        "title": f"Title {key}",
        "description": f"Description number {i} about distinct things {i * 7}",
        "subjects": ["Alpha topic", "Beta topic", f"Unique topic {i % 9}"],
        "subject_places": [PLACES[i % len(PLACES)], PLACES[(i + 1) % len(PLACES)]],
        "subject_times": [TIMES[i % len(TIMES)], TIMES[(i + 1) % len(TIMES)]],
        "authors": [{"author": {"key": f"/authors/A{i % 12}"}}],
    }
    return key, row("work", f"/works/{key}", record)


def _build(tmp_path, with_places):
    from olbuild.cli import main

    pairs = [_work(i) for i in range(COUNT)]
    works = [w for _, w in pairs]
    editions = [edition_row(f"E{k}", k, publish_date="2025") for k, _ in pairs]
    authors = [author_row(f"A{i}", f"Author {i}") for i in range(12)]
    dumps = tmp_path / "dumps"
    for kind, lines in (("works", works), ("editions", editions), ("authors", authors), ("lists", [])):
        write_dump(dumps / f"ol_dump_{kind}_2026-10-31.txt.gz", lines)
    out = tmp_path / "out"
    argv = [
        "build",
        "--dumps", str(dumps),
        "--out", str(out),
        "--rl-out", str(tmp_path / "rl"),
        "--stats-out", str(tmp_path / "stats" / "stats.json"),
    ]
    if with_places:
        argv.append("--with-places")
    code = main(argv, encode=fake_encode, vectorizer_params=PARAMS)
    snaps = list(out.glob("*/snapshot.json.gz"))
    assert code == 0 and len(snaps) == 1
    with gzip.open(snaps[0], "rt", encoding="utf-8") as fh:
        return json.load(fh)


def _linked_works(snapshot, subject_key):
    return {w for w, s in snapshot["edges"]["HAS_SUBJECT"] if s == subject_key}


def test_t10_a1_con_opzione_subject_place_e_time_collegati_ai_work(tmp_path):
    snapshot = _build(tmp_path, True)
    by_kind = {}
    for s in snapshot["subjects"]:
        by_kind.setdefault(s.get("kind"), []).append(s)
    assert by_kind.get("place")
    assert by_kind.get("time")
    work_keys = {w["key"] for w in snapshot["works"]}
    for kind in ("place", "time"):
        for s in by_kind[kind]:
            assert s["key"].startswith("subject:")
            linked = _linked_works(snapshot, s["key"])
            assert linked and linked <= work_keys
    place_labels = {s["label"] for s in by_kind["place"]}
    time_labels = {s["label"] for s in by_kind["time"]}
    assert place_labels <= set(PLACES)
    assert time_labels <= set(TIMES)
    assert by_kind.get("subject")
    assert all(s["kind"] in ("subject", "place", "time") for s in snapshot["subjects"])


def test_t10_a2_senza_opzione_nessun_kind_e_nessun_luogo_o_epoca(tmp_path):
    snapshot = _build(tmp_path, False)
    assert snapshot["subjects"]
    assert all("kind" not in s for s in snapshot["subjects"])
    labels = {s["label"] for s in snapshot["subjects"]}
    assert not labels & set(PLACES)
    assert not labels & set(TIMES)


def test_t10_a2_snapshot_con_opzione_estende_quello_senza(tmp_path):
    plain = _build(tmp_path / "plain", False)
    rich = _build(tmp_path / "rich", True)
    plain_keys = {s["key"] for s in plain["subjects"]}
    assert plain_keys
    assert len(rich["subjects"]) > len(plain["subjects"])
