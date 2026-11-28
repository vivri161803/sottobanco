import gzip
import json
import shutil
import sys

from conftest import DUMP_DATE, write_dump
from fake_encoder import fake_encode
from test_window import PARAMS, _scenario


def _build(base, extra=()):
    from olbuild.cli import main

    works, editions, authors = _scenario()
    dumps = base / "dumps"
    for kind, lines in (("works", works), ("editions", editions), ("authors", authors), ("lists", [])):
        write_dump(dumps / f"ol_dump_{kind}_{DUMP_DATE}.txt.gz", list(lines))
    out = base / "out"
    stats_path = base / "stats" / "stats.json"
    code = main(
        [
            "build",
            "--dumps", str(dumps),
            "--out", str(out),
            "--rl-out", str(base / "rl"),
            "--stats-out", str(stats_path),
            *extra,
        ],
        encode=fake_encode,
        vectorizer_params=PARAMS,
    )
    stats = json.loads(stats_path.read_text()) if stats_path.exists() else None
    return {"code": code, "out": out, "rl": base / "rl", "stats": stats}


def _snapshot(result):
    version = result["stats"]["version"]
    with gzip.open(result["out"] / version / "snapshot.json.gz", "rt", encoding="utf-8") as fh:
        return json.load(fh)


def _open_counts(path):
    import relate

    conn = relate.connect(str(path), read_only=True)
    try:
        works = conn.execute("MATCH (w:Work) RETURN count(w) AS n").single()["n"]
        edges = conn.execute("MATCH (:Work)-[r]->() RETURN count(r) AS n").single()["n"]
    finally:
        conn.close()
    return works, edges


def _plain_rl(result, tmp_path):
    version = result["stats"]["version"]
    plain = result["rl"] / f"{version}.rl"
    if plain.exists():
        return plain
    target = tmp_path / "unzipped" / f"{version}.rl"
    target.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(result["rl"] / f"{version}.rl.gz", "rb") as src, open(target, "wb") as dst:
        shutil.copyfileobj(src, dst)
    return target


def test_t11_a1_build_scrive_il_file_rl_con_il_nome_della_versione(tmp_path):
    result = _build(tmp_path)
    assert result["code"] == 0
    version = result["stats"]["version"]
    assert (result["rl"] / f"{version}.rl").is_file()
    assert not (result["rl"] / f"{version}.rl.gz").exists()


def test_t11_a1_query_sul_rl_restituisce_libri_e_archi_dello_snapshot(tmp_path):
    result = _build(tmp_path)
    snapshot = _snapshot(result)
    expected_edges = sum(len(edges) for edges in snapshot["edges"].values())
    works, edges = _open_counts(result["rl"] / f"{result['stats']['version']}.rl")
    assert works == len(snapshot["works"])
    assert edges == expected_edges
    assert works > 0 and edges > 0


def test_t11_a1_statistiche_riportano_il_file_scritto(tmp_path):
    result = _build(tmp_path)
    version = result["stats"]["version"]
    rl = result["stats"]["rl"]
    assert rl["written"] is True
    assert rl["path"] == f"{version}.rl"
    assert rl["compressed"] is False
    assert rl["bytes"] == (result["rl"] / f"{version}.rl").stat().st_size


def test_t11_a1_il_rl_contiene_la_versione_del_catalogo(tmp_path):
    import relate

    result = _build(tmp_path)
    version = result["stats"]["version"]
    conn = relate.connect(str(result["rl"] / f"{version}.rl"), read_only=True)
    try:
        row = conn.execute("MATCH (v:CatalogVersion) RETURN v.version AS version").single()
    finally:
        conn.close()
    assert row["version"] == version


def test_t11_a2_rl_oltre_il_limite_viene_compresso_con_stessa_finestra(tmp_path, monkeypatch):
    import olbuild.make_rl as make_rl

    reference = _build(tmp_path / "ref")
    version = reference["stats"]["version"]
    raw_size = (reference["rl"] / f"{version}.rl").stat().st_size
    gz_path = tmp_path / "ref.gz"
    with open(reference["rl"] / f"{version}.rl", "rb") as src, gzip.open(gz_path, "wb") as dst:
        shutil.copyfileobj(src, dst)
    gz_size = gz_path.stat().st_size
    assert gz_size < raw_size
    limit = (gz_size + raw_size) // 2
    monkeypatch.setattr(make_rl, "RL_SIZE_LIMIT_BYTES", limit)

    result = _build(tmp_path / "limited")
    assert result["code"] == 0
    assert result["stats"]["window"] == reference["stats"]["window"]
    assert result["stats"]["version"] == version
    assert (result["rl"] / f"{version}.rl.gz").is_file()
    assert not (result["rl"] / f"{version}.rl").exists()
    assert (result["rl"] / f"{version}.rl.gz").stat().st_size <= limit
    rl = result["stats"]["rl"]
    assert rl["written"] is True
    assert rl["path"] == f"{version}.rl.gz"
    assert rl["compressed"] is True
    assert rl["bytes"] == (result["rl"] / f"{version}.rl.gz").stat().st_size


def test_t11_a2_rl_compresso_si_apre_e_ha_gli_stessi_conteggi(tmp_path, monkeypatch):
    import olbuild.make_rl as make_rl

    monkeypatch.setattr(make_rl, "RL_SIZE_LIMIT_BYTES", 1_000_000)
    reference = _build(tmp_path / "ref")
    version = reference["stats"]["version"]
    raw_size = (reference["rl"] / f"{version}.rl").stat().st_size
    monkeypatch.setattr(make_rl, "RL_SIZE_LIMIT_BYTES", raw_size - 1)

    result = _build(tmp_path / "limited")
    snapshot = _snapshot(result)
    works, edges = _open_counts(_plain_rl(result, tmp_path))
    assert works == len(snapshot["works"])
    assert edges == sum(len(e) for e in snapshot["edges"].values())


def test_t11_a2_anche_compresso_oltre_il_limite_la_build_scende_di_un_anno(tmp_path, monkeypatch):
    import olbuild.make_rl as make_rl

    def gz_size_of(result):
        version = result["stats"]["version"]
        data = (result["rl"] / f"{version}.rl").read_bytes()
        return len(gzip.compress(data))

    wide = _build(tmp_path / "wide")
    narrow = _build(tmp_path / "narrow", ["--max-years", "4"])
    wide_gz = gz_size_of(wide)
    narrow_gz = gz_size_of(narrow)
    assert narrow_gz < wide_gz
    limit = (wide_gz + narrow_gz) // 2
    monkeypatch.setattr(make_rl, "RL_SIZE_LIMIT_BYTES", limit)

    result = _build(tmp_path / "limited")
    assert result["code"] == 0
    assert result["stats"]["window"] == [2023, 2026]
    version = result["stats"]["version"]
    assert version == "ol-2023-2026-v1"
    assert json.loads((result["out"] / "current.json").read_text())["version"] == version
    produced = result["rl"] / f"{version}.rl.gz"
    if not produced.exists():
        produced = result["rl"] / f"{version}.rl"
    assert produced.stat().st_size <= limit
    assert not (result["rl"] / "ol-2022-2026-v1.rl").exists()
    assert not (result["rl"] / "ol-2022-2026-v1.rl.gz").exists()
    snapshot = _snapshot(result)
    works, edges = _open_counts(_plain_rl(result, tmp_path))
    assert works == len(snapshot["works"])
    assert edges == sum(len(e) for e in snapshot["edges"].values())


def test_t11_a3_senza_strumento_nativo_nessun_rl_e_la_build_non_fallisce(tmp_path, monkeypatch):
    monkeypatch.setitem(sys.modules, "relate", None)
    result = _build(tmp_path)
    assert result["code"] == 0
    assert not list(result["rl"].glob("*.rl*")) if result["rl"].exists() else True
    assert (result["out"] / "current.json").exists()
    version = result["stats"]["version"]
    assert (result["out"] / version / "snapshot.json.gz").exists()


def test_t11_a3_le_statistiche_segnalano_l_assenza_del_rl(tmp_path, monkeypatch):
    monkeypatch.setitem(sys.modules, "relate", None)
    result = _build(tmp_path)
    rl = result["stats"]["rl"]
    assert rl["written"] is False
    assert isinstance(rl["reason"], str) and rl["reason"].strip()
