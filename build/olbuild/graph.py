from collections import Counter
from dataclasses import dataclass, field

from olbuild.parse import OLList, Work, make_blurb, subject_key


@dataclass
class Graph:
    works: dict[str, Work]
    author_names: dict[str, str]
    subject_labels: dict[str, str]
    list_labels: dict[str, str]
    edges: dict[str, list[tuple[str, str]]] = field(default_factory=dict)

    def degrees(self) -> Counter:
        counts: Counter = Counter()
        for pairs in self.edges.values():
            for work, b in pairs:
                counts[work] += 1
                counts[b] += 1
        return counts


def build_graph(
    works: dict[str, Work],
    author_names: dict[str, str],
    lists: list[OLList],
    edition_works: dict[str, str],
) -> Graph:
    written_by: list[tuple[str, str]] = []
    has_subject: list[tuple[str, str]] = []
    label_votes: dict[str, Counter] = {}
    for wkey in sorted(works):
        work = works[wkey]
        for akey in dict.fromkeys(work.author_keys):
            if akey in author_names:
                written_by.append((wkey, akey))
        seen: set[str] = set()
        for label in work.subjects:
            skey = subject_key(label)
            if skey is None:
                continue
            label_votes.setdefault(skey, Counter())[label.strip()] += 1
            if skey not in seen:
                seen.add(skey)
                has_subject.append((wkey, skey))
    subject_labels = {
        skey: sorted(votes.items(), key=lambda item: (-item[1], item[0]))[0][0]
        for skey, votes in label_votes.items()
    }
    in_list: list[tuple[str, str]] = []
    list_labels: dict[str, str] = {}
    for ol_list in sorted(lists, key=lambda x: x.key):
        members = []
        for ref in ol_list.work_keys:
            wkey = edition_works.get(ref.removeprefix("edition:")) if ref.startswith("edition:") else ref
            if wkey in works and wkey not in members:
                members.append(wkey)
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
