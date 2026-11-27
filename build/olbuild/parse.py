import gzip
import re
import unicodedata
from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path

from olbuild.dumps import DumpStats, iter_records

YEAR_RE = re.compile(r"(?<!\d)(1[5-9]\d\d|20\d\d)(?!\d)")
BLURB_CHARS = 300
PLACEHOLDER_AUTHORS = {"anonymous", "unknown", "various", "collectif", "n/a"}
ORGANISATION_WORDS = {
    "publishers", "publishing", "university", "universitatea", "universidad", "universität",
    "université", "università", "faculty", "institute",
}
SURNAME_LIKE_ORGANISATION_WORDS = {"press", "publisher", "center", "centre", "institut"}
ORGANISATION_RE = re.compile(r"\w+", re.UNICODE)
INITIAL_RE = re.compile(r"(?<!\w)\w\.", re.UNICODE)


def is_placeholder_author(name: str) -> bool:
    lowered = name.strip().lower()
    if lowered in PLACEHOLDER_AUTHORS:
        return True
    words = set(ORGANISATION_RE.findall(lowered))
    if words & ORGANISATION_WORDS:
        return True
    return bool(words & SURNAME_LIKE_ORGANISATION_WORDS) and not INITIAL_RE.search(lowered)


@dataclass(slots=True)
class Work:
    key: str
    title: str
    description: str
    subjects: list[str]
    author_keys: list[str]
    first_publish_year: int | None
    years: list[int] = field(default_factory=list)
    languages: set[str] = field(default_factory=set)
    subject_places: list[str] = field(default_factory=list)
    subject_times: list[str] = field(default_factory=list)

    @property
    def first_year(self) -> int | None:
        candidates = list(self.years)
        if self.first_publish_year is not None:
            candidates.append(self.first_publish_year)
        return min(candidates) if candidates else None


@dataclass
class OLList:
    key: str
    label: str
    work_keys: list[str]


def parse_year(value: object) -> int | None:
    if not isinstance(value, str):
        return None
    match = YEAR_RE.search(value)
    return int(match.group(1)) if match else None


def strip_path(key: str) -> str:
    return key.rstrip("/").rsplit("/", 1)[-1]


def normalize_label(label: str) -> str:
    decomposed = unicodedata.normalize("NFKD", label)
    ascii_only = "".join(c for c in decomposed if not unicodedata.combining(c)).lower()
    cleaned = re.sub(r"[^\w\s]", " ", ascii_only)
    return re.sub(r"\s+", " ", cleaned).strip()


def subject_key(label: str) -> str | None:
    normalized = normalize_label(label)
    return f"subject:{normalized.replace(' ', '_')}" if normalized else None


def description_text(value: object) -> str:
    if isinstance(value, dict):
        value = value.get("value")
    return value.strip() if isinstance(value, str) else ""


def make_blurb(description: str) -> str:
    text = re.sub(r"\s+", " ", description).strip()
    if len(text) <= BLURB_CHARS:
        return text
    cut = text[:BLURB_CHARS]
    space = cut.rfind(" ")
    return (cut[:space] if space > 0 else cut).rstrip() + "…"


def _clean_strings(values: object) -> list[str]:
    if not isinstance(values, list):
        return []
    return [s for s in values if isinstance(s, str) and s.strip()]


def iter_works(path: Path, stats: DumpStats | None, with_places: bool = False) -> Iterator[Work]:
    for record in iter_records(path, stats):
        key = record.get("key")
        title = record.get("title")
        if not isinstance(key, str) or not isinstance(title, str) or not title.strip():
            continue
        subjects = _clean_strings(record.get("subjects"))
        subject_places = _clean_strings(record.get("subject_places")) if with_places else []
        subject_times = _clean_strings(record.get("subject_times")) if with_places else []
        author_keys = []
        for entry in record.get("authors") or []:
            author = entry.get("author") if isinstance(entry, dict) else None
            akey = author.get("key") if isinstance(author, dict) else None
            if isinstance(akey, str):
                author_keys.append(f"author:{strip_path(akey)}")
        yield Work(
            key=strip_path(key),
            title=title.strip(),
            description=description_text(record.get("description")),
            subjects=subjects,
            author_keys=author_keys,
            first_publish_year=parse_year(record.get("first_publish_date")),
            subject_places=subject_places,
            subject_times=subject_times,
        )


def parse_works(path: Path, stats: DumpStats) -> dict[str, Work]:
    return {work.key: work for work in iter_works(path, stats)}


def slim_work(work: Work) -> Work:
    return Work(
        key=work.key,
        title="",
        description="",
        subjects=[],
        author_keys=[],
        first_publish_year=work.first_publish_year,
    )


def fill_works(path: Path, works: dict[str, Work], with_places: bool = False) -> None:
    for full in iter_works(path, None, with_places=with_places):
        work = works.get(full.key)
        if work is None:
            continue
        work.title = full.title
        work.description = full.description
        work.subjects = full.subjects
        work.author_keys = full.author_keys
        work.subject_places = full.subject_places
        work.subject_times = full.subject_times


def attach_editions(
    path: Path,
    works: dict[str, Work],
    stats: DumpStats,
    list_editions: set[str] | None = None,
    early_years: dict[str, int | None] | None = None,
) -> dict[str, str]:
    edition_works: dict[str, str] = {}
    wanted = list_editions or set()
    for record in iter_records(path, stats):
        if wanted:
            ekey = record.get("key")
            if isinstance(ekey, str) and strip_path(ekey) in wanted:
                first = _first_work_key(record)
                if first is not None:
                    edition_works[strip_path(ekey)] = first
        year = parse_year(record.get("publish_date"))
        languages = [
            strip_path(lang["key"])
            for lang in record.get("languages") or []
            if isinstance(lang, dict) and isinstance(lang.get("key"), str)
        ]
        for ref in record.get("works") or []:
            wkey = ref.get("key") if isinstance(ref, dict) else None
            if not isinstance(wkey, str):
                continue
            wkey = strip_path(wkey)
            if early_years is not None and year is not None and wkey in early_years:
                known = early_years[wkey]
                early_years[wkey] = year if known is None else min(known, year)
            work = works.get(wkey)
            if work is None:
                continue
            if year is not None:
                work.years.append(year)
            work.languages.update(languages)
    return edition_works


def list_work_keys(ol_list: OLList, edition_works: dict[str, str]) -> list[str]:
    members: list[str] = []
    for ref in ol_list.work_keys:
        wkey = edition_works.get(ref.removeprefix("edition:")) if ref.startswith("edition:") else ref
        if wkey is not None and wkey not in members:
            members.append(wkey)
    return members


def _first_work_key(record: dict) -> str | None:
    for ref in record.get("works") or []:
        wkey = ref.get("key") if isinstance(ref, dict) else None
        if isinstance(wkey, str):
            return strip_path(wkey)
    return None


def edition_to_work(path: Path, edition_keys: set[str], stats: DumpStats) -> dict[str, str]:
    mapping: dict[str, str] = {}
    if not edition_keys:
        return mapping
    for record in iter_records(path, stats):
        key = record.get("key")
        if not isinstance(key, str) or strip_path(key) not in edition_keys:
            continue
        first = _first_work_key(record)
        if first is not None:
            mapping[strip_path(key)] = first
    return mapping


def parse_authors(
    path: Path, wanted: set[str], stats: DumpStats, organisations: dict[str, str] | None = None
) -> dict[str, str]:
    names: dict[str, str] = {}
    for record in iter_records(path, stats):
        key = record.get("key")
        name = record.get("name")
        if not isinstance(key, str) or not isinstance(name, str):
            continue
        akey = f"author:{strip_path(key)}"
        if akey not in wanted or not name.strip():
            continue
        if not is_placeholder_author(name):
            names[akey] = name.strip()
        elif organisations is not None and name.strip().lower() not in PLACEHOLDER_AUTHORS:
            organisations[akey] = name.strip()
    return names


def parse_lists(path: Path, stats: DumpStats) -> tuple[list[OLList], set[str]]:
    lists: list[OLList] = []
    editions: set[str] = set()
    for record in iter_records(path, stats):
        key = record.get("key")
        name = record.get("name")
        if not isinstance(key, str):
            continue
        refs = []
        for seed in record.get("seeds") or []:
            skey = seed.get("key") if isinstance(seed, dict) else seed
            if not isinstance(skey, str):
                continue
            if skey.startswith("/works/"):
                refs.append(strip_path(skey))
            elif skey.startswith("/books/"):
                edition = strip_path(skey)
                editions.add(edition)
                refs.append(f"edition:{edition}")
        label = name.strip() if isinstance(name, str) and name.strip() else strip_path(key)
        lists.append(OLList(key=f"list:{strip_path(key)}", label=label, work_keys=refs))
    return lists, editions


def parse_reading_log(path: Path, stats: DumpStats | None = None) -> set[str]:
    works: set[str] = set()
    with gzip.open(path, "rt", encoding="utf-8", errors="replace") as fh:
        for line in fh:
            columns = line.rstrip("\r\n").split("\t")
            if stats is not None:
                stats.rows += 1
            if len(columns) != 4 or not columns[0].startswith("/works/"):
                if stats is not None:
                    stats.skipped += 1
                    stats.skipped_by_file[path.name] = stats.skipped_by_file.get(path.name, 0) + 1
                continue
            key = strip_path(columns[0])
            if key:
                works.add(key)
    return works
