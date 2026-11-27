from dataclasses import dataclass


@dataclass(frozen=True)
class Genre:
    id: str
    description: str
    keywords: tuple[str, ...]


GENRES: list[Genre] = [
    Genre(
        id="literary",
        description="Literary fiction about character, relationships and ideas",
        keywords=("literary", "domestic fiction", "psychological fiction"),
    ),
    Genre(
        id="crime",
        description="Crime, mystery, detective and thriller stories",
        keywords=("mystery", "detective", "crime", "thriller", "suspense", "murder"),
    ),
    Genre(
        id="scifi",
        description="Science fiction about the future, space and technology",
        keywords=("science fiction", "space opera", "dystopia", "cyberpunk", "robots"),
    ),
    Genre(
        id="fantasy",
        description="Fantasy with magic, myth and invented worlds",
        keywords=("fantasy", "magic", "dragons", "wizards", "fairy tales"),
    ),
    Genre(
        id="romance",
        description="Romance and love stories",
        keywords=("romance", "love stories", "romantic"),
    ),
    Genre(
        id="horror",
        description="Horror, ghosts and the supernatural",
        keywords=("horror", "ghost", "vampires", "supernatural"),
    ),
    Genre(
        id="historical",
        description="Historical fiction set in the past",
        keywords=("historical fiction", "history"),
    ),
    Genre(
        id="nonfiction",
        description="Non-fiction: essays, science, society, how-to",
        keywords=("essays", "science", "politics", "economics", "self-help", "cooking"),
    ),
    Genre(
        id="memoir",
        description="Biography, autobiography and memoir",
        keywords=("biography", "autobiography", "memoir"),
    ),
    Genre(
        id="poetry",
        description="Poetry and verse",
        keywords=("poetry", "poems", "verse"),
    ),
    Genre(
        id="kids",
        description="Books for children and young adults",
        keywords=("juvenile", "children", "young adult", "picture books"),
    ),
    Genre(
        id="other",
        description="",
        keywords=(),
    ),
]
