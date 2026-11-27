from collections.abc import Callable

LAST_YEAR = 2026
MIN_WINDOW_YEARS = 2
LATEST_FIRST_YEAR = LAST_YEAR - MIN_WINDOW_YEARS + 1
CANDIDATE_FACTOR = 1.3


class WindowLimitError(ValueError):
    pass


def choose_first_year(
    count: Callable[[int], int],
    pruned_count: Callable[[int], int],
    node_limit: int,
    max_years: int,
) -> int:
    earliest = LAST_YEAR - max_years + 1
    if earliest > LATEST_FIRST_YEAR:
        raise WindowLimitError(f"max_years={max_years} is below the minimum window of {MIN_WINDOW_YEARS} years")
    years = list(range(earliest, LATEST_FIRST_YEAR + 1))
    candidate_limit = CANDIDATE_FACTOR * node_limit
    pre_counts: dict[int, int] = {}
    candidate: int | None = None
    for year in years:
        nodes = count(year)
        pre_counts[year] = nodes
        if nodes <= candidate_limit:
            candidate = year
            break
    if candidate is None:
        summary = ", ".join(f"{year}-{LAST_YEAR}: {nodes}" for year, nodes in pre_counts.items())
        raise WindowLimitError(
            f"no window fits node_limit={node_limit} (candidate limit {candidate_limit:g}): pre-pruning nodes {summary}"
        )
    pruned_counts: dict[int, int] = {}
    for year in range(candidate, LATEST_FIRST_YEAR + 1):
        nodes = pruned_count(year)
        pruned_counts[year] = nodes
        if nodes <= node_limit:
            return year
    summary = ", ".join(f"{year}-{LAST_YEAR}: {nodes}" for year, nodes in pruned_counts.items())
    raise WindowLimitError(f"no window fits node_limit={node_limit}: pruned nodes {summary}")
