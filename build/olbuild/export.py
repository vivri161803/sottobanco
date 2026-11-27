import base64
import gzip
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import orjson

from olbuild.derive import EMBEDDING_DIM, PASSAGE_PREFIX, QUERY_PREFIX
from olbuild.graph import Graph, work_record
from olbuild.perimeter import MIN_TEST_LIST_WORKS, TEST_LIST_SEED

NEUTRAL_GENRE = "other"
NEUTRAL_EMB = base64.b64encode(bytes(EMBEDDING_DIM)).decode("ascii")


def embedding_info(model: str) -> dict:
    return {"model": model, "dim": EMBEDDING_DIM, "prefix_query": QUERY_PREFIX, "prefix_passage": PASSAGE_PREFIX}


def _subject_record(graph: Graph, key: str, degree: int) -> dict:
    record: dict = {"key": key, "label": graph.subject_labels[key], "degree": degree}
    if key in graph.subject_kinds:
        record["kind"] = graph.subject_kinds[key]
    return record


def snapshot_dict(graph: Graph, version: str, built_at: str) -> dict:
    degrees = graph.degrees()
    work_keys = sorted(graph.works)
    work_author_names = graph.all_author_names or graph.author_names
    return {
        "version": version,
        "built_at": built_at,
        "max_work_degree": max((degrees[k] for k in work_keys), default=0),
        "embedding": embedding_info(graph.embedding_model),
        "works": [
            work_record(graph.works[k], work_author_names, graph.work_genres.get(k, NEUTRAL_GENRE), graph.work_embeddings.get(k, NEUTRAL_EMB))
            for k in work_keys
        ],
        "authors": [{"key": k, "label": graph.author_names[k], "degree": degrees[k]} for k in sorted(graph.author_names)],
        "subjects": [_subject_record(graph, k, degrees[k]) for k in sorted(graph.subject_labels)],
        "lists": [{"key": k, "label": graph.list_labels[k], "degree": degrees[k]} for k in sorted(graph.list_labels)],
        "edges": {kind: [list(pair) for pair in pairs] for kind, pairs in graph.edges.items()},
    }


EVAL_SUFFIX = "-eval"
NEAR_DUPLICATE_JACCARD = 0.5


def build_time() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def write_graph_file(graph: Graph, version: str, built_at: str, target: Path) -> dict:
    snapshot = snapshot_dict(graph, version, built_at)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(gzip.compress(orjson.dumps(snapshot), mtime=0))
    return snapshot


def build_snapshot_payload(graph: Graph, version: str, built_at: str) -> tuple[dict, bytes]:
    snapshot = snapshot_dict(graph, version, built_at)
    payload = gzip.compress(orjson.dumps(snapshot), mtime=0)
    node_count = len(snapshot["works"]) + len(snapshot["authors"]) + len(snapshot["subjects"]) + len(snapshot["lists"])
    current = {
        "version": version,
        "built_at": built_at,
        "works": len(snapshot["works"]),
        "nodes": node_count,
        "edges": sum(len(pairs) for pairs in snapshot["edges"].values()),
        "size_bytes": len(payload),
    }
    return current, payload


def write_snapshot_payload(current: dict, payload: bytes, out: Path) -> dict:
    target = out / current["version"] / "snapshot.json.gz"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(payload)
    (out / "current.json").write_bytes(orjson.dumps(current, option=orjson.OPT_INDENT_2))
    return current


def write_snapshot(graph: Graph, version: str, out: Path, built_at: str | None = None) -> dict:
    built_at = built_at or build_time()
    current, payload = build_snapshot_payload(graph, version, built_at)
    return write_snapshot_payload(current, payload, out)


def finalize_test_lists(candidates: list[dict], eval_graph: Graph) -> tuple[list[dict], dict[str, int]]:
    list_sizes: Counter = Counter()
    lists_of_work: dict[str, list[str]] = {}
    for work, list_key in dict.fromkeys(eval_graph.edges.get("IN_LIST", [])):
        list_sizes[list_key] += 1
        lists_of_work.setdefault(work, []).append(list_key)
    kept: list[dict] = []
    discarded = 0
    near_duplicates = 0
    for candidate in candidates:
        works = [w for w in dict.fromkeys(candidate["works"]) if w in eval_graph.works]
        if len(works) < MIN_TEST_LIST_WORKS:
            discarded += 1
            continue
        kept.append({"key": candidate["key"], "label": candidate["label"], "works": works})
        shared: Counter = Counter(other for work in works for other in lists_of_work.get(work, ()))
        if any(
            common / (len(works) + list_sizes[other] - common) > NEAR_DUPLICATE_JACCARD
            for other, common in shared.items()
        ):
            near_duplicates += 1
    return kept, {"test_lists_discarded": discarded, "test_lists_near_duplicates": near_duplicates}


def write_eval_files(
    eval_graph: Graph, eval_unpruned: Graph, test_lists: list[dict], version: str, out: Path, built_at: str
) -> None:
    folder = out / version
    write_graph_file(eval_graph, version + EVAL_SUFFIX, built_at, folder / "eval.json.gz")
    write_graph_file(eval_unpruned, version + EVAL_SUFFIX, built_at, folder / "eval-unpruned.json.gz")
    (folder / "test_lists.json").write_bytes(
        orjson.dumps({"seed": TEST_LIST_SEED, "lists": test_lists}, option=orjson.OPT_INDENT_2)
    )
