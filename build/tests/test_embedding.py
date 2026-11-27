import base64
import gzip
import json
import shutil
from pathlib import Path

import numpy as np
import pytest

from tests.fake_encoder import fake_encode

FIXTURES = Path(__file__).resolve().parent / "fixtures"
VERSION = "ol-2022-2026-v1"
TITLES_AND_DESCRIPTIONS = {
    "OL1W": ("Alpha Saga", "A saga of stars and ships."),
    "OL3W": ("Gamma Garden", "Gardens through the seasons."),
}


def _run(tmp_path, encode):
    from olbuild.cli import main

    dumps = tmp_path / "dumps"
    dumps.mkdir()
    for kind in ("works", "editions", "authors", "lists"):
        shutil.copy(FIXTURES / f"{kind}.txt.gz", dumps / f"ol_dump_{kind}_2026-10-31.txt.gz")
    out = tmp_path / "out"
    code = main(
        [
            "build",
            "--dumps", str(dumps),
            "--out", str(out),
            "--rl-out", str(tmp_path / "rl"),
            "--stats-out", str(tmp_path / "stats" / "stats.json"),
        ],
        encode=encode,
    )
    with gzip.open(out / VERSION / "snapshot.json.gz", "rt", encoding="utf-8") as fh:
        return code, json.load(fh)


@pytest.fixture(scope="module")
def recorded(tmp_path_factory):
    calls = []

    def encode(texts, prefix):
        calls.append((list(texts), prefix))
        return fake_encode(texts, prefix)

    code, snapshot = _run(tmp_path_factory.mktemp("t6_build"), encode)
    return {"code": code, "snapshot": snapshot, "calls": calls}


def test_t6_a1_every_work_has_decodable_vector_with_declared_dim_and_unit_norm(recorded):
    snapshot = recorded["snapshot"]
    dim = snapshot["embedding"]["dim"]
    assert recorded["code"] == 0
    assert snapshot["works"]
    for work in snapshot["works"]:
        raw = base64.b64decode(work["emb"])
        assert len(raw) == dim
        vector = np.frombuffer(raw, dtype=np.int8).astype(np.float64) / 127
        assert np.linalg.norm(vector) == pytest.approx(1.0, abs=0.05)


def test_t6_a1_vectors_differ_between_works(recorded):
    embs = {w["emb"] for w in recorded["snapshot"]["works"]}
    assert len(embs) == len(recorded["snapshot"]["works"])


def test_t6_a2_header_reports_model_dim_and_prefixes(recorded):
    header = recorded["snapshot"]["embedding"]
    assert header["model"] == "intfloat/multilingual-e5-small"
    assert header["dim"] == 384
    assert header["prefix_query"] == "query: "
    assert header["prefix_passage"] == "passage: "


def test_t6_a2_embedded_text_is_title_plus_description_with_passage_prefix(recorded):
    passage_calls = [(t, p) for t, p in recorded["calls"] if "passage:" in p]
    assert passage_calls
    texts = []
    for batch, prefix in passage_calls:
        assert prefix == "passage: "
        texts.extend(batch)
    assert len(texts) == len(recorded["snapshot"]["works"])
    for title, description in TITLES_AND_DESCRIPTIONS.values():
        matching = [t for t in texts if title in t and description in t]
        assert len(matching) == 1
        assert matching[0].index(title) < matching[0].index(description)


@pytest.mark.slow
def test_t6_a3_real_model_builds_vectors_without_errors(tmp_path):
    from sentence_transformers import SentenceTransformer

    model = SentenceTransformer("intfloat/multilingual-e5-small")

    def encode(texts, prefix):
        return model.encode([prefix + t for t in texts], normalize_embeddings=True)

    code, snapshot = _run(tmp_path, encode)
    assert code == 0
    assert snapshot["embedding"]["model"] == "intfloat/multilingual-e5-small"
    for work in snapshot["works"]:
        raw = base64.b64decode(work["emb"])
        assert len(raw) == 384
        assert any(raw)
