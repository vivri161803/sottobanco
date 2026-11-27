import random
from collections import Counter

from olbuild.derive import keyword_genre
from olbuild.graph import Graph
from olbuild.parse import OLList, Work, list_work_keys

SPIKE_FIRST_YEAR = 2022
SPIKE_LAST_YEAR = 2026
MIN_LIST_WORKS = 6
TOP_AUTHORS = 50
GENRE_SAMPLE = 50
SAMPLE_SEED = 42
B_TYPES = {"author": "author:", "subject": "subject:", "list": "list:"}


def per_year_counts(
    quality_works: dict[str, Work], lists: list[OLList], edition_works: dict[str, str]
) -> dict[str, dict[str, int]]:
    members = [list_work_keys(ol_list, edition_works) for ol_list in lists]
    counts: dict[str, dict[str, int]] = {}
    for year in range(SPIKE_FIRST_YEAR, SPIKE_LAST_YEAR + 1):
        of_year = {k for k, w in quality_works.items() if w.first_year == year}
        long_lists = sum(1 for keys in members if sum(1 for k in keys if k in of_year) >= MIN_LIST_WORKS)
        counts[str(year)] = {"works": len(of_year), "lists": long_lists}
    return counts


def year_changes(
    quality_works: dict[str, Work], early_years: dict[str, int | None], first: int, last: int
) -> dict[str, int]:
    early_in_window = sum(1 for year in early_years.values() if year is not None and first <= year <= last)
    changed = early_in_window
    left_window = early_in_window
    for work in quality_works.values():
        if not work.years:
            continue
        editions_year = min(work.years)
        if work.first_year == editions_year or not first <= editions_year <= last:
            continue
        changed += 1
        if not first <= work.first_year <= last:
            left_window += 1
    return {"changed": changed, "left_window": left_window}


def degree_distribution(graph: Graph) -> dict[str, dict[str, int]]:
    degrees = graph.degrees()
    keys_by_type = {
        "author": graph.author_names,
        "subject": graph.subject_labels,
        "list": graph.list_labels,
    }
    distribution: dict[str, dict[str, int]] = {}
    for kind, keys in keys_by_type.items():
        counts = Counter(degrees[key] for key in keys)
        distribution[kind] = {str(degree): counts[degree] for degree in sorted(counts)}
    return distribution


def top_authors(graph: Graph) -> list[dict]:
    degrees = graph.degrees()
    ranked = sorted(graph.author_names, key=lambda key: (-degrees[key], key))[:TOP_AUTHORS]
    return [{"key": key, "name": graph.author_names[key], "degree": degrees[key]} for key in ranked]


def genre_source(label: str, genre: str) -> str:
    if keyword_genre(label) is not None:
        return "keyword"
    return "embedding" if genre != "other" else "none"


def genre_sample(graph: Graph) -> list[dict]:
    keys = sorted(graph.subject_labels)
    chosen = random.Random(SAMPLE_SEED).sample(keys, min(GENRE_SAMPLE, len(keys)))
    sample = []
    for key in sorted(chosen):
        label = graph.subject_labels[key]
        genre = graph.subject_genres.get(key, "other")
        sample.append({"subject": label, "key": key, "genre": genre, "source": genre_source(label, genre)})
    return sample


def spike_stats(
    quality_works: dict[str, Work],
    early_years: dict[str, int | None],
    lists: list[OLList],
    edition_works: dict[str, str],
    graph: Graph,
    first: int,
    last: int,
) -> dict:
    window_works = list(graph.works.values())
    without_language = sum(1 for work in window_works if not work.languages)
    return {
        "per_year": per_year_counts(quality_works, lists, edition_works),
        "works_without_language_share": without_language / len(window_works) if window_works else 0.0,
        "degree_distribution": degree_distribution(graph),
        "top_authors": top_authors(graph),
        "year_changes": year_changes(quality_works, early_years, first, last),
        "genre_sample": genre_sample(graph),
    }
