import itertools
import string

from conftest import author_row, edition_row, list_row, work_row

YEARS = ["2022", "2023", "2024", "2025", "2026"]


def spike(stats):
    assert stats is not None
    return stats["spike"]


def test_t5_a1_conteggio_work_per_anno(run_build):
    works = []
    editions = []
    plan = {"2022": 1, "2023": 2, "2024": 0, "2025": 3, "2026": 1}
    n = 0
    for year, count in plan.items():
        for _ in range(count):
            n += 1
            works.append(work_row(f"W{n}", authors=["A1"]))
            editions.append(edition_row(f"E{n}", f"W{n}", publish_date=year, languages=["eng"]))
    works.append(work_row("NODESC", authors=["A1"], description=None))
    editions.append(edition_row("ENODESC", "NODESC", publish_date="2023"))
    works.append(work_row("FEWSUBJ", authors=["A1"], subjects=["Only one", "Only two"]))
    editions.append(edition_row("EFEWSUBJ", "FEWSUBJ", publish_date="2023"))
    result = run_build(works, editions, [author_row("A1", "Ann")], [])
    assert result["code"] == 0
    per_year = spike(result["stats"])["per_year"]
    assert sorted(per_year) == YEARS
    assert {y: per_year[y]["works"] for y in YEARS} == plan


def test_t5_a1_liste_con_almeno_sei_libri_per_anno(run_build):
    works = []
    editions = []
    for n in range(1, 13):
        year = "2023" if n <= 7 else "2025"
        works.append(work_row(f"W{n}", authors=["A1"]))
        editions.append(edition_row(f"E{n}", f"W{n}", publish_date=year))
    lists = [
        list_row("L1", [f"/works/W{n}" for n in range(1, 7)]),
        list_row("L2", [f"/works/W{n}" for n in range(8, 12)]),
        list_row("L3", [f"/works/W{n}" for n in range(1, 6)]),
    ]
    result = run_build(works, editions, [author_row("A1", "Ann")], lists)
    per_year = spike(result["stats"])["per_year"]
    assert per_year["2023"]["lists"] == 1
    assert per_year["2025"]["lists"] == 0
    assert per_year["2022"]["lists"] == 0
    assert sorted(per_year) == YEARS


def test_t5_a1_anni_riportati_anche_con_finestra_piu_corta(tmp_path, make_dumps):
    from olbuild.cli import main
    import json

    dumps = make_dumps(
        works=[work_row("W1", authors=["A1"]), work_row("W2", authors=["A1"])],
        editions=[edition_row("E1", "W1", publish_date="2022"), edition_row("E2", "W2", publish_date="2026")],
        authors=[author_row("A1", "Ann")],
    )
    stats_path = tmp_path / "s" / "stats.json"
    code = main(
        ["build", "--dumps", str(dumps), "--out", str(tmp_path / "o"), "--rl-out", str(tmp_path / "r"),
         "--stats-out", str(stats_path), "--max-years", "2"]
    )
    assert code == 0
    per_year = json.loads(stats_path.read_text())["spike"]["per_year"]
    assert sorted(per_year) == YEARS
    assert per_year["2022"]["works"] == 1
    assert per_year["2026"]["works"] == 1


def test_t5_a2_quota_work_senza_lingua(run_build):
    works = [work_row(f"W{n}", authors=["A1"]) for n in range(1, 5)]
    editions = [
        edition_row("E1", "W1", publish_date="2023", languages=["eng"]),
        edition_row("E2", "W2", publish_date="2023", languages=["fre"]),
        edition_row("E3", "W3", publish_date="2024", languages=["eng", "ita"]),
        edition_row("E4", "W4", publish_date="2024"),
    ]
    result = run_build(works, editions, [author_row("A1", "Ann")], [])
    assert spike(result["stats"])["works_without_language_share"] == 0.25


def test_t5_a2_distribuzione_gradi_per_tipo_di_nodo(run_build):
    works = [
        work_row("W1", authors=["A1"]),
        work_row("W2", authors=["A1"]),
        work_row("W3", authors=["A2"]),
    ]
    editions = [edition_row(f"E{n}", f"W{n}", publish_date="2024") for n in (1, 2, 3)]
    authors = [author_row("A1", "Ann"), author_row("A2", "Bob")]
    lists = [list_row("L1", ["/works/W1", "/works/W2"])]
    result = run_build(works, editions, authors, lists)
    dist = spike(result["stats"])["degree_distribution"]
    assert {str(k): v for k, v in dist["author"].items()} == {"1": 1, "2": 1}
    assert {str(k): v for k, v in dist["subject"].items()} == {"3": 3}
    assert {str(k): v for k, v in dist["list"].items()} == {"2": 1}


def make_authors_case(total_authors=55):
    works = []
    editions = []
    authors = []
    n = 0
    for k in range(total_authors):
        count = 3 if k == 0 else 2 if k == 1 else 1
        authors.append(author_row(f"A{k}", f"Name {k}"))
        for _ in range(count):
            n += 1
            works.append(work_row(f"W{n}", authors=[f"A{k}"]))
            editions.append(edition_row(f"E{n}", f"W{n}", publish_date="2024"))
    return works, editions, authors


def test_t5_a2_cinquanta_autori_di_grado_piu_alto(run_build):
    works, editions, authors = make_authors_case(55)
    result = run_build(works, editions, authors, [])
    top = spike(result["stats"])["top_authors"]
    assert len(top) == 50
    degrees = [a["degree"] for a in top]
    assert degrees == sorted(degrees, reverse=True)
    assert (top[0]["key"], top[0]["name"], top[0]["degree"]) == ("author:A0", "Name 0", 3)
    assert (top[1]["key"], top[1]["name"], top[1]["degree"]) == ("author:A1", "Name 1", 2)


def test_t5_a2_autori_meno_di_cinquanta_sono_tutti_riportati(run_build):
    works, editions, authors = make_authors_case(4)
    result = run_build(works, editions, authors, [])
    top = spike(result["stats"])["top_authors"]
    assert [a["degree"] for a in top] == [3, 2, 1, 1]


def test_t5_a2_work_che_cambiano_anno_con_prima_pubblicazione(run_build):
    works = [
        work_row("A", authors=["A1"], first_publish_date="1998"),
        work_row("B", authors=["A1"], first_publish_date="2022"),
        work_row("C", authors=["A1"]),
        work_row("D", authors=["A1"], first_publish_date="2024"),
    ]
    editions = [
        edition_row("EA", "A", publish_date="2025"),
        edition_row("EB", "B", publish_date="2024"),
        edition_row("EC", "C", publish_date="2023"),
        edition_row("ED", "D", publish_date="2024"),
    ]
    result = run_build(works, editions, [author_row("A1", "Ann")], [])
    changes = spike(result["stats"])["year_changes"]
    assert changes["changed"] == 2
    assert changes["left_window"] == 1


def test_t5_a3_campione_di_cinquanta_subject_con_genere(run_build):
    labels = ["".join(p) + " topic" for p in itertools.islice(itertools.product(string.ascii_lowercase, repeat=2), 60)]
    works = []
    editions = []
    for n in range(20):
        works.append(work_row(f"W{n}", authors=["A1"], subjects=labels[3 * n : 3 * n + 3]))
        editions.append(edition_row(f"E{n}", f"W{n}", publish_date="2024"))
    result = run_build(works, editions, [author_row("A1", "Ann")], [])
    sample = spike(result["stats"])["genre_sample"]
    assert len(sample) == 50
    assert len({s["subject"] for s in sample}) == 50
    assert all("genre" in s for s in sample)


def test_t5_a3_campione_con_meno_di_cinquanta_subject_li_riporta_tutti(run_build):
    works = [work_row("W1", authors=["A1"])]
    editions = [edition_row("E1", "W1", publish_date="2024")]
    result = run_build(works, editions, [author_row("A1", "Ann")], [])
    sample = spike(result["stats"])["genre_sample"]
    assert len(sample) == 3
    assert all("genre" in s for s in sample)
