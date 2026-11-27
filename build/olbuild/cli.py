import argparse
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
from olbuild.export import build_time, finalize_test_lists, write_eval_files, write_snapshot
from olbuild.graph import build_graph
from olbuild.parse import attach_editions, fill_works, iter_works, parse_authors, parse_lists, slim_work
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

LAST_YEAR = 2026
DUMP_KINDS = ("works", "editions", "authors", "lists")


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
    return parser.parse_args(argv)


def version_name(first_year: int) -> str:
    return f"ol-{first_year}-{LAST_YEAR}-v1"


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
    first_year = LAST_YEAR - args.max_years + 1
    lists, list_editions = parse_lists(paths["lists"], stats)
    floor = min(first_year, SPIKE_FIRST_YEAR)
    works = {}
    early_years: dict[str, int | None] = {}
    for work in iter_works(paths["works"], stats):
        if not passes_quality(work):
            continue
        if work.first_publish_year is not None and work.first_publish_year < floor:
            early_years[work.key] = None
        else:
            works[work.key] = slim_work(work)
    edition_works = attach_editions(paths["editions"], works, stats, list_editions, early_years)
    quality_works = works
    works = {k: w for k, w in works.items() if in_window(w, first_year, LAST_YEAR)}
    fill_works(paths["works"], works)
    wanted_authors = {a for w in works.values() for a in w.author_keys}
    author_names = parse_authors(paths["authors"], wanted_authors, stats)
    graph = build_graph(works, author_names, lists, edition_works, encode=encode)
    spike = spike_stats(quality_works, early_years, lists, edition_works, graph, first_year, LAST_YEAR)
    try:
        topics = work_topics(graph.works, vectorizer_params=vectorizer_params)
    except EmptyTopicVocabularyError as err:
        print(str(err), file=sys.stderr)
        return 2
    members = list_members(graph)
    eligible = len(eligible_test_lists(members))
    candidates = choose_test_lists(graph, members)
    eval_base = without_lists(graph, {c["key"] for c in candidates})
    pruned = prune_graph(graph, topics)
    eval_graph = prune_graph(eval_base, topics)
    eval_unpruned = prune_graph(eval_base, topics, cut_hubs=False)
    test_lists, test_list_stats = finalize_test_lists(candidates, eval_graph)
    version = version_name(first_year)
    built_at = build_time()
    current = write_snapshot(pruned, version, args.out, built_at)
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
                "spike": spike,
            },
            option=orjson.OPT_INDENT_2,
        )
    )
    return 0


def main(
    argv: list[str] | None = None,
    encode: Encoder | None = None,
    vectorizer_params: dict[str, Any] | None = None,
) -> int:
    args = parse_args(sys.argv[1:] if argv is None else argv)
    if args.command == "build":
        return run_build(args, encode=encode, vectorizer_params=vectorizer_params)
    return 2


if __name__ == "__main__":
    sys.exit(main(encode=sentence_encoder(), vectorizer_params=PROD_VECTORIZER_PARAMS))
