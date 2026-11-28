import base64
import gzip
import shutil
from pathlib import Path

RL_SIZE_LIMIT_BYTES = 100_000_000
BATCH = 1000
NODE_LABELS = ("Work", "Author", "Subject", "List", "CatalogVersion")
EDGE_TARGETS = {"WRITTEN_BY": "Author", "HAS_SUBJECT": "Subject", "IN_LIST": "List"}
GROUP_SECTIONS = {"Author": "authors", "Subject": "subjects", "List": "lists"}


class RlTooLargeError(Exception):
    def __init__(self, size_bytes: int):
        super().__init__(f"compressed .rl is {size_bytes} bytes, over {RL_SIZE_LIMIT_BYTES}")
        self.size_bytes = size_bytes


def load_relate():
    try:
        import relate
    except ImportError:
        return None
    return relate


def _int8_list(emb: str) -> list[int]:
    return [b - 256 if b > 127 else b for b in base64.b64decode(emb)]


def _batches(rows: list, size: int = BATCH):
    for start in range(0, len(rows), size):
        yield rows[start:start + size]


def _fill(conn, snapshot: dict) -> None:
    dim = int(snapshot["embedding"]["dim"])
    for label in NODE_LABELS:
        conn.execute(f"CREATE INDEX {label.lower()}_key IF NOT EXISTS FOR (n:{label}) ON (n.key)")
    work_rows = [
        {"props": {k: v for k, v in work.items() if k != "emb"}, "embedding": _int8_list(work["emb"])}
        for work in snapshot["works"]
    ]
    for rows in _batches(work_rows):
        conn.execute(
            f"UNWIND $rows AS r CREATE (n:Work) SET n = r.props, n.embedding = vector(r.embedding, {dim}, INT8)",
            {"rows": rows},
        )
    for label, section in GROUP_SECTIONS.items():
        for rows in _batches(snapshot[section]):
            conn.execute(f"UNWIND $rows AS r CREATE (n:{label}) SET n = r", {"rows": rows})
    for kind, target in EDGE_TARGETS.items():
        for rows in _batches(snapshot["edges"].get(kind, [])):
            conn.execute(
                f"UNWIND $rows AS e MATCH (a:Work {{key: e[0]}}), (b:{target} {{key: e[1]}}) CREATE (a)-[:{kind}]->(b)",
                {"rows": rows},
            )
    conn.execute("CREATE FULLTEXT INDEX work_text IF NOT EXISTS FOR (w:Work) ON EACH [w.title, w.authors]")
    conn.execute(
        "CREATE VECTOR INDEX work_embedding IF NOT EXISTS FOR (w:Work) ON (w.embedding) "
        f"OPTIONS {{indexConfig: {{`vector.dimensions`: {dim}, `vector.similarity_function`: 'cosine'}}}}"
    )
    conn.execute(
        "CREATE (:CatalogVersion {key: 'catalog', version: $version, built_at: $built_at, max_work_degree: $max_work_degree})",
        {
            "version": snapshot["version"],
            "built_at": snapshot["built_at"],
            "max_work_degree": snapshot["max_work_degree"],
        },
    )


def _remove(*paths: Path) -> None:
    for path in paths:
        path.unlink(missing_ok=True)


def write_rl(snapshot: dict, rl_out: Path) -> dict:
    relate = load_relate()
    if relate is None:
        return {"written": False, "reason": "relate-db is not installed: no native Relate tool to write .rl files"}
    version = snapshot["version"]
    rl_out.mkdir(parents=True, exist_ok=True)
    plain = rl_out / f"{version}.rl"
    packed = rl_out / f"{version}.rl.gz"
    draft = rl_out / f"{version}.draft.rl"
    draft_packed = rl_out / f"{version}.draft.rl.gz"
    _remove(draft, draft_packed)
    conn = relate.connect(str(draft))
    try:
        _fill(conn, snapshot)
    finally:
        conn.close()
    limit = RL_SIZE_LIMIT_BYTES
    if draft.stat().st_size <= limit:
        _remove(packed)
        draft.replace(plain)
        return {"written": True, "path": plain.name, "bytes": plain.stat().st_size, "compressed": False}
    with open(draft, "rb") as src, gzip.GzipFile(draft_packed, "wb", mtime=0) as dst:
        shutil.copyfileobj(src, dst)
    _remove(draft)
    size = draft_packed.stat().st_size
    if size > limit:
        _remove(draft_packed)
        raise RlTooLargeError(size)
    _remove(plain)
    draft_packed.replace(packed)
    return {"written": True, "path": packed.name, "bytes": size, "compressed": True}
