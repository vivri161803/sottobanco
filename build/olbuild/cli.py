import argparse
import gzip
import sys
from pathlib import Path
from typing import Any

import orjson

from olbuild.derive import (
    PROD_VECTORIZER_PARAMS,
    EmptyTopicVocabularyError,
    Encoder,
    sentence_encoder,
    work_topics,
)
from olbuild.dumps import DumpStats, find_dump
from olbuild.export import (
    build_snapshot_payload,
    build_time,
    finalize_test_lists,
    write_eval_files,
    write_snapshot_payload,
)
from olbuild.graph import Graph, build_graph, narrow_graph
from olbuild.make_rl import RlTooLargeError, write_rl
from olbuild.parse import (
    attach_editions,
    fill_works,
    iter_works,
    list_work_keys,
    parse_authors,
    parse_lists,
    parse_reading_log,
    slim_work,
    subject_key,
)
from olbuild.perimeter import (
    QUANTITATIVE_EVAL_THRESHOLD,
    choose_test_lists,
    eligible_test_lists,
    in_window,
    list_members,
    passes_quality,
    without_lists,
)
from olbuild.prune import prune_graph
from olbuild.spike import SPIKE_FIRST_YEAR, spike_stats
from olbuild.window import LAST_YEAR, LATEST_FIRST_YEAR, WindowLimitError, choose_first_year

DUMP_KINDS = ("works", "editions", "authors", "lists")
MB_BYTES = 1_000_000


def parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(prog="olbuild")
    sub = parser.add_subparsers(dest="command", required=True)
    build = sub.add_parser("build")
    build.add_argument("--dumps", type=Path, required=True)
    build.add_argument("--out", type=Path, required=True)
    build.add_argument("--rl-out", type=Path, required=True)
    build.add_argument("--stats-out", type=Path, default=Path("out/stats.json"))
    build.add_argument("--node-limit", type=int, default=80000)
    build.add_argument("--max-years", type=int, default=5)
    build.add_argument("--size-limit", type=float, default=40)
    build.add_argument("--reading-log", type=Path)
    build.add_argument("--with-places", action="store_true")
    rl = sub.add_parser("rl")
    rl.add_argument("--snapshot", type=Path, required=True)
    rl.add_argument("--sessions", type=Path, required=True)
    rl.add_argument("--rl-out", type=Path, required=True)
    return parser.parse_args(argv)


def version_name(first_year: int) -> str:
    return f"ol-{first_year}-{LAST_YEAR}-v1"


def _pre_pruning_nodes(
    window_works: dict[str, Any],
    author_names: dict[str, str],
    resolved_lists: list[list[str]],
    first_year: int,
) -> int:
    sub_works = {k: w for k, w in window_works.items() if in_window(w, first_year, LAST_YEAR)}
    authors = {a for w in sub_works.values() for a in w.author_keys if a in author_names}
    subjects = {
        skey
        for w in sub_works.values()
        for label in (*w.subjects, *w.subject_places, *w.subject_times)
        if (skey := subject_key(label)) is not None
    }
    list_count = sum(1 for keys in resolved_lists if any(k in sub_works for k in keys))
    return len(sub_works) + len(authors) + len(subjects) + list_count


def _fit_size_limit(
    first_year: int,
    window_graphs: Any,
    node_limit: int,
    size_limit_mb: float,
    built_at: str,
    rl_out: Path,
) -> tuple[int, Graph, dict, bytes, dict]:
    size_limit_bytes = size_limit_mb * MB_BYTES
    size_attempts: dict[int, int] = {}
    node_attempts: dict[int, int] = {}
    rl_attempts: dict[int, int] = {}
    for year in range(first_year, LATEST_FIRST_YEAR + 1):
        graph, pruned = window_graphs(year)
        nodes = pruned.node_count()
        if nodes > node_limit:
            node_attempts[year] = nodes
            continue
        current, payload = build_snapshot_payload(pruned, version_name(year), built_at)
        if current["size_bytes"] > size_limit_bytes:
            size_attempts[year] = current["size_bytes"]
            continue
        try:
            rl = write_rl(orjson.loads(gzip.decompress(payload)), rl_out)
        except RlTooLargeError as err:
            rl_attempts[year] = err.size_bytes
            continue
        return year, graph, current, payload, rl
    parts = []
    if size_attempts:
        sizes = ", ".join(
            f"{y}-{LAST_YEAR}: {b} bytes ({b / MB_BYTES:.2f} MB)" for y, b in size_attempts.items()
        )
        parts.append(f"size_limit={size_limit_mb:g} MB ({sizes})")
    if node_attempts:
        counts = ", ".join(f"{y}-{LAST_YEAR}: {n}" for y, n in node_attempts.items())
        parts.append(f"node_limit={node_limit} ({counts})")
    if rl_attempts:
        rl_sizes = ", ".join(f"{y}-{LAST_YEAR}: {b} bytes compressed" for y, b in rl_attempts.items())
        parts.append(f"rl_limit ({rl_sizes})")
    raise WindowLimitError(f"no window fits limits: {'; '.join(parts)}")


def run_build(
    args: argparse.Namespace,
    encode: Encoder | None = None,
    vectorizer_params: dict[str, Any] | None = None,
) -> int:
    paths = {kind: find_dump(args.dumps, kind) for kind in DUMP_KINDS}
    missing = [kind for kind, path in paths.items() if path is None]
    if missing:
        print(f"missing dumps in {args.dumps}: {', '.join(missing)}", file=sys.stderr)
        return 2
    stats = DumpStats()
    earliest = LAST_YEAR - args.max_years + 1
    if earliest > LATEST_FIRST_YEAR:
        print(f"max_years={args.max_years} is below the minimum window of 2 years", file=sys.stderr)
        return 2
    reading_log_works: set[str] | None = None
    if args.reading_log is not None:
        if not args.reading_log.is_file():
            print(f"missing reading log: {args.reading_log}", file=sys.stderr)
            return 2
        reading_log_works = parse_reading_log(args.reading_log, stats)
    lists, list_editions = parse_lists(paths["lists"], stats)
    floor = min(earliest, SPIKE_FIRST_YEAR)
    works = {}
    early_years: dict[str, int | None] = {}
    for work in iter_works(paths["works"], stats):
        if not passes_quality(work):
            continue
        if reading_log_works is not None and work.key not in reading_log_works:
            continue
        if work.first_publish_year is not None and work.first_publish_year < floor:
            early_years[work.key] = None
        else:
            works[work.key] = slim_work(work)
    edition_works = attach_editions(paths["editions"], works, stats, list_editions, early_years)
    quality_works = works
    window_works = {k: w for k, w in works.items() if in_window(w, earliest, LAST_YEAR)}
    fill_works(paths["works"], window_works, with_places=args.with_places)
    wanted_authors = {a for w in window_works.values() for a in w.author_keys}
    organisation_names: dict[str, str] = {}
    author_names = parse_authors(paths["authors"], wanted_authors, stats, organisation_names)
    resolved_lists = [list_work_keys(ol_list, edition_works) for ol_list in lists]

    base_graph: Graph | None = None
    topics: dict[str, Any] = {}
    last_year: int | None = None
    last_graph: Graph | None = None
    last_pruned: Graph | None = None

    def window_graphs(first_year: int) -> tuple[Graph, Graph]:
        nonlocal base_graph, topics, last_year, last_graph, last_pruned
        if last_year == first_year and last_graph is not None and last_pruned is not None:
            return last_graph, last_pruned
        sub_works = {k: w for k, w in window_works.items() if in_window(w, first_year, LAST_YEAR)}
        if base_graph is None:
            base_graph = build_graph(
                sub_works,
                author_names,
                lists,
                edition_works,
                encode=encode,
                with_places=args.with_places,
                display_names=organisation_names,
            )
            topics = work_topics(base_graph.works, vectorizer_params=vectorizer_params)
            graph = base_graph
        else:
            graph = narrow_graph(base_graph, sub_works)
        pruned = prune_graph(graph, topics)
        last_year = first_year
        last_graph = graph
        last_pruned = pruned
        return graph, pruned

    built_at = build_time()
    try:
        first_year = choose_first_year(
            lambda year: _pre_pruning_nodes(window_works, author_names, resolved_lists, year),
            lambda year: window_graphs(year)[1].node_count(),
            args.node_limit,
            args.max_years,
        )
        first_year, graph, current, payload, rl = _fit_size_limit(
            first_year, window_graphs, args.node_limit, args.size_limit, built_at, args.rl_out
        )
    except (WindowLimitError, EmptyTopicVocabularyError) as err:
        print(str(err), file=sys.stderr)
        return 2

    version = current["version"]
    write_snapshot_payload(current, payload, args.out)
    del payload
    spike = spike_stats(quality_works, early_years, lists, edition_works, graph, first_year, LAST_YEAR)
    members = list_members(graph)
    eligible = len(eligible_test_lists(members))
    candidates = choose_test_lists(graph, members)
    eval_base = without_lists(graph, {c["key"] for c in candidates})
    eval_graph = prune_graph(eval_base, topics)
    eval_unpruned = prune_graph(eval_base, topics, cut_hubs=False)
    test_lists, test_list_stats = finalize_test_lists(candidates, eval_graph)
    write_eval_files(eval_graph, eval_unpruned, test_lists, version, args.out, built_at)
    args.stats_out.parent.mkdir(parents=True, exist_ok=True)
    args.stats_out.write_bytes(
        orjson.dumps(
            {
                "version": current["version"],
                "window": [first_year, LAST_YEAR],
                "works": current["works"],
                "nodes": current["nodes"],
                "edges": current["edges"],
                "snapshot_bytes": current["size_bytes"],
                "dump_rows": stats.rows,
                "dump_rows_skipped": stats.skipped,
                "dump_rows_skipped_by_file": stats.skipped_by_file,
                "test_lists_eligible": eligible,
                "test_lists": len(test_lists),
                **test_list_stats,
                "eval_quantitative": eligible >= QUANTITATIVE_EVAL_THRESHOLD,
                "rl": rl,
                "spike": spike,
            },
            option=orjson.OPT_INDENT_2,
        )
    )
    return 0


def run_rl(args: argparse.Namespace) -> int:
    for path in (args.snapshot, args.sessions):
        if not path.is_file():
            print(f"missing file: {path}", file=sys.stderr)
            return 2
    snapshot = orjson.loads(gzip.decompress(args.snapshot.read_bytes()))
    sessions = orjson.loads(args.sessions.read_bytes())
    try:
        result = write_rl(snapshot, args.rl_out, sessions=sessions)
    except RlTooLargeError as err:
        print(str(err), file=sys.stderr)
        return 2
    print(orjson.dumps(result).decode())
    return 0


def main(
    argv: list[str] | None = None,
    encode: Encoder | None = None,
    vectorizer_params: dict[str, Any] | None = None,
) -> int:
    args = parse_args(sys.argv[1:] if argv is None else argv)
    if args.command == "build":
        return run_build(args, encode=encode, vectorizer_params=vectorizer_params)
    if args.command == "rl":
        return run_rl(args)
    return 2


if __name__ == "__main__":
    cli_argv = sys.argv[1:]
    cli_encode = sentence_encoder() if cli_argv[:1] == ["build"] else None
    sys.exit(main(cli_argv, encode=cli_encode, vectorizer_params=PROD_VECTORIZER_PARAMS))
