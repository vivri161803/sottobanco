EXPECTED_IDS = [
    "literary",
    "crime",
    "scifi",
    "fantasy",
    "romance",
    "horror",
    "historical",
    "nonfiction",
    "memoir",
    "poetry",
    "kids",
    "other",
]


def test_t4_genres_dodici_id_nell_ordine_di_d6():
    from olbuild.genres import GENRES

    assert [g.id for g in GENRES] == EXPECTED_IDS


def test_t4_genres_other_ultimo_senza_descrizione_ne_parole_chiave():
    from olbuild.genres import GENRES

    other = GENRES[-1]
    assert other.id == "other"
    assert not other.description
    assert not other.keywords


def test_t4_genres_gli_altri_hanno_descrizione_e_parole_chiave():
    from olbuild.genres import GENRES

    for genre in GENRES[:-1]:
        assert genre.description
        assert len(genre.keywords) > 0
        assert all(isinstance(k, str) for k in genre.keywords)


def test_t4_genres_scifi_ha_la_descrizione_di_d6():
    from olbuild.genres import GENRES

    scifi = next(g for g in GENRES if g.id == "scifi")
    assert scifi.description == "Science fiction about the future, space and technology"
    assert "space opera" in scifi.keywords
