import pytest

from conftest import author_row, edition_row, list_row, work_row, write_dump
from olbuild.dumps import DumpStats
from olbuild.parse import (
    attach_editions,
    edition_to_work,
    parse_authors,
    parse_lists,
    parse_works,
    parse_year,
    strip_path,
)
from olbuild.perimeter import in_window


@pytest.mark.parametrize(
    "value,expected",
    [("2025", 2025), ("March 3, 2026", 2026), ("c. 2025", 2025), ("n.d.", None)],
)
def test_t3_a1_parse_year_forms(value, expected):
    assert parse_year(value) == expected


def test_t3_a1_build_reads_year_forms_and_drops_unreadable(run_build):
    result = run_build(
        works=[
            work_row("OL1W"),
            work_row("OL2W"),
            work_row("OL3W"),
            work_row("OL4W"),
            work_row("OL5W"),
        ],
        editions=[
            edition_row("OL1M", "OL1W", "2025"),
            edition_row("OL2M", "OL2W", "March 3, 2026"),
            edition_row("OL3M", "OL3W", "c. 2025"),
            edition_row("OL4M", "OL4W", "n.d."),
        ],
    )
    assert result["code"] == 0
    years = {w["key"]: w["first_year"] for w in result["snapshot"]["works"]}
    assert years == {"OL1W": 2025, "OL2W": 2026, "OL3W": 2025}


def test_t3_a1_work_without_any_readable_date_has_no_first_year(tmp_path):
    works_path = write_dump(tmp_path / "w.txt.gz", [work_row("OL1W"), work_row("OL2W", first_publish_date="n.d.")])
    editions_path = write_dump(tmp_path / "e.txt.gz", [edition_row("OL1M", "OL1W", "n.d.")])
    stats = DumpStats()
    works = parse_works(works_path, stats)
    attach_editions(editions_path, works, stats)
    assert works["OL1W"].first_year is None
    assert works["OL2W"].first_year is None
    assert not in_window(works["OL1W"], 2022, 2026)


def _years(tmp_path, works, editions):
    stats = DumpStats()
    parsed = parse_works(write_dump(tmp_path / "w.txt.gz", works), stats)
    attach_editions(write_dump(tmp_path / "e.txt.gz", editions), parsed, stats)
    return parsed


def test_t3_a2_oldest_edition_year_wins(tmp_path):
    parsed = _years(
        tmp_path,
        [work_row("OL1W")],
        [edition_row("OL1M", "OL1W", "2019"), edition_row("OL2M", "OL1W", "2025")],
    )
    assert parsed["OL1W"].first_year == 2019
    assert not in_window(parsed["OL1W"], 2022, 2026)


def test_t3_a2_first_publish_date_older_than_edition_wins(tmp_path):
    parsed = _years(
        tmp_path,
        [work_row("OL1W", first_publish_date="1998")],
        [edition_row("OL1M", "OL1W", "2025")],
    )
    assert parsed["OL1W"].first_year == 1998
    assert not in_window(parsed["OL1W"], 2022, 2026)


def test_t3_a2_edition_only_year_without_first_publish_date(tmp_path):
    parsed = _years(tmp_path, [work_row("OL1W")], [edition_row("OL1M", "OL1W", "2025")])
    assert parsed["OL1W"].first_year == 2025
    assert in_window(parsed["OL1W"], 2022, 2026)


def test_t3_a2_build_excludes_out_of_window_and_keeps_edition_only(run_build):
    result = run_build(
        works=[
            work_row("OL1W", authors=["OL1A"]),
            work_row("OL2W", authors=["OL1A"], first_publish_date="1998"),
            work_row("OL3W", authors=["OL1A"]),
            work_row("OL9W", authors=["OL1A"]),
        ],
        editions=[
            edition_row("OL1M", "OL1W", "2019"),
            edition_row("OL2M", "OL1W", "2025"),
            edition_row("OL3M", "OL2W", "2025"),
            edition_row("OL4M", "OL3W", "2025"),
            edition_row("OL9M", "OL9W", "2025"),
        ],
        authors=[author_row("OL1A", "Shared Author")],
    )
    years = {w["key"]: w["first_year"] for w in result["snapshot"]["works"] if w["key"] != "OL9W"}
    assert years == {"OL3W": 2025}


def test_t3_a3_work_without_language_has_empty_languages_in_build(run_build):
    result = run_build(
        works=[work_row("OL1W"), work_row("OL2W")],
        editions=[
            edition_row("OL1M", "OL1W", "2024"),
            edition_row("OL2M", "OL2W", "2024", languages=["eng"]),
        ],
    )
    languages = {w["key"]: w["languages"] for w in result["snapshot"]["works"]}
    assert languages == {"OL1W": [], "OL2W": ["eng"]}


def test_t3_a3_work_without_language_has_empty_set_in_parser(tmp_path):
    parsed = _years(tmp_path, [work_row("OL1W")], [edition_row("OL1M", "OL1W", "2024")])
    assert parsed["OL1W"].languages == set()


def test_t3_a3_placeholder_authors_are_not_nodes_or_edges_or_names(run_build):
    result = run_build(
        works=[
            work_row("OL1W", authors=["OL1A", "OL2A", "OL3A", "OL4A"]),
            work_row("OL2W", authors=["OL1A", "OL4A"]),
        ],
        editions=[edition_row("OL1M", "OL1W", "2024"), edition_row("OL2M", "OL2W", "2024")],
        authors=[
            author_row("OL1A", "Anonymous"),
            author_row("OL2A", "UNKNOWN"),
            author_row("OL3A", "Various"),
            author_row("OL4A", "Real Person"),
        ],
    )
    snapshot = result["snapshot"]
    assert {a["key"] for a in snapshot["authors"]} == {"author:OL4A"}
    assert {tuple(e) for e in snapshot["edges"]["WRITTEN_BY"]} == {
        ("OL1W", "author:OL4A"),
        ("OL2W", "author:OL4A"),
    }
    for work in snapshot["works"]:
        assert work["authors"] == ["Real Person"]


def test_t3_a3_parse_authors_skips_placeholders_case_insensitively(tmp_path):
    path = write_dump(
        tmp_path / "a.txt.gz",
        [
            author_row("OL1A", "Anonymous"),
            author_row("OL2A", "unknown"),
            author_row("OL3A", "VARIOUS"),
            author_row("OL9A", "Real Person"),
        ],
    )
    names = parse_authors(path, {"author:OL1A", "author:OL2A", "author:OL3A", "author:OL9A"}, DumpStats())
    assert names == {"author:OL9A": "Real Person"}


def test_t3_a3_list_edition_seed_becomes_work_and_subject_seed_ignored(run_build):
    result = run_build(
        works=[work_row("OL1W"), work_row("OL2W")],
        editions=[
            edition_row("OL5M", "OL1W", "2024"),
            edition_row("OL6M", "OL2W", "2024"),
        ],
        lists=[
            list_row("OL0L", ["/works/OL1W", "/works/OL2W"]),
            list_row("OL1L", ["/books/OL5M", "/subjects/space_opera", "/works/OL2W"]),
        ],
    )
    snapshot = result["snapshot"]
    assert {tuple(e) for e in snapshot["edges"]["IN_LIST"]} == {
        ("OL1W", "list:OL1L"),
        ("OL2W", "list:OL1L"),
    }
    assert {x["key"] for x in snapshot["lists"]} == {"list:OL1L"}


def test_t3_a3_parse_lists_and_edition_mapping(tmp_path):
    stats = DumpStats()
    lists, editions = parse_lists(
        write_dump(
            tmp_path / "l.txt.gz",
            [list_row("OL1L", ["/books/OL5M", "/subjects/space_opera", "/works/OL2W"])],
        ),
        stats,
    )
    assert editions == {"OL5M"}
    assert len(lists) == 1
    assert lists[0].key == "list:OL1L"
    assert len(lists[0].work_keys) == 2
    mapping = edition_to_work(
        write_dump(tmp_path / "e.txt.gz", [edition_row("OL5M", "OL1W", "2024")]), {"OL5M"}, stats
    )
    assert mapping == {"OL5M": "OL1W"}


def test_t3_a3_keys_lose_path_prefix_and_authors_get_type_prefix(tmp_path):
    assert strip_path("/works/OL1W") == "OL1W"
    assert strip_path("/authors/OL9A") == "OL9A"
    stats = DumpStats()
    works = parse_works(write_dump(tmp_path / "w.txt.gz", [work_row("OL1W", authors=["OL9A"])]), stats)
    assert list(works) == ["OL1W"]
    assert works["OL1W"].key == "OL1W"
    assert works["OL1W"].author_keys == ["author:OL9A"]
    names = parse_authors(
        write_dump(tmp_path / "a.txt.gz", [author_row("OL9A", "Nine")]), {"author:OL9A"}, stats
    )
    assert names == {"author:OL9A": "Nine"}
