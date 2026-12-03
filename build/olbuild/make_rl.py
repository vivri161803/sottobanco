import base64
import gzip
import json
import shutil
from pathlib import Path

RL_SIZE_LIMIT_BYTES = 100_000_000
BATCH = 1000
NODE_LABELS = ("Work", "Author", "Subject", "List", "CatalogVersion")
EDGE_TARGETS = {"WRITTEN_BY": "Author", "HAS_SUBJECT": "Subject", "IN_LIST": "List"}
GROUP_SECTIONS = {"Author": "authors", "Subject": "subjects", "List": "lists"}
USER_LABELS = ("User", "Session", "Run", "Rec", "Step")
EVIDENCE_LABELS = {"author": "Author", "subject": "Subject", "list": "List"}

CREATE_USER = (
    "CREATE (:User {id: 'me', languages: $languages, language_mode: $language_mode, genres: $genres, hidden: $hidden})"
)
CREATE_LIBRARY = (
    "UNWIND $rows AS r MATCH (u:User {id: 'me'}), (w:Work {key: r.work_key}) "
    "CREATE (u)-[:CANDIDATE {source: r.source, at: r.at}]->(w)"
)
CREATE_SESSIONS = (
    "UNWIND $rows AS r MATCH (u:User {id: 'me'}) "
    "CREATE (u)-[:HAD]->(:Session {id: r.id, at: r.at, mode: r.mode, query: r.query})"
)
CREATE_SEEDS = (
    "UNWIND $rows AS r MATCH (s:Session {id: r.sid}), (w:Work {key: r.work_key}) "
    "CREATE (s)-[:SEEDED_BY {rank: r.rank, w: r.w}]->(w)"
)
CREATE_RUNS = (
    "UNWIND $rows AS r MATCH (s:Session {id: r.sid}) "
    "CREATE (s)-[:RAN]->(:Run {id: r.id, algo: r.algo, graph_version: r.graph_version, params: r.params, "
    "at: r.at, duration_ms: r.duration_ms})"
)
CREATE_STEPS = (
    "UNWIND $rows AS r MATCH (run:Run {id: r.rid}) "
    "CREATE (run)-[:STEP {i: r.i}]->(:Step {cypher: r.cypher, chosen: r.chosen, pruned: r.pruned})"
)
CREATE_RECS = (
    "UNWIND $rows AS r MATCH (run:Run {id: r.rid}) "
    "CREATE (run)-[:PRODUCED]->(:Rec {id: r.id, rank: r.rank, score: r.score, work_key: r.work_key, title: r.title, "
    "explanation: r.explanation, explanation_source: r.explanation_source, claims: r.claims, paths: r.paths})"
)
CREATE_OF = "UNWIND $rows AS r MATCH (x:Rec {id: r.id}), (w:Work {key: r.work_key}) CREATE (x)-[:OF]->(w)"
CREATE_FEEDBACK = (
    "UNWIND $rows AS r MATCH (u:User {id: 'me'}), (x:Rec {id: r.rec_id}) "
    "CREATE (u)-[:FEEDBACK {value: r.value, at: r.at}]->(x)"
)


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
        "CREATE VECTOR INDEX work_emb IF NOT EXISTS FOR (w:Work) ON (w.embedding) "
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


def _json_text(value) -> str:
    return value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)


def _evidence_cypher(label: str) -> str:
    return (
        f"UNWIND $rows AS e MATCH (x:Rec {{id: e.rec}}), (n:{label} {{key: e.key}}) "
        "CREATE (x)-[:EVIDENCE {path: e.path, order: e.order}]->(n)"
    )


def _paths(value) -> list:
    paths = json.loads(value) if isinstance(value, str) else value
    return paths if isinstance(paths, list) else []


def _write_rows(conn, cypher: str, rows: list) -> None:
    for batch in _batches(rows):
        conn.execute(cypher, {"rows": batch})


def _fill_sessions(conn, sessions: dict) -> None:
    for label in USER_LABELS:
        conn.execute(f"CREATE INDEX {label.lower()}_id IF NOT EXISTS FOR (n:{label}) ON (n.id)")
    user = sessions.get("user") or {}
    conn.execute(
        CREATE_USER,
        {
            "languages": list(user.get("languages", [])),
            "language_mode": user.get("language_mode", "soft"),
            "genres": list(user.get("genres", [])),
            "hidden": list(user.get("hidden", [])),
        },
    )
    _write_rows(conn, CREATE_LIBRARY, list(sessions.get("library", [])))
    session_rows, seeds, runs, steps, recs = [], [], [], [], []
    for session in sessions.get("sessions", []):
        session_rows.append({k: session.get(k, "") for k in ("id", "at", "mode", "query")})
        seeds.extend({"sid": session["id"], **seed} for seed in session.get("seeds", []))
        for run in session.get("runs", []):
            runs.append(
                {
                    "sid": session["id"],
                    "id": run["id"],
                    "algo": run["algo"],
                    "graph_version": run.get("graph_version", ""),
                    "params": _json_text(run.get("params", {})),
                    "at": run.get("at", ""),
                    "duration_ms": run.get("duration_ms", 0),
                }
            )
            steps.extend(
                {
                    "rid": run["id"],
                    "i": step["i"],
                    "cypher": _json_text(step.get("cypher", "")),
                    "chosen": _json_text(step.get("chosen", [])),
                    "pruned": _json_text(step.get("pruned", [])),
                }
                for step in run.get("steps", [])
            )
            for rec in run.get("recs", []):
                recs.append(
                    {
                        "rid": run["id"],
                        **{k: rec.get(k, "") for k in ("id", "rank", "score", "work_key", "title", "explanation", "explanation_source")},
                        "claims": _json_text(rec.get("claims", [])),
                        "paths": _json_text(rec.get("paths", [])),
                    }
                )
    _write_rows(conn, CREATE_SESSIONS, session_rows)
    _write_rows(conn, CREATE_SEEDS, seeds)
    _write_rows(conn, CREATE_RUNS, runs)
    _write_rows(conn, CREATE_STEPS, steps)
    _write_rows(conn, CREATE_RECS, recs)
    _write_rows(conn, CREATE_OF, [{"id": r["id"], "work_key": r["work_key"]} for r in recs])
    evidence: dict[str, list] = {label: [] for label in ("Work", *EVIDENCE_LABELS.values())}
    for rec in recs:
        for path in _paths(rec["paths"]):
            for order, key in enumerate(path.get("nodes", [])):
                label = EVIDENCE_LABELS.get(key.split(":", 1)[0], "Work")
                evidence[label].append({"rec": rec["id"], "key": key, "path": path.get("id"), "order": order})
    for label, rows in evidence.items():
        _write_rows(conn, _evidence_cypher(label), rows)
    _write_rows(conn, CREATE_FEEDBACK, list(sessions.get("feedback", [])))


def _remove(*paths: Path) -> None:
    for path in paths:
        path.unlink(missing_ok=True)


def write_rl(snapshot: dict, rl_out: Path, sessions: dict | None = None) -> dict:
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
        if sessions is not None:
            _fill_sessions(conn, sessions)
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
