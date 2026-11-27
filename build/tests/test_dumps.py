import json

from conftest import edition_row, work_row, write_dump
from olbuild.dumps import DumpStats, iter_records
from olbuild.parse import attach_editions, parse_works


def _bad_rows():
    return [
        "\t".join(["/type/work", "/works/OL8W", "1", json.dumps({"key": "/works/OL8W"})]),
        "\t".join(["/type/work", "/works/OL9W", "1", "2026-10-01T00:00:00", "{not json"]),
    ]


def test_t3_a4_iter_records_skips_bad_rows_and_counts_them(tmp_path):
    path = write_dump(
        tmp_path / "ol_dump_works.txt.gz",
        [work_row("OL1W"), *_bad_rows(), work_row("OL2W")],
    )
    stats = DumpStats()
    records = list(iter_records(path, stats))
    assert [r["key"] for r in records] == ["/works/OL1W", "/works/OL2W"]
    assert stats.skipped == 2
    assert stats.skipped_by_file == {"ol_dump_works.txt.gz": 2}
    assert stats.rows >= 4


def test_t3_a4_parsers_survive_bad_rows(tmp_path):
    stats = DumpStats()
    works = parse_works(
        write_dump(tmp_path / "ol_dump_works.txt.gz", [work_row("OL1W"), *_bad_rows(), work_row("OL2W")]),
        stats,
    )
    attach_editions(
        write_dump(
            tmp_path / "ol_dump_editions.txt.gz",
            [edition_row("OL1M", "OL1W", "2024"), *_bad_rows()],
        ),
        works,
        stats,
    )
    assert set(works) == {"OL1W", "OL2W"}
    assert works["OL1W"].years == [2024]
    assert stats.skipped == 4
    assert stats.skipped_by_file == {"ol_dump_works.txt.gz": 2, "ol_dump_editions.txt.gz": 2}


def test_t3_a4_build_counts_skipped_rows_in_stats_json(run_build):
    result = run_build(
        works=[work_row("OL1W"), *_bad_rows(), work_row("OL2W")],
        editions=[
            edition_row("OL1M", "OL1W", "2024"),
            *_bad_rows(),
            edition_row("OL2M", "OL2W", "2025"),
        ],
    )
    assert result["code"] == 0
    stats = result["stats"]
    assert stats["dump_rows_skipped"] > 0
    by_file = stats["dump_rows_skipped_by_file"]
    assert any("works" in name and count == 2 for name, count in by_file.items())
    assert any("editions" in name and count >= 2 for name, count in by_file.items())
    assert {w["key"] for w in result["snapshot"]["works"]} == {"OL1W", "OL2W"}
