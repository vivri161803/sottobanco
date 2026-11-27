from conftest import author_row, edition_row, work_row
from olbuild.derive import GENRE_SIMILARITY_THRESHOLD
from olbuild.parse import is_placeholder_author


def test_t5_a3_genre_threshold_is_the_one_chosen_after_the_spike():
    assert GENRE_SIMILARITY_THRESHOLD == 0.86


def test_t5_a3_publishers_and_institutions_are_placeholder_authors():
    for name in [
        "Open Book Publishers",
        "Universitatea de Stat \"Alecu Russo\" din Bălţi",
        "University of Cambridge. Faculty of Asian and Middle Eastern Studies",
        "Sage Lifestyle Press",
        "Barnard Design Center",
        "Anonymous",
    ]:
        assert is_placeholder_author(name), name


def test_t5_a3_people_are_not_placeholder_authors():
    for name in [
        "Brandon Sanderson",
        "Freida McFadden",
        "Dada Bhagwan",
        "Pressley Smith",
        "尾田栄一郎",
        "William H. Press",
        "S. James Press",
    ]:
        assert not is_placeholder_author(name), name


def test_t5_a3_publisher_does_not_become_an_author_node(run_build):
    works = [work_row(f"W{n}", authors=["A1", "P1"]) for n in range(1, 4)]
    editions = [edition_row(f"E{n}", f"W{n}", publish_date="2024") for n in range(1, 4)]
    authors = [author_row("A1", "Ann Writer"), author_row("P1", "Open Book Publishers")]
    snapshot = run_build(works, editions, authors, [])["snapshot"]
    assert {a["key"] for a in snapshot["authors"]} == {"author:A1"}


def test_t5_a3_publisher_name_stays_on_the_book(run_build):
    works = [work_row(f"W{n}", authors=["A1", "P1", "X1"]) for n in range(1, 4)]
    editions = [edition_row(f"E{n}", f"W{n}", publish_date="2024") for n in range(1, 4)]
    authors = [author_row("A1", "Ann Writer"), author_row("P1", "Open Book Publishers"), author_row("X1", "Anonymous")]
    snapshot = run_build(works, editions, authors, [])["snapshot"]
    assert all(w["authors"] == ["Ann Writer", "Open Book Publishers"] for w in snapshot["works"])
