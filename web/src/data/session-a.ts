// Session A — by mood, run with Both. Pixie and ToG share 4 books.
// Explanations use [c1]-style citations; the UI turns them into superscript note marks.

import type { ClaimKind } from "../types";

export interface MockClaim { id: string; kind: ClaimKind; seed: string; via: string; viaLabel: string; hint: string; through?: string }
export interface MockRec {
  rank: number; book: string; score: number;
  seeds: { id: string; share: number }[];
  claims: MockClaim[];
  explanation: { source: "llm" | "template"; text: string; fallback?: boolean };
}

export const SEEDS_A = [
  { id: "OL1013W", w: 0.33 }, { id: "OL1001W", w: 0.27 }, { id: "OL1004W", w: 0.2 }, { id: "OL1024W", w: 0.13 }, { id: "OL1009W", w: 0.07 },
];

const c = (id: string, kind: ClaimKind, seed: string, via: string, viaLabel: string, hint: string, through?: string): MockClaim => ({ id, kind, seed, via, viaLabel, hint, through });

export const PIXIE_A: MockRec[] = [
  { rank: 1, book: "OL1040W", score: 1.0, seeds: [{ id: "OL1013W", share: 0.62 }, { id: "OL1001W", share: 0.38 }],
    claims: [c("c1", "shared_subject", "OL1013W", "subject:lettere", "correspondence", "shares the subject correspondence with Nordljus"), c("c2", "same_list", "OL1001W", "list:compagnia", "Books that keep you company", "is in the list Books that keep you company with La stanza delle arance")],
    explanation: { source: "llm", text: "As in *Nordljus*, loneliness here travels by letter[c1]; and it sits among the books that keep you company, next to *La stanza delle arance*[c2]." } },
  { rank: 2, book: "OL1005W", score: 0.91, seeds: [{ id: "OL1004W", share: 0.58 }, { id: "OL1013W", share: 0.42 }],
    claims: [c("c1", "same_author", "OL1004W", "author:thorne", "Elias Thorne", "same author as The Quiet Orbit"), c("c2", "shared_subject", "OL1013W", "subject:lettere", "correspondence", "shares the subject correspondence with Nordljus")],
    explanation: { source: "llm", text: "By the author of *The Quiet Orbit*[c1], and another loneliness that eases letter by letter, as in *Nordljus*[c2]." } },
  { rank: 3, book: "OL1018W", score: 0.84, seeds: [{ id: "OL1013W", share: 1 }],
    claims: [c("c1", "shared_subject", "OL1013W", "subject:isole", "islands", "shares the subject islands with Nordljus")],
    explanation: { source: "template", text: "Because you picked *Nordljus*: shares the subject islands with *Nordljus*[c1].", fallback: true } },
  { rank: 4, book: "OL1023W", score: 0.77, seeds: [{ id: "OL1001W", share: 0.55 }, { id: "OL1013W", share: 0.45 }],
    claims: [c("c1", "shared_subject", "OL1001W", "subject:lutto", "grief", "shares the subject grief with La stanza delle arance"), c("c2", "shared_subject", "OL1013W", "subject:isole", "islands", "shares the subject islands with Nordljus")],
    explanation: { source: "llm", text: "Grief written as a house you have to let go of, as in *La stanza delle arance*[c1]; and an island, like *Nordljus*[c2]." } },
  { rank: 5, book: "OL1007W", score: 0.71, seeds: [{ id: "OL1024W", share: 0.6 }, { id: "OL1001W", share: 0.4 }],
    claims: [c("c1", "shared_subject", "OL1024W", "subject:solitudine", "loneliness", "shares the subject loneliness with Come stare da soli"), c("c2", "same_list", "OL1001W", "list:compagnia", "Books that keep you company", "is in the list Books that keep you company with La stanza delle arance")],
    explanation: { source: "llm", text: "A winter alone in other people's houses: the same quiet as *Come stare da soli*[c1], in the same list as *La stanza delle arance*[c2]." } },
  { rank: 6, book: "OL1015W", score: 0.66, seeds: [{ id: "OL1004W", share: 0.64 }, { id: "OL1009W", share: 0.36 }],
    claims: [c("c1", "shared_subject", "OL1004W", "subject:ai", "artificial intelligence", "shares the subject artificial intelligence with The Quiet Orbit"), c("c2", "shared_subject", "OL1009W", "subject:lutto", "grief", "shares the subject grief with The Lemon Year")],
    explanation: { source: "llm", text: "A machine that keeps someone company, as in *The Quiet Orbit*[c1], written out of grief like *The Lemon Year*[c2]." } },
  { rank: 7, book: "OL1022W", score: 0.6, seeds: [{ id: "OL1013W", share: 1 }],
    claims: [c("c1", "same_list", "OL1013W", "list:compagnia", "Books that keep you company", "is in the list Books that keep you company with Nordljus")],
    explanation: { source: "llm", text: "Night-shift poems, kept in the same list as *Nordljus*[c1]." } },
  { rank: 8, book: "OL1003W", score: 0.55, seeds: [{ id: "OL1001W", share: 0.7 }, { id: "OL1009W", share: 0.3 }],
    claims: [c("c1", "same_author", "OL1001W", "author:silvestri", "Marta Silvestri", "same author as La stanza delle arance"), c("c2", "shared_subject", "OL1009W", "subject:cucina", "cooking", "shares the subject cooking with The Lemon Year")],
    explanation: { source: "llm", text: "By the author of *La stanza delle arance*[c1], and like *The Lemon Year* it remembers people through food[c2]." } },
  { rank: 9, book: "OL1039W", score: 0.49, seeds: [{ id: "OL1013W", share: 1 }],
    claims: [c("c1", "shared_subject", "OL1013W", "subject:lettere", "correspondence", "shares the subject correspondence with Nordljus")],
    explanation: { source: "llm", text: "Letters as the only way to reach anyone, as in *Nordljus*[c1]." } },
  { rank: 10, book: "OL1002W", score: 0.44, seeds: [{ id: "OL1001W", share: 1 }],
    claims: [c("c1", "same_author", "OL1001W", "author:silvestri", "Marta Silvestri", "same author as La stanza delle arance")],
    explanation: { source: "template", text: "Because you picked *La stanza delle arance*: same author as *La stanza delle arance*[c1]." } },
];

export const TOG_A: MockRec[] = [
  { rank: 1, book: "OL1005W", score: 0.95, seeds: [{ id: "OL1004W", share: 0.6 }, { id: "OL1024W", share: 0.4 }],
    claims: [c("c1", "same_author", "OL1004W", "author:thorne", "Elias Thorne", "same author as The Quiet Orbit"), c("c2", "shared_subject", "OL1024W", "subject:solitudine", "loneliness", "shares the subject loneliness with Come stare da soli")],
    explanation: { source: "llm", text: "By the author of *The Quiet Orbit*[c1], and a loneliness that *Come stare da soli* would recognise[c2]." } },
  { rank: 2, book: "OL1040W", score: 0.92, seeds: [{ id: "OL1013W", share: 1 }],
    claims: [c("c1", "shared_subject", "OL1013W", "subject:lettere", "correspondence", "shares the subject correspondence with Nordljus"), c("c2", "same_list", "OL1013W", "list:compagnia", "Books that keep you company", "is in the list Books that keep you company with Nordljus")],
    explanation: { source: "llm", text: "As in *Nordljus*, loneliness here travels by letter[c1], and it sits in the same list as *Nordljus*[c2]." } },
  { rank: 3, book: "OL1015W", score: 0.88, seeds: [{ id: "OL1004W", share: 0.55 }, { id: "OL1001W", share: 0.45 }],
    claims: [c("c1", "shared_subject", "OL1004W", "subject:ai", "artificial intelligence", "shares the subject artificial intelligence with The Quiet Orbit"), c("c2", "shared_subject", "OL1001W", "subject:lutto", "grief", "shares the subject grief with La stanza delle arance")],
    explanation: { source: "llm", text: "A machine that keeps someone company, as in *The Quiet Orbit*[c1], written out of grief like *La stanza delle arance*[c2]." } },
  { rank: 4, book: "OL1025W", score: 0.81, seeds: [{ id: "OL1009W", share: 0.5 }, { id: "OL1004W", share: 0.5 }],
    claims: [c("c1", "shared_subject", "OL1009W", "subject:lutto", "grief", "shares the subject grief with The Lemon Year"), c("c2", "shared_subject", "OL1004W", "subject:ai", "artificial intelligence", "shares the subject artificial intelligence with The Quiet Orbit")],
    explanation: { source: "llm", text: "Grief kept alive in messages and voice notes: close to *The Lemon Year*[c1], and to the machines of *The Quiet Orbit*[c2]." } },
  { rank: 5, book: "OL1033W", score: 0.76, seeds: [{ id: "OL1013W", share: 1 }],
    claims: [c("c1", "shared_subject", "OL1013W", "subject:lettere", "correspondence", "shares the subject correspondence with Nordljus")],
    explanation: { source: "llm", text: "Letters that hold a family together across distance, the correspondence of *Nordljus*[c1]." } },
  { rank: 6, book: "OL1023W", score: 0.72, seeds: [{ id: "OL1009W", share: 1 }],
    claims: [c("c1", "shared_subject", "OL1009W", "subject:lutto", "grief", "shares the subject grief with The Lemon Year")],
    explanation: { source: "llm", text: "Grief written as a house you have to let go of, close to *The Lemon Year*[c1]." } },
  { rank: 7, book: "OL1035W", score: 0.67, seeds: [{ id: "OL1001W", share: 1 }],
    claims: [c("c1", "shared_subject", "OL1001W", "subject:lutto", "grief", "shares the subject grief with La stanza delle arance")],
    explanation: { source: "llm", text: "Two sisters, a house by the sea and a loss to sort through, as in *La stanza delle arance*[c1]." } },
  { rank: 8, book: "OL1034W", score: 0.61, seeds: [{ id: "OL1024W", share: 1 }],
    claims: [c("c1", "shared_subject", "OL1024W", "subject:solitudine", "loneliness", "shares the subject loneliness with Come stare da soli")],
    explanation: { source: "llm", text: "A girl alone in a new city who writes it all down, the loneliness *Come stare da soli* talks about[c1]." } },
  { rank: 9, book: "OL1029W", score: 0.55, seeds: [{ id: "OL1004W", share: 1 }],
    claims: [c("c1", "shared_subject", "OL1004W", "subject:space", "space opera", "shares the subject space opera with The Quiet Orbit")],
    explanation: { source: "template", text: "Because you picked *The Quiet Orbit*: shares the subject space opera with *The Quiet Orbit*[c1]." } },
  { rank: 10, book: "OL1030W", score: 0.5, seeds: [{ id: "OL1001W", share: 1 }],
    claims: [c("c1", "indirect", "OL1001W", "subject:famiglia", "family memory", "linked to La stanza delle arance through Quello che resta del pane", "OL1003W")],
    explanation: { source: "llm", text: "A family story rebuilt along a river, reached from *La stanza delle arance* through *Quello che resta del pane*[c1]." } },
];

/** ToG notebook for session A. */
export const TOG_STEPS_A = [
  { i: 1, title: "from your books to the bridges", seconds: 4.1,
    chosen: [
      { id: "subject:lettere", label: "correspondence", kind: "subject" as const, score: 0.91, why: "whoever writes letters writes to someone: that is the company you're after." },
      { id: "list:compagnia", label: "Books that keep you company", kind: "list" as const, score: 0.86, why: "a list made for exactly this mood." },
      { id: "author:thorne", label: "Elias Thorne", kind: "author" as const, score: 0.74, why: "writes gentle loneliness, even in space." },
    ],
    pruned: [{ label: "islands", score: 0.42 }, { label: "Grief and renewal", score: 0.38 }, { label: "Naples", score: 0.21 }],
    entered: 14,
    cypher: "MATCH (s:Work)-[r]->(b)\nWHERE s.id IN $seeds\nRETURN b.id, b.label, type(r), b.degree\nORDER BY b.degree ASC LIMIT 40" },
  { i: 2, title: "from the bridges to the books", seconds: 5.3,
    chosen: [
      { id: "subject:lutto", label: "grief", kind: "subject" as const, score: 0.83, why: "the sadness in your sentence has a name here." },
      { id: "subject:ai", label: "artificial intelligence", kind: "subject" as const, score: 0.71, why: "machines that keep someone company, as in The Quiet Orbit." },
      { id: "subject:solitudine", label: "loneliness", kind: "subject" as const, score: 0.66, why: "the word you used, almost." },
    ],
    pruned: [{ label: "the sea", score: 0.33 }, { label: "Summer novels", score: 0.18 }],
    entered: 31,
    cypher: "MATCH (b)<-[r]-(c:Work)\nWHERE b.id IN $chosen AND NOT c.id IN $seen\nRETURN c.id, c.title, type(r), b.id\nLIMIT 60" },
];

export const RUN_A = {
  date: "5 Dec 2026, 21:14",
  pixie: { durationMs: 840, steps: 61230, params: "N 100000 · α 0.5 · k 10 · rng_seed 42", llmCalls: 1 },
  tog: { durationMs: 11800, params: "D 2 · N 3 · M 10", llmCalls: 5, model: "openai/gpt-4.1-mini" },
};
