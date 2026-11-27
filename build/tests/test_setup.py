from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]

REQUIRED_IGNORES = [
    "build/out/",
    "build/dumps/",
    "build/.venv/",
    "__pycache__/",
    ".pytest_cache/",
    "web/node_modules/",
    "web/dist/",
    "web/public/ort/",
]


def test_t0_a3_gitignore_excludes_generated_paths():
    lines = {line.strip() for line in (REPO_ROOT / ".gitignore").read_text().splitlines()}
    assert [entry for entry in REQUIRED_IGNORES if entry not in lines] == []


def test_t0_a3_olbuild_package_imports():
    import olbuild

    assert olbuild.__name__ == "olbuild"
