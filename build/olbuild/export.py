import base64
import gzip
from datetime import datetime, timezone
from pathlib import Path

import orjson

from olbuild.derive import EMBEDDING_DIM, PASSAGE_PREFIX, QUERY_PREFIX
from olbuild.graph import Graph, work_record

NEUTRAL_GENRE = "other"
NEUTRAL_EMB = base64.b64encode(bytes(EMBEDDING_DIM)).decode("ascii")


def embedding_info(model: str) -> dict:
    return {"model": model, "dim": EMBEDDING_DIM, "prefix_query": QUERY_PREFIX, "prefix_passage": PASSAGE_PREFIX}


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
        "subjects": [{"key": k, "label": graph.subject_labels[k], "degree": degrees[k]} for k in sorted(graph.subject_labels)],
        "lists": [{"key": k, "label": graph.list_labels[k], "degree": degrees[k]} for k in sorted(graph.list_labels)],
        "edges": {kind: [list(pair) for pair in pairs] for kind, pairs in graph.edges.items()},
    }


def write_snapshot(graph: Graph, version: str, out: Path) -> dict:
    built_at = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    snapshot = snapshot_dict(graph, version, built_at)
    target = out / version / "snapshot.json.gz"
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(gzip.compress(orjson.dumps(snapshot), mtime=0))
    node_count = len(snapshot["works"]) + len(snapshot["authors"]) + len(snapshot["subjects"]) + len(snapshot["lists"])
    current = {
        "version": version,
        "built_at": built_at,
        "works": len(snapshot["works"]),
        "nodes": node_count,
        "edges": sum(len(pairs) for pairs in snapshot["edges"].values()),
        "size_bytes": target.stat().st_size,
    }
    (out / "current.json").write_bytes(orjson.dumps(current, option=orjson.OPT_INDENT_2))
    return current
