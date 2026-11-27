import gzip
import json
from pathlib import Path

import pytest

DUMP_DATE = "2026-10-31"
GOOD_SUBJECTS = ["Alpha topic", "Beta topic", "Gamma topic"]


def write_dump(path: Path, lines: list[str]) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "wb") as raw:
        with gzip.GzipFile(filename="", mode="wb", fileobj=raw, mtime=0) as gz:
            gz.write(("\n".join(lines) + "\n").encode("utf-8"))
    return path


def row(kind: str, key: str, record: dict) -> str:
    return "\t".join([f"/type/{kind}", key, "1", "2026-10-01T00:00:00", json.dumps(record)])


def work_row(key: str, authors=(), description="A description.", subjects=None, first_publish_date=None) -> str:
    record = {
        "key": f"/works/{key}",
        "title": f"Title {key}",
        "subjects": GOOD_SUBJECTS if subjects is None else subjects,
        "authors": [{"author": {"key": f"/authors/{a}"}} for a in authors],
    }
    if description is not None:
        record["description"] = description
    if first_publish_date is not None:
        record["first_publish_date"] = first_publish_date
    return row("work", f"/works/{key}", record)


def edition_row(key: str, work: str, publish_date=None, languages=()) -> str:
    record = {
        "key": f"/books/{key}",
        "works": [{"key": f"/works/{work}"}],
        "languages": [{"key": f"/languages/{lang}"} for lang in languages],
    }
    if publish_date is not None:
        record["publish_date"] = publish_date
    return row("edition", f"/books/{key}", record)


def author_row(key: str, name: str) -> str:
    return row("author", f"/authors/{key}", {"key": f"/authors/{key}", "name": name})


def list_row(key: str, seeds: list[str], name: str = "A list") -> str:
    return row(
        "list",
        f"/people/t/lists/{key}",
        {"key": f"/people/t/lists/{key}", "name": name, "seeds": [{"key": s} for s in seeds]},
    )


@pytest.fixture
def make_dumps(tmp_path):
    def make(works=(), editions=(), authors=(), lists=()) -> Path:
        dumps = tmp_path / "dumps"
        for kind, lines in (("works", works), ("editions", editions), ("authors", authors), ("lists", lists)):
            write_dump(dumps / f"ol_dump_{kind}_{DUMP_DATE}.txt.gz", list(lines))
        return dumps

    return make


@pytest.fixture
def run_build(tmp_path, make_dumps):
    def run(works=(), editions=(), authors=(), lists=()) -> dict:
        from olbuild.cli import main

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
        snap_path = out / "ol-2022-2026-v1" / "snapshot.json.gz"
        snapshot = None
        if snap_path.exists():
            with gzip.open(snap_path, "rt", encoding="utf-8") as fh:
                snapshot = json.load(fh)
        stats = json.loads(stats_path.read_text()) if stats_path.exists() else None
        return {"code": code, "snapshot": snapshot, "stats": stats}

    return run
