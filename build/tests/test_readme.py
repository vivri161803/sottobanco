import re
from pathlib import Path

import pytest

README = Path(__file__).resolve().parents[2] / "README.md"

TITLES = [
    "Storage",
    "Graph model",
    "Getting started",
    "Where the data lives",
    "Browser support",
    "Privacy and local mode",
    "Measurements",
    "Evaluation",
    "Future work",
]


def _text():
    return README.read_text(encoding="utf-8")


def _sections():
    sections = {}
    current = None
    for line in _text().splitlines():
        match = re.match(r"^## (.+?)\s*$", line)
        if match:
            current = match.group(1)
            sections[current] = []
        elif current is not None:
            sections[current].append(line)
    return {k: "\n".join(v) for k, v in sections.items()}


def _section(title):
    sections = _sections()
    assert title in sections, f"missing section: ## {title}"
    return sections[title]


def test_t52_a1_readme_exists_with_sections_in_order():
    assert README.is_file()
    titles = [t for t in _sections() if t in TITLES]
    assert titles == TITLES


def test_t52_a1_storage_mentions_relate_opfs_and_store():
    body = _section("Storage")
    assert "Relate" in body
    assert "OPFS" in body
    assert "opfs://books" in body


def test_t52_a1_graph_model_nodes_relations_and_user_subgraph():
    body = _section("Graph model")
    for word in [
        "Work",
        "Author",
        "Subject",
        "List",
        "WRITTEN_BY",
        "HAS_SUBJECT",
        "IN_LIST",
        "Session",
        "Run",
        "Rec",
    ]:
        assert word in body, word


def test_t52_a1_getting_started_build_and_app_commands():
    body = _section("Getting started")
    for word in ["uv", "olbuild", "npm ci", "npm run dev"]:
        assert word in body, word


def test_t52_a1_where_the_data_lives():
    body = _section("Where the data lives")
    assert "web/public/data/" in body
    assert "data/ol-2022-2026-v1.rl.gz" in body


def test_t52_a1_browser_support_chrome_only():
    body = _section("Browser support")
    low = body.lower()
    assert "chrome" in low
    assert re.search(r"not supported|unsupported|only", low)


def test_t52_a2_privacy_services_and_ollama():
    body = _section("Privacy and local mode")
    for word in ["OpenRouter", "Ollama", "OLLAMA_ORIGINS", "Hugging Face", "multilingual-e5-small"]:
        assert word in body, word


def test_t52_a2_privacy_pixie_sends_nothing():
    low = _section("Privacy and local mode").lower()
    assert "pixie" in low
    assert "nothing" in low
    assert "on your device" in low


def test_t52_a3_measurements_snapshot_size_and_first_launch():
    body = _section("Measurements")
    assert "6.0 MB" in body
    assert "first launch" in body.lower()
    assert "7 s" in body


def test_t52_a3_evaluation_table():
    body = _section("Evaluation")
    rows = [ln for ln in body.splitlines() if ln.strip().startswith("|")]
    assert len(rows) >= 5
    header = rows[0]
    assert "Recall@10" in header
    assert re.match(r"^\|[\s:\-|]+\|?$", rows[1].strip())
    for name in ["Pixie", "ToG", "Baseline"]:
        assert any(name in r for r in rows[2:]), name
    pixie = next(r for r in rows[2:] if "Pixie" in r)
    assert "0.406" in pixie


def test_t52_a3_future_work_similarity_and_discarded_variants():
    body = _section("Future work")
    assert "graph similarity" in body.lower()
    found = [v for v in ["KGAT", "HippoRAG", "ToG-3"] if v in body]
    assert len(found) >= 2


@pytest.mark.parametrize("word", [" della ", " perché ", " anche ", " con il ", " per il ", " sono "])
def test_t52_a1_readme_is_in_english(word):
    assert word not in _text().lower()
