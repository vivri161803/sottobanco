from conftest import author_row, edition_row, work_row
from olbuild.parse import Work
from olbuild.perimeter import passes_quality


def _work(description, subjects):
    return Work(
        key="OL1W",
        title="T",
        description=description,
        subjects=subjects,
        author_keys=[],
        first_publish_year=2024,
    )


def test_t3_perimeter_work_with_two_subjects_is_excluded():
    assert not passes_quality(_work("desc", ["a", "b"]))


def test_t3_perimeter_work_without_description_is_excluded():
    assert not passes_quality(_work("", ["a", "b", "c"]))


def test_t3_perimeter_work_with_description_and_three_subjects_passes():
    assert passes_quality(_work("desc", ["a", "b", "c"]))


def test_t3_perimeter_build_excludes_two_subjects_and_missing_description(run_build):
    result = run_build(
        works=[
            work_row("OL1W", authors=["OL1A"]),
            work_row("OL2W", authors=["OL1A"], subjects=["a", "b"]),
            work_row("OL3W", authors=["OL1A"], description=None),
            work_row("OL9W", authors=["OL1A"]),
        ],
        editions=[
            edition_row("OL1M", "OL1W", "2024"),
            edition_row("OL2M", "OL2W", "2024"),
            edition_row("OL3M", "OL3W", "2024"),
            edition_row("OL9M", "OL9W", "2024"),
        ],
        authors=[author_row("OL1A", "Shared Author")],
    )
    assert {w["key"] for w in result["snapshot"]["works"]} - {"OL9W"} == {"OL1W"}
