import gzip
import json
import sys

import pytest

from test_make_rl import _build, _snapshot

AUTHOR = "author:OL1A"
AUTHOR_B = "author:OL2A"
LIST = "list:OL1L"
SUBJECT = "subject:beta_topic"
MISSING = "OL999999W"


@pytest.fixture(scope="module")
def catalog(tmp_path_factory):
    base = tmp_path_factory.mktemp("catalog")
    snapshot = _snapshot(_build(base))
    keys = [w["key"] for w in snapshot["works"]]
    snapshot["authors"] = [{"key": AUTHOR, "name": "Author One"}, {"key": AUTHOR_B, "name": "Author Two"}]
    snapshot["lists"] = [{"key": LIST, "name": "A demo list"}]
    snapshot["edges"]["WRITTEN_BY"] = [[keys[0], AUTHOR], [keys[3], AUTHOR], [keys[5], AUTHOR_B]]
    snapshot["edges"]["IN_LIST"] = [[keys[6], LIST], [keys[7], LIST]]
    return snapshot, keys


def _rec(run_id, rank, work, title, nodes, path_id, kind="shared_subject"):
    return {
        "id": f"{run_id}_{rank}",
        "rank": rank,
        "score": round(1.0 / rank, 4),
        "work_key": work,
        "title": title,
        "explanation": f"Perche {title}",
        "explanation_source": "template",
        "claims": [{"kind": kind, "key": nodes[1]}],
        "paths": [{"id": path_id, "nodes": nodes, "weight": 0.5}],
    }


def _export(snapshot, keys):
    k = keys
    pixie_params = {"alpha": 0.5, "steps": 1000}
    s1_recs = [
        _rec("s1_r1", 1, k[3], "T3", [k[0], AUTHOR, k[3]], "p1", "same_author"),
        _rec("s1_r1", 2, k[4], "T4", [k[1], SUBJECT, k[4]], "p2"),
        _rec("s1_r1", 3, k[6], "T6", [k[0], LIST, k[6]], "p3", "same_list"),
    ]
    s2_pixie = [
        _rec("s2_r1", 1, k[5], "T5", [k[2], AUTHOR_B, k[5]], "p1", "same_author"),
        _rec("s2_r1", 2, k[7], "T7", [k[2], LIST, k[7]], "p2", "same_list"),
    ]
    s2_tog = [_rec("s2_r2", 1, k[4], "T4", [k[2], SUBJECT, k[4]], "p1")]
    s3_recs = [
        _rec("s3_r1", 1, k[3], "T3", [k[0], AUTHOR, k[3]], "p1", "same_author"),
        _rec("s3_r1", 2, k[4], "T4", [k[1], SUBJECT, k[4]], "p2"),
        _rec("s3_r1", 3, k[7], "T7", [k[2], LIST, k[7]], "p3", "same_list"),
        _rec("s3_r1", 4, k[8], "T8", [k[1], MISSING, k[8]], "p4"),
    ]
    return {
        "format": "sottobanco-export-v1",
        "graph_version": snapshot["version"],
        "user": {"languages": ["it", "en"], "language_mode": "any", "genres": ["fantasy", "noir"], "hidden": [k[9]]},
        "library": [
            {"work_key": k[2], "source": "csv", "at": "2026-10-30T09:00:00Z"},
            {"work_key": k[1], "source": "manual", "at": "2026-10-30T09:05:00Z"},
            {"work_key": k[0], "source": "manual", "at": "2026-10-30T09:06:00Z"},
        ],
        "sessions": [
            {
                "id": "s1", "at": "2026-11-01T10:00:00Z", "mode": "taste", "query": "fantasy oscuro",
                "seeds": [{"work_key": k[0], "rank": 0, "w": 1.0}, {"work_key": k[1], "rank": 1, "w": 0.5}],
                "runs": [{
                    "id": "s1_r1", "algo": "pixie", "graph_version": snapshot["version"], "params": pixie_params,
                    "at": "2026-11-01T10:00:05Z", "duration_ms": 42, "steps": [], "recs": s1_recs,
                }],
            },
            {
                "id": "s2", "at": "2026-11-02T10:00:00Z", "mode": "library", "query": "",
                "seeds": [{"work_key": k[2], "rank": 0, "w": 1.0}, {"work_key": k[1], "rank": 1, "w": 0.8}, {"work_key": k[0], "rank": 2, "w": 0.3}],
                "runs": [
                    {
                        "id": "s2_r1", "algo": "pixie", "graph_version": snapshot["version"], "params": pixie_params,
                        "at": "2026-11-02T10:00:05Z", "duration_ms": 55, "steps": [], "recs": s2_pixie,
                    },
                    {
                        "id": "s2_r2", "algo": "tog", "graph_version": snapshot["version"], "params": {"depth": 2, "width": 3},
                        "at": "2026-11-02T10:00:09Z", "duration_ms": 3100,
                        "steps": [
                            {"i": 0, "cypher": "MATCH (a)-[:HAS_SUBJECT]->(b) RETURN b", "chosen": [SUBJECT], "pruned": [LIST]},
                            {"i": 1, "cypher": "MATCH (b)<-[:HAS_SUBJECT]-(w) RETURN w", "chosen": [k[4]], "pruned": []},
                        ],
                        "recs": s2_tog,
                    },
                ],
            },
            {
                "id": "s3", "at": "2026-11-03T10:00:00Z", "mode": "taste", "query": "noir italiano",
                "seeds": [{"work_key": k[0], "rank": 0, "w": 1.0}],
                "runs": [{
                    "id": "s3_r1", "algo": "pixie", "graph_version": snapshot["version"], "params": pixie_params,
                    "at": "2026-11-03T10:00:04Z", "duration_ms": 38, "steps": [], "recs": s3_recs,
                }],
            },
        ],
        "feedback": [
            {"rec_id": "s3_r1_1", "value": "like", "at": "2026-11-03T10:05:00Z"},
            {"rec_id": "s3_r1_2", "value": "like", "at": "2026-11-03T10:06:00Z"},
            {"rec_id": "s3_r1_3", "value": "dislike", "at": "2026-11-03T10:07:00Z"},
        ],
    }


@pytest.fixture(scope="module")
def demo(catalog, tmp_path_factory):
    from olbuild.cli import main

    snapshot, keys = catalog
    base = tmp_path_factory.mktemp("demo")
    snap_path = base / "snap" / "snapshot.json.gz"
    snap_path.parent.mkdir()
    with gzip.open(snap_path, "wt", encoding="utf-8") as fh:
        json.dump(snapshot, fh)
    export = _export(snapshot, keys)
    sessions_path = base / "sessions.json"
    sessions_path.write_text(json.dumps(export), encoding="utf-8")
    rl_out = base / "rl"
    import io
    from contextlib import redirect_stdout

    buf = io.StringIO()
    with redirect_stdout(buf):
        try:
            code = main(["rl", "--snapshot", str(snap_path), "--sessions", str(sessions_path), "--rl-out", str(rl_out)])
        except SystemExit as err:
            code = err.code
    return {
        "code": code,
        "stdout": buf.getvalue(),
        "rl": rl_out / f"{snapshot['version']}.rl",
        "snapshot": snapshot,
        "keys": keys,
        "export": export,
        "snap_path": snap_path,
        "sessions_path": sessions_path,
    }


def _query(path, cypher, params=None):
    import relate

    conn = relate.connect(str(path), read_only=True)
    try:
        return [dict(row) for row in conn.execute(cypher, params or {})]
    finally:
        conn.close()


def _listish(value):
    return json.loads(value) if isinstance(value, str) else list(value)


def _json(value):
    return json.loads(value) if isinstance(value, str) else value


def test_t49_a2_il_comando_rl_riesce_e_scrive_il_file_con_la_versione(demo):
    assert demo["code"] == 0
    assert demo["rl"].is_file()


def test_t49_a2_il_comando_stampa_una_riga_json_con_l_esito(demo):
    last = [line for line in demo["stdout"].splitlines() if line.strip()][-1]
    info = json.loads(last)
    assert info["written"] is True
    assert info["path"] == demo["rl"].name


def test_t49_a2_catalogo_e_versione_restano_quelli_dello_snapshot(demo):
    snapshot = demo["snapshot"]
    version = _query(demo["rl"], "MATCH (v:CatalogVersion) RETURN v.version AS version")
    assert [r["version"] for r in version] == [snapshot["version"]]
    works = _query(demo["rl"], "MATCH (w:Work) RETURN count(w) AS n")[0]["n"]
    edges = _query(demo["rl"], "MATCH (:Work)-[r]->() RETURN count(r) AS n")[0]["n"]
    assert works == len(snapshot["works"])
    assert edges == sum(len(e) for e in snapshot["edges"].values())
    for label, section in (("Author", "authors"), ("Subject", "subjects"), ("List", "lists")):
        n = _query(demo["rl"], f"MATCH (n:{label}) RETURN count(n) AS n")[0]["n"]
        assert n == len(snapshot[section])


def test_t49_a2_user_con_le_preferenze_e_un_solo_nodo(demo):
    rows = _query(
        demo["rl"],
        "MATCH (u:User) RETURN u.id AS id, u.languages AS languages, u.language_mode AS mode, u.genres AS genres, u.hidden AS hidden",
    )
    assert len(rows) == 1
    row = rows[0]
    user = demo["export"]["user"]
    assert row["id"] == "me"
    assert _listish(row["languages"]) == user["languages"]
    assert row["mode"] == user["language_mode"]
    assert _listish(row["genres"]) == user["genres"]
    assert _listish(row["hidden"]) == user["hidden"]


def test_t49_a2_la_libreria_ha_un_candidate_per_libro(demo):
    rows = _query(
        demo["rl"],
        'MATCH (:User {id: "me"})-[c:CANDIDATE]->(w:Work) RETURN w.key AS key, c.source AS source, c.at AS at',
    )
    expected = {(b["work_key"], b["source"], b["at"]) for b in demo["export"]["library"]}
    assert {(r["key"], r["source"], r["at"]) for r in rows} == expected
    assert len(rows) == len(expected)


def test_t49_a2_storico_restituisce_le_tre_sessioni_dalla_piu_recente(demo):
    rows = _query(
        demo["rl"],
        'MATCH (:User {id: "me"})-[:HAD]->(s:Session) WITH s ORDER BY s.at DESC LIMIT 50 '
        "OPTIONAL MATCH (s)-[:RAN]->(r:Run) "
        "RETURN s.id AS id, s.at AS at, s.mode AS mode, s.query AS query, collect(r.algo) AS algos",
    )
    assert [r["id"] for r in rows] == ["s3", "s2", "s1"]
    by_id = {r["id"]: r for r in rows}
    assert by_id["s1"]["mode"] == "taste" and by_id["s1"]["query"] == "fantasy oscuro"
    assert by_id["s2"]["mode"] == "library"
    assert by_id["s3"]["at"] == "2026-11-03T10:00:00Z"
    assert sorted(by_id["s2"]["algos"]) == ["pixie", "tog"]
    assert by_id["s1"]["algos"] == ["pixie"]
    assert by_id["s3"]["algos"] == ["pixie"]


def test_t49_a2_seed_con_rank(demo):
    k = demo["keys"]
    rows = _query(
        demo["rl"],
        "UNWIND $sids AS sid MATCH (s:Session {id: sid})-[sb:SEEDED_BY]->(w:Work) "
        "RETURN sid AS sid, w.key AS key, sb.rank AS rank, sb.w AS w",
        {"sids": ["s1", "s2", "s3"]},
    )
    got = {(r["sid"], r["key"], r["rank"], r["w"]) for r in rows}
    assert got == {
        ("s1", k[0], 0, 1.0), ("s1", k[1], 1, 0.5),
        ("s2", k[2], 0, 1.0), ("s2", k[1], 1, 0.8), ("s2", k[0], 2, 0.3),
        ("s3", k[0], 0, 1.0),
    }


def test_t49_a2_confronto_restituisce_i_run_e_i_rec_con_claims(demo):
    rows = _query(
        demo["rl"],
        "MATCH (s:Session {id: $sid})-[:RAN]->(r:Run)-[:PRODUCED]->(x:Rec) "
        "RETURN r.algo AS algo, x.work_key AS work_key, x.rank AS rank, x.claims AS claims",
        {"sid": "s2"},
    )
    k = demo["keys"]
    assert {(r["algo"], r["work_key"], r["rank"]) for r in rows} == {
        ("pixie", k[5], 1), ("pixie", k[7], 2), ("tog", k[4], 1),
    }
    by = {(r["algo"], r["rank"]): _json(r["claims"]) for r in rows}
    assert by[("pixie", 1)][0]["kind"] == "same_author"
    assert by[("tog", 1)][0]["kind"] == "shared_subject"


def test_t49_a2_run_con_proprieta_e_params_json(demo):
    rows = _query(
        demo["rl"],
        "MATCH (:Session {id: 's2'})-[:RAN]->(r:Run {id: 's2_r2'}) "
        "RETURN r.algo AS algo, r.graph_version AS gv, r.params AS params, r.at AS at, r.duration_ms AS ms",
    )
    assert len(rows) == 1
    row = rows[0]
    assert row["algo"] == "tog"
    assert row["gv"] == demo["snapshot"]["version"]
    assert _json(row["params"]) == {"depth": 2, "width": 3}
    assert row["at"] == "2026-11-02T10:00:09Z"
    assert row["ms"] == 3100


def test_t49_a2_rec_ha_id_run_rank_e_punta_al_libro(demo):
    rows = _query(
        demo["rl"],
        "MATCH (:Run {id: 's1_r1'})-[:PRODUCED]->(x:Rec)-[:OF]->(w:Work) "
        "RETURN x.id AS id, x.rank AS rank, x.score AS score, x.title AS title, x.explanation AS explanation, "
        "x.explanation_source AS src, x.paths AS paths, w.key AS key ORDER BY x.rank",
    )
    k = demo["keys"]
    assert [r["id"] for r in rows] == ["s1_r1_1", "s1_r1_2", "s1_r1_3"]
    assert [r["key"] for r in rows] == [k[3], k[4], k[6]]
    assert rows[0]["title"] == "T3"
    assert rows[0]["src"] == "template"
    assert rows[0]["score"] == pytest.approx(1.0)
    paths = _json(rows[0]["paths"])
    assert paths[0]["id"] == "p1"
    assert paths[0]["nodes"] == [k[0], AUTHOR, k[3]]


def test_t49_a2_step_dei_run_tog(demo):
    rows = _query(
        demo["rl"],
        "MATCH (:Run {id: 's2_r2'})-[st:STEP]->(s:Step) "
        "RETURN st.i AS i, s.cypher AS cypher, s.chosen AS chosen, s.pruned AS pruned ORDER BY st.i",
    )
    k = demo["keys"]
    assert [r["i"] for r in rows] == [0, 1]
    assert rows[0]["cypher"].startswith("MATCH (a)-[:HAS_SUBJECT]->(b)")
    assert _json(rows[0]["chosen"]) == [SUBJECT]
    assert _json(rows[0]["pruned"]) == [LIST]
    assert _json(rows[1]["chosen"]) == [k[4]]
    assert _json(rows[1]["pruned"]) == []
    pixie = _query(demo["rl"], "MATCH (:Run {id: 's1_r1'})-[st:STEP]->(:Step) RETURN count(st) AS n")
    assert pixie[0]["n"] == 0


def test_t49_a2_evidence_con_path_e_order_verso_i_nodi_del_cammino(demo):
    k = demo["keys"]
    rows = _query(
        demo["rl"],
        "MATCH (x:Rec {id: 's1_r1_1'})-[e:EVIDENCE]->(n) "
        "RETURN e.path AS path, e.order AS ord, n.key AS key, labels(n) AS labels ORDER BY e.order",
    )
    assert [(r["path"], r["ord"], r["key"]) for r in rows] == [
        ("p1", 0, k[0]), ("p1", 1, AUTHOR), ("p1", 2, k[3]),
    ]
    assert [r["labels"][0] for r in rows] == ["Work", "Author", "Work"]


def test_t49_a2_evidence_su_subject_e_list(demo):
    k = demo["keys"]
    subject = _query(
        demo["rl"],
        "MATCH (:Rec {id: 's1_r1_2'})-[e:EVIDENCE]->(n:Subject) RETURN n.key AS key, e.order AS ord",
    )
    assert [(r["key"], r["ord"]) for r in subject] == [(SUBJECT, 1)]
    lst = _query(
        demo["rl"],
        "MATCH (:Rec {id: 's1_r1_3'})-[e:EVIDENCE]->(n:List) RETURN n.key AS key, e.path AS path, e.order AS ord",
    )
    assert [(r["key"], r["path"], r["ord"]) for r in lst] == [(LIST, "p3", 1)]
    assert k


def test_t49_a2_chiave_fuori_dal_catalogo_non_fa_fallire_e_non_crea_l_arco(demo):
    assert demo["code"] == 0
    rows = _query(
        demo["rl"],
        "MATCH (:Rec {id: 's3_r1_4'})-[e:EVIDENCE]->(n) RETURN e.order AS ord, n.key AS key ORDER BY e.order",
    )
    k = demo["keys"]
    assert [(r["ord"], r["key"]) for r in rows] == [(0, k[1]), (2, k[8])]
    stray = _query(demo["rl"], "MATCH (n) WHERE n.key = $key RETURN count(n) AS n", {"key": MISSING})
    assert stray[0]["n"] == 0


def test_t49_a2_feedback_con_value(demo):
    rows = _query(
        demo["rl"],
        'MATCH (:User {id: "me"})-[f:FEEDBACK]->(x:Rec) RETURN x.id AS id, f.value AS value, f.at AS at',
    )
    assert {(r["id"], r["value"], r["at"]) for r in rows} == {
        ("s3_r1_1", "like", "2026-11-03T10:05:00Z"),
        ("s3_r1_2", "like", "2026-11-03T10:06:00Z"),
        ("s3_r1_3", "dislike", "2026-11-03T10:07:00Z"),
    }


def test_t49_a2_mi_piace_per_sessione(demo):
    rows = _query(
        demo["rl"],
        "UNWIND $sids AS sid MATCH (s:Session {id: sid})-[:RAN]->(:Run)-[:PRODUCED]->(x:Rec)"
        '<-[f:FEEDBACK {value: "like"}]-(:User) RETURN sid AS sid, count(f) AS n',
        {"sids": ["s1", "s2", "s3"]},
    )
    assert {r["sid"]: r["n"] for r in rows} == {"s3": 2}


def test_t49_a2_profilo_dai_nodi_b_delle_prove_con_like(demo):
    rows = _query(
        demo["rl"],
        'MATCH (:User {id: "me"})-[:FEEDBACK {value: "like"}]->(:Rec)-[:EVIDENCE]->(b) '
        "WHERE b:Author OR b:Subject OR b:List RETURN DISTINCT b.key AS key",
    )
    assert {r["key"] for r in rows} == {AUTHOR, SUBJECT}


def test_t49_a2_write_rl_con_sessions_scrive_le_sessioni(demo, tmp_path):
    from olbuild.make_rl import write_rl

    out = write_rl(demo["snapshot"], tmp_path / "rl", sessions=demo["export"])
    assert out["written"] is True
    rows = _query(tmp_path / "rl" / out["path"], "MATCH (s:Session) RETURN count(s) AS n")
    assert rows[0]["n"] == 3


def test_t49_a2_write_rl_senza_sessions_non_scrive_nodi_utente(demo, tmp_path):
    from olbuild.make_rl import write_rl

    out = write_rl(demo["snapshot"], tmp_path / "rl")
    assert out["written"] is True
    path = tmp_path / "rl" / out["path"]
    for label in ("User", "Session", "Run", "Rec", "Step"):
        assert _query(path, f"MATCH (n:{label}) RETURN count(n) AS n")[0]["n"] == 0
    works = _query(path, "MATCH (w:Work) RETURN count(w) AS n")[0]["n"]
    assert works == len(demo["snapshot"]["works"])


def test_t49_a3_senza_strumento_nativo_riesce_senza_scrivere_il_rl_e_lo_segnala(demo, tmp_path, monkeypatch, capsys):
    from olbuild.cli import main

    monkeypatch.setitem(sys.modules, "relate", None)
    rl_out = tmp_path / "rl"
    try:
        code = main(
            ["rl", "--snapshot", str(demo["snap_path"]), "--sessions", str(demo["sessions_path"]), "--rl-out", str(rl_out)]
        )
    except SystemExit as err:
        code = err.code
    assert code == 0
    assert not (list(rl_out.glob("*.rl*")) if rl_out.exists() else [])
    lines = [line for line in capsys.readouterr().out.splitlines() if line.strip()]
    info = json.loads(lines[-1])
    assert info["written"] is False
    assert isinstance(info["reason"], str) and info["reason"].strip()
