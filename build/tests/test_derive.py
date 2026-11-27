import gzip
import json
import math
import sys

import numpy as np

from conftest import DUMP_DATE, author_row, edition_row, work_row, write_dump
from fake_encoder import fake_encode


def _angle_encoder(angles: dict[str, float]):
    def encode(texts, prefix):
        return np.array([[math.cos(math.radians(angles[t])), math.sin(math.radians(angles[t]))] for t in texts])

    return encode


def _build(tmp_path, name, works, encode):
    from olbuild.cli import main

    dumps = tmp_path / name / "dumps"
    wl = [work_row(k, authors=["OL1A"], subjects=s) for k, s in works.items()]
    wl.append(work_row("OL900W", authors=["OL1A"], subjects=["Companion one", "Companion two", "Companion three"]))
    el = [edition_row(f"{k}M", k, publish_date="2025") for k in [*works, "OL900W"]]
    al = [author_row("OL1A", "Shared Author")]
    for kind, lines in (("works", wl), ("editions", el), ("authors", al), ("lists", [])):
        write_dump(dumps / f"ol_dump_{kind}_{DUMP_DATE}.txt.gz", lines)
    out = tmp_path / name / "out"
    code = main(
        [
            "build",
            "--dumps", str(dumps),
            "--out", str(out),
            "--rl-out", str(tmp_path / name / "rl"),
            "--stats-out", str(tmp_path / name / "stats.json"),
        ],
        encode=encode,
    )
    assert code == 0
    with gzip.open(out / "ol-2022-2026-v1" / "snapshot.json.gz", "rt", encoding="utf-8") as fh:
        return json.load(fh)


def _genres(snapshot):
    return {w["key"]: w["genre"] for w in snapshot["works"]}


def test_t4_a1_science_fiction_e_space_opera_vanno_a_scifi_con_encoder_finto():
    from olbuild.derive import subject_genres

    result = subject_genres(["Science fiction", "Space opera"], fake_encode)
    assert result == {"Science fiction": "scifi", "Space opera": "scifi"}


def test_t4_a1_nessun_modello_scaricato():
    from olbuild.derive import subject_genres

    subject_genres(["Science fiction", "Space opera"], fake_encode)
    assert "sentence_transformers" not in sys.modules


def test_t4_a1_work_con_due_scifi_e_un_fantasy_e_scifi():
    from olbuild.derive import work_genre

    assert work_genre(["scifi", "fantasy", "scifi"]) == "scifi"


def test_t4_a1_parita_nel_work_vince_il_primo_nella_tabella():
    from olbuild.derive import work_genre

    assert work_genre(["fantasy", "scifi"]) == "scifi"


def test_t4_a1_build_assegna_scifi_al_work(tmp_path):
    snap = _build(tmp_path, "a1", {"OL1W": ["Science fiction", "Space opera", "Fantasy"]}, fake_encode)
    assert _genres(snap)["OL1W"] == "scifi"


def test_t4_a1_build_work_misto_due_scifi_un_fantasy(tmp_path):
    snap = _build(tmp_path, "a1b", {"OL1W": ["Science fiction", "Space opera", "Dragons"]}, fake_encode)
    assert _genres(snap)["OL1W"] == "scifi"


def test_t4_a2_work_senza_subject_con_genere_e_other():
    from olbuild.derive import work_genre

    assert work_genre([None, None]) == "other"
    assert work_genre([]) == "other"


def test_t4_a2_subject_senza_corrispondenza_nessun_genere():
    from olbuild.derive import subject_genres

    labels = ["Alpha topic", "Beta topic", "Gamma topic"]
    assert subject_genres(labels, fake_encode) == {label: None for label in labels}
    assert subject_genres(labels, None) == {label: None for label in labels}


def test_t4_a2_build_work_senza_corrispondenze_e_other(tmp_path):
    snap = _build(tmp_path, "a2", {"OL1W": ["Alpha topic", "Beta topic", "Gamma topic"]}, fake_encode)
    assert _genres(snap)["OL1W"] == "other"


def test_t4_a2_build_senza_encoder_e_other(tmp_path):
    snap = _build(tmp_path, "a2n", {"OL1W": ["Alpha topic", "Beta topic", "Gamma topic"]}, None)
    assert _genres(snap)["OL1W"] == "other"


def test_t4_a3_magical_realism_nessuna_parola_chiave():
    from olbuild.derive import keyword_genre

    assert keyword_genre("Magical realism") is None


def test_t4_a3_magic_intera_va_a_fantasy():
    from olbuild.derive import keyword_genre

    assert keyword_genre("Magic") == "fantasy"
    assert keyword_genre("Black magic stories") == "fantasy"


def test_t4_a3_frasi_intere_normalizzate_come_le_etichette():
    from olbuild.derive import keyword_genre

    assert keyword_genre("Science-Fiction") == "scifi"
    assert keyword_genre("SPACE OPERA") == "scifi"


def test_t4_a3_parita_vince_il_genere_prima_nella_tabella():
    from olbuild.derive import keyword_genre

    assert keyword_genre("fantasy romance") == "fantasy"
    assert keyword_genre("crime and science fiction") == "crime"


def test_t4_a3_con_encoder_finto_magical_realism_resta_senza_genere():
    from olbuild.derive import subject_genres

    assert subject_genres(["Magical realism"], fake_encode) == {"Magical realism": None}
    assert subject_genres(["Magical realism"], None) == {"Magical realism": None}


def test_t4_a3_senza_encoder_usa_solo_parole_chiave():
    from olbuild.derive import subject_genres

    assert subject_genres(["Science fiction"], None) == {"Science fiction": "scifi"}


def test_t4_a4_maiuscole_diverse_un_solo_subject():
    from olbuild.derive import merge_subjects

    for encode in (None, fake_encode):
        merged = merge_subjects({"Space Opera": 1, "space opera": 1}, encode)
        assert set(merged) == {"Space Opera", "space opera"}
        assert {key for key, _ in merged.values()} == {"subject:space_opera"}
        assert len({label for _, label in merged.values()}) == 1


def test_t4_a4_label_piu_frequente_e_a_parita_prima_alfabetica():
    from olbuild.derive import merge_subjects

    frequent = merge_subjects({"Space Opera": 1, "space opera": 3}, None)
    assert frequent["Space Opera"] == ("subject:space_opera", "space opera")
    tie = merge_subjects({"space opera": 2, "Space Opera": 2}, None)
    assert tie["space opera"][1] == "Space Opera"


def test_t4_a4_chiave_con_spazi_sostituiti():
    from olbuild.derive import merge_subjects

    merged = merge_subjects({"Science fiction!": 1}, None)
    assert merged["Science fiction!"][0] == "subject:science_fiction"


def test_t4_a4_fusione_con_coseno_e_transitiva():
    from olbuild.derive import merge_subjects

    encode = _angle_encoder({"aaa": 0.0, "bbb": 17.0, "ccc": 34.0, "zzz": 90.0})
    merged = merge_subjects({"aaa": 1, "bbb": 5, "ccc": 1, "zzz": 1}, encode)
    assert merged["aaa"] == merged["bbb"] == merged["ccc"] == ("subject:bbb", "bbb")
    assert merged["zzz"] == ("subject:zzz", "zzz")


def test_t4_a4_senza_encoder_non_fonde_etichette_diverse():
    from olbuild.derive import merge_subjects

    merged = merge_subjects({"aaa": 1, "bbb": 1}, None)
    assert merged["aaa"][0] == "subject:aaa"
    assert merged["bbb"][0] == "subject:bbb"


def test_t4_a4_due_build_stessi_dump_stessa_chiave(tmp_path):
    works = {
        "OL1W": ["Space Opera", "Alpha topic", "Beta topic"],
        "OL2W": ["space opera", "Gamma topic", "Beta topic"],
    }
    first = _build(tmp_path, "run1", works, fake_encode)
    second = _build(tmp_path, "run2", works, fake_encode)
    keys1 = [s["key"] for s in first["subjects"]]
    keys2 = [s["key"] for s in second["subjects"]]
    assert keys1 == keys2
    assert keys1.count("subject:space_opera") == 1
    assert [e for e in first["edges"]["HAS_SUBJECT"] if e[1] == "subject:space_opera"] == [
        ["OL1W", "subject:space_opera"],
        ["OL2W", "subject:space_opera"],
    ]
