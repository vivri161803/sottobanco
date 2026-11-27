from olbuild.parse import Work

MIN_SUBJECTS = 3


def passes_quality(work: Work) -> bool:
    return bool(work.description) and len(work.subjects) >= MIN_SUBJECTS


def in_window(work: Work, first: int, last: int) -> bool:
    year = work.first_year
    return year is not None and first <= year <= last
