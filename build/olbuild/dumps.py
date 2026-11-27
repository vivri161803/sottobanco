import gzip
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path

import orjson


@dataclass
class DumpStats:
    rows: int = 0
    skipped: int = 0
    skipped_by_file: dict[str, int] = field(default_factory=dict)


def iter_records(path: Path, stats: DumpStats | None = None) -> Iterator[dict]:
    with gzip.open(path, "rt", encoding="utf-8", errors="replace") as fh:
        for line in fh:
            columns = line.rstrip("\n").split("\t")
            if stats is not None:
                stats.rows += 1
            if len(columns) != 5:
                _skip(stats, path)
                continue
            try:
                record = orjson.loads(columns[4])
            except orjson.JSONDecodeError:
                _skip(stats, path)
                continue
            if not isinstance(record, dict):
                _skip(stats, path)
                continue
            yield record


def _skip(stats: DumpStats | None, path: Path) -> None:
    if stats is None:
        return
    stats.skipped += 1
    stats.skipped_by_file[path.name] = stats.skipped_by_file.get(path.name, 0) + 1


def find_dump(directory: Path, kind: str) -> Path | None:
    matches = sorted(p for p in directory.glob("*.txt.gz") if kind in p.name)
    return matches[0] if matches else None
