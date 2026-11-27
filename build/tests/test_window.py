import gzip
import json
import random

import pytest

from conftest import DUMP_DATE, author_row, edition_row, work_row, write_dump
from fake_encoder import fake_encode

PARAMS = {"min_df": 1, "max_df": 1.0}
YEARS = (2022, 2023, 2024, 2025, 2026)
PER_YEAR = 12


def _counts(per_year=10):
    return lambda first_year: per_year * (2026 - first_year + 1)


def _words(rng, n):
    return " ".join("".join(rng.choice("abcdefghijklmnopqrstuvwxyz") for _ in range(7)) for _ in range(n))


def _scenario(years=YEARS, per_year=PER_YEAR):
    rng = random.Random(7)
    works, editions, authors = [], [], []
    for year in years:
        for i in range(per_year):
            key = f"Y{year}N{i}"
            authors.append(author_row(f"A{key}", f"Author {key}"))
            works.append(
                work_row(
                    key,
                    authors=[f"A{key}"],
                    description=_words(rng, 40),
                    subjects=["Alpha topic", "Beta topic", _words(rng, 2)],
                )
            )
            editions.append(edition_row(f"E{key}", key, publish_date=str(year)))
    return works, editions, authors


def reading_log_row(work_key, shelf="Already Read", edition="\\N", date="2026-08-28"):
    return "\t".join([f"/works/{work_key}", edition, shelf, date])


def _build(tmp_path, make_dumps, extra=(), encode=fake_encode, scenario=None, reading_log=None):
    from olbuild.cli import main

    works, editions, authors = scenario or _scenario()
    dumps = make_dumps(works, editions, authors, [])
    out = tmp_path / "out"
    stats_path = tmp_path / "stats" / "stats.json"
    argv = [
        "build",
        "--dumps", str(dumps),
        "--out", str(out),
        "--rl-out", str(tmp_path / "rl"),
        "--stats-out", str(stats_path),
        *extra,
    ]
    if reading_log is not None:
        path = write_dump(tmp_path / f"ol_dump_reading-log_{DUMP_DATE}.txt.gz", reading_log)
        argv += ["--reading-log", str(path)]
    code = main(argv, encode=encode, vectorizer_params=PARAMS)
    return {
        "code": code,
        "out": out,
        "stats": json.loads(stats_path.read_text()) if stats_path.exists() else None,
    }


def test_t9_a1_finestra_candidata_poi_pruning_e_nome_versione():
    from olbuild.window import choose_first_year

    asked, pruned_asked = [], []

    def count(first_year):
        asked.append(first_year)
        return _counts()(first_year)

    def pruned_count(first_year):
        pruned_asked.append(first_year)
        return _counts()(first_year)

    first_year = choose_first_year(count, pruned_count, node_limit=35, max_years=5)
    assert first_year == 2024
    assert 2023 in pruned_asked
    assert 2021 not in asked + pruned_asked
    assert 2022 not in pruned_asked


def test_t9_a1_versione_ol_2024_2026_v1():
    from olbuild.cli import version_name
    from olbuild.window import choose_first_year

    first_year = choose_first_year(_counts(), _counts(), node_limit=35, max_years=5)
    assert version_name(first_year) == "ol-2024-2026-v1"


def test_t9_a1_il_primo_anno_non_scende_sotto_il_massimo_di_anni():
    from olbuild.window import choose_first_year

    asked = []

    def count(first_year):
        asked.append(first_year)
        return 1

    assert choose_first_year(count, count, node_limit=1000, max_years=3) == 2024
    assert min(asked) >= 2024


def test_t9_a1_build_non_include_work_prima_della_finestra(tmp_path, make_dumps):
    result = _build(tmp_path, make_dumps, ["--max-years", "3"])
    assert result["code"] == 0
    assert result["stats"]["window"] == [2024, 2026]
    assert result["stats"]["version"] == "ol-2024-2026-v1"
    assert result["stats"]["works"] == 3 * PER_YEAR


def test_t9_a1_build_scende_di_un_anno_se_il_pruning_supera_node_limit(tmp_path, make_dumps):
    wide = _build(tmp_path / "wide", make_dumps_for(tmp_path / "wide"))
    assert wide["stats"]["window"] == [2022, 2026]
    limit = wide["stats"]["nodes"] - 1
    narrow = _build(tmp_path / "narrow", make_dumps_for(tmp_path / "narrow"), ["--node-limit", str(limit)])
    assert narrow["code"] == 0
    assert narrow["stats"]["window"][0] > 2022
    assert narrow["stats"]["nodes"] <= limit


def make_dumps_for(base):
    def make(works=(), editions=(), authors=(), lists=()):
        dumps = base / "dumps"
        for kind, lines in (("works", works), ("editions", editions), ("authors", authors), ("lists", lists)):
            write_dump(dumps / f"ol_dump_{kind}_{DUMP_DATE}.txt.gz", list(lines))
        return dumps

    return make


class RecordingEncoder:
    def __init__(self):
        self.calls = []

    def __call__(self, texts, prefix):
        self.calls.append((prefix, tuple(texts)))
        return fake_encode(texts, prefix)

    def encoded(self):
        return [(prefix, text) for prefix, texts in self.calls for text in texts]


def _size_mb(tmp_path, max_years):
    base = tmp_path / f"size{max_years}"
    result = _build(base, make_dumps_for(base), ["--max-years", str(max_years)])
    return result["stats"]["snapshot_bytes"] / 1_000_000


def test_t9_a2_snapshot_oltre_il_limite_scende_di_un_anno(tmp_path):
    wide_mb = _size_mb(tmp_path, 5)
    narrow_mb = _size_mb(tmp_path, 4)
    assert narrow_mb < wide_mb
    limit = (wide_mb + narrow_mb) / 2
    base = tmp_path / "limited"
    result = _build(base, make_dumps_for(base), ["--size-limit", str(limit)])
    assert result["code"] == 0
    assert result["stats"]["window"] == [2023, 2026]
    assert result["stats"]["version"] == "ol-2023-2026-v1"
    assert result["stats"]["snapshot_bytes"] / 1_000_000 <= limit
    assert (result["out"] / "ol-2023-2026-v1" / "snapshot.json.gz").exists()
    assert json.loads((result["out"] / "current.json").read_text())["version"] == "ol-2023-2026-v1"


def test_t9_a2_discesa_di_un_anno_non_ricalcola_embedding_e_lda(tmp_path, monkeypatch):
    import olbuild.cli as cli

    wide_mb = _size_mb(tmp_path, 5)
    narrow_mb = _size_mb(tmp_path, 4)
    limit = (wide_mb + narrow_mb) / 2

    def measure(name, extra):
        base = tmp_path / name
        encoder = RecordingEncoder()
        topic_calls = []
        original = cli.work_topics

        def spy(*args, **kwargs):
            topic_calls.append(1)
            return original(*args, **kwargs)

        monkeypatch.setattr(cli, "work_topics", spy)
        result = _build(base, make_dumps_for(base), extra, encode=encoder)
        monkeypatch.setattr(cli, "work_topics", original)
        return result, encoder, topic_calls

    unconstrained, enc_a, lda_a = measure("free", [])
    limited, enc_b, lda_b = measure("limited", ["--size-limit", str(limit)])
    assert unconstrained["stats"]["window"] == [2022, 2026]
    assert limited["stats"]["window"] == [2023, 2026]
    assert len(lda_b) == 1
    assert len(lda_a) == 1
    encoded = enc_b.encoded()
    assert len(encoded) == len(set(encoded))
    assert sorted(encoded) == sorted(enc_a.encoded())


def test_t9_a3_reading_log_tiene_solo_i_work_presenti(tmp_path, make_dumps):
    kept = [f"Y2025N{i}" for i in range(4)] + [f"Y2026N{i}" for i in range(3)]
    log = [reading_log_row(k) for k in kept] + [reading_log_row(k, shelf="Want to Read") for k in kept[:2]]
    log.append(reading_log_row("OL999NOTINGRAPHW"))
    result = _build(tmp_path, make_dumps, reading_log=log)
    assert result["code"] == 0
    assert result["stats"]["works"] == len(kept)


def test_t9_a3_senza_reading_log_i_work_restano_tutti(tmp_path, make_dumps):
    result = _build(tmp_path, make_dumps)
    assert result["stats"]["works"] == len(YEARS) * PER_YEAR


def test_t9_a3_reading_log_con_chiave_edition_valorizzata(tmp_path, make_dumps):
    log = [reading_log_row("Y2026N0", edition="/books/EY2026N0"), reading_log_row("Y2026N1")]
    result = _build(tmp_path, make_dumps, reading_log=log)
    assert result["stats"]["works"] == 2


def test_t9_a4_limiti_impossibili_fermano_la_build_con_i_conteggi():
    from olbuild.window import choose_first_year

    with pytest.raises(Exception) as err:
        choose_first_year(_counts(), _counts(), node_limit=5, max_years=5)
    message = str(err.value)
    assert "20" in message


def test_t9_a4_build_si_ferma_con_errore_e_nessuno_snapshot(tmp_path, make_dumps, capsys):
    log = [reading_log_row(f"Y{y}N{i}") for y in YEARS for i in range(PER_YEAR)]
    result = _build(tmp_path, make_dumps, ["--node-limit", "5"], reading_log=log)
    assert result["code"] != 0
    assert not (result["out"] / "current.json").exists()
    assert not list(result["out"].glob("*/snapshot.json.gz")) if result["out"].exists() else True
    err = capsys.readouterr().err
    assert "5" in err
    assert any(ch.isdigit() for ch in err.replace("5", ""))
