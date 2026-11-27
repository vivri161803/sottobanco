from collections import Counter
from dataclasses import dataclass, field

from olbuild.derive import (
    EMBEDDING_MODEL,
    Encoder,
    cached_encoder,
    merge_subjects,
    subject_genres,
    work_embeddings,
    work_genre,
)
from olbuild.parse import OLList, Work, list_work_keys, make_blurb


SUBJECT_KIND_PRIORITY = {"subject": 0, "place": 1, "time": 2}


@dataclass
class Graph:
    works: dict[str, Work]
    author_names: dict[str, str]
    subject_labels: dict[str, str]
    list_labels: dict[str, str]
    edges: dict[str, list[tuple[str, str]]] = field(default_factory=dict)
    work_genres: dict[str, str] = field(default_factory=dict)
    subject_genres: dict[str, str] = field(default_factory=dict)
    work_embeddings: dict[str, str] = field(default_factory=dict)
    embedding_model: str = "none"
    all_author_names: dict[str, str] = field(default_factory=dict)
    subject_kinds: dict[str, str] = field(default_factory=dict)

    def degrees(self) -> Counter:
        counts: Counter = Counter()
        for pairs in self.edges.values():
            for work, b in pairs:
                counts[work] += 1
                counts[b] += 1
        return counts

    def node_count(self) -> int:
        return len(self.works) + len(self.author_names) + len(self.subject_labels) + len(self.list_labels)


def _work_subject_items(work: Work, with_places: bool) -> list[tuple[str, str]]:
    items = [(label, "subject") for label in work.subjects]
    if with_places:
        items.extend((label, "place") for label in work.subject_places)
        items.extend((label, "time") for label in work.subject_times)
    return items


def _higher_priority_kind(current: str | None, candidate: str) -> str:
    if current is None or SUBJECT_KIND_PRIORITY[candidate] < SUBJECT_KIND_PRIORITY[current]:
        return candidate
    return current


def build_graph(
    works: dict[str, Work],
    author_names: dict[str, str],
    lists: list[OLList],
    edition_works: dict[str, str],
    encode: Encoder | None = None,
    with_places: bool = False,
    display_names: dict[str, str] | None = None,
) -> Graph:
    label_counts: Counter[str] = Counter()
    for wkey in sorted(works):
        for label, _ in _work_subject_items(works[wkey], with_places):
            cleaned = label.strip()
            if cleaned:
                label_counts[cleaned] += 1
    query_encode = cached_encoder(encode) if encode is not None else None
    merged = merge_subjects(dict(label_counts), query_encode)
    written_by: list[tuple[str, str]] = []
    has_subject: list[tuple[str, str]] = []
    subject_labels: dict[str, str] = {}
    subject_kinds: dict[str, str] = {}
    work_subjects: dict[str, list[str]] = {}
    for wkey in sorted(works):
        work = works[wkey]
        for akey in dict.fromkeys(work.author_keys):
            if akey in author_names:
                written_by.append((wkey, akey))
        seen: list[str] = []
        seen_set: set[str] = set()
        for label, kind in _work_subject_items(work, with_places):
            entry = merged.get(label.strip())
            if entry is None:
                continue
            skey, slabel = entry
            subject_labels[skey] = slabel
            if with_places:
                subject_kinds[skey] = _higher_priority_kind(subject_kinds.get(skey), kind)
            if skey not in seen_set:
                seen_set.add(skey)
                seen.append(skey)
                has_subject.append((wkey, skey))
        work_subjects[wkey] = seen
    genres_by_label = subject_genres(list(dict.fromkeys(subject_labels.values())), query_encode)
    del query_encode
    work_genres = {
        wkey: work_genre([genres_by_label[subject_labels[skey]] for skey in skeys])
        for wkey, skeys in work_subjects.items()
    }
    in_list: list[tuple[str, str]] = []
    list_labels: dict[str, str] = {}
    for ol_list in sorted(lists, key=lambda x: x.key):
        members = [wkey for wkey in list_work_keys(ol_list, edition_works) if wkey in works]
        if members:
            list_labels[ol_list.key] = ol_list.label
            in_list.extend((wkey, ol_list.key) for wkey in members)
    used_authors = {b for _, b in written_by}
    return Graph(
        works=works,
        author_names={k: v for k, v in author_names.items() if k in used_authors},
        subject_labels=subject_labels,
        list_labels=list_labels,
        edges={"WRITTEN_BY": written_by, "HAS_SUBJECT": has_subject, "IN_LIST": sorted(in_list)},
        work_genres=work_genres,
        subject_genres={skey: genres_by_label[label] or "other" for skey, label in subject_labels.items()},
        work_embeddings=work_embeddings(works, encode) if encode is not None else {},
        embedding_model=EMBEDDING_MODEL if encode is not None else "none",
        all_author_names={**(display_names or {}), **author_names},
        subject_kinds=subject_kinds,
    )


def narrow_graph(graph: Graph, works: dict[str, Work]) -> Graph:
    edges = {
        kind: [(w, b) for w, b in pairs if w in works]
        for kind, pairs in graph.edges.items()
    }
    used_authors = {b for _, b in edges.get("WRITTEN_BY", ())}
    used_subjects = {b for _, b in edges.get("HAS_SUBJECT", ())}
    used_lists = {b for _, b in edges.get("IN_LIST", ())}
    return Graph(
        works=works,
        author_names={k: v for k, v in graph.author_names.items() if k in used_authors},
        subject_labels={k: v for k, v in graph.subject_labels.items() if k in used_subjects},
        list_labels={k: v for k, v in graph.list_labels.items() if k in used_lists},
        edges=edges,
        work_genres={k: v for k, v in graph.work_genres.items() if k in works},
        subject_genres={k: v for k, v in graph.subject_genres.items() if k in used_subjects},
        work_embeddings={k: v for k, v in graph.work_embeddings.items() if k in works},
        embedding_model=graph.embedding_model,
        all_author_names=graph.all_author_names,
        subject_kinds={k: v for k, v in graph.subject_kinds.items() if k in used_subjects},
    )


def work_record(work: Work, author_names: dict[str, str], genre: str, emb: str) -> dict:
    return {
        "key": work.key,
        "title": work.title,
        "first_year": work.first_year,
        "languages": sorted(work.languages),
        "genre": genre,
        "blurb": make_blurb(work.description),
        "authors": [author_names[a] for a in dict.fromkeys(work.author_keys) if a in author_names],
        "emb": emb,
    }
