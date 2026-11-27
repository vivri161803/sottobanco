import type { Book, Bridge, GenreId, Lang } from "../types";

// Mock data: invented but plausible books, 2025–2026, consistent across authors, subjects and lists.
// 8 recurring authors (2–3 books each) + single-book authors; 12 subjects; 5 lists.
// Titles keep their original language (Italian or English); everything the UI says is English.

export const AUTHORS: Record<string, string> = {
  silvestri: "Marta Silvestri", thorne: "Elias Thorne", arcangeli: "Giulia Arcangeli", haddad: "Noor Haddad",
  bellini: "Tomaso Bellini", vallstrom: "Ingrid Vallström", okafor: "Ruth Okafor", fabbri: "Leandro Fabbri",
  monforte: "Chiara Monforte", achterberg: "Samuel Achterberg", rinaldi: "Alessia Rinaldi", castellane: "June Castellane",
  sanna: "Pietro Sanna", aloisi: "Federica Aloisi", reyes: "Daniel Reyes", luxoro: "Caterina Luxoro",
  ellison: "Mira Ellison", russo: "Ida Russo", brandt: "Hugo Brandt", contini: "Sara Contini", marsh: "Lena Marsh",
  ferraris: "Bianca Ferraris", wren: "Thomas Wren", ceriani: "Anna Ceriani", holm: "Clara Holm", gallo: "Matteo Gallo",
  stroud: "Rebecca Stroud", lodi: "Francesca Lodi", marchi: "Elena Marchi", pike: "Owen Pike",
};
export const RECURRING_AUTHORS = ["silvestri", "thorne", "arcangeli", "haddad", "bellini", "vallstrom", "okafor", "fabbri"];
export const authorName = (id: string) => AUTHORS[id] ?? id;

export const SUBJECTS: Record<string, string> = {
  lutto: "grief", solitudine: "loneliness", amicizia: "friendship", napoli: "Naples", mare: "the sea",
  space: "space opera", famiglia: "family memory", isole: "islands", ai: "artificial intelligence",
  cucina: "cooking", montagna: "mountains", lettere: "correspondence",
};

export const LISTS: Record<string, string> = {
  estate: "Summer novels", compagnia: "Books that keep you company", sfgentile: "Gentle science fiction",
  treno: "Mysteries for the train", lutto: "Grief and renewal",
};

type Row = [id: string, title: string, author: string, year: 2025 | 2026, genre: GenreId, langs: Lang[], blurb: string, subjects: string[], lists: string[]];
const R: Row[] = [
  ["OL1001W", "La stanza delle arance", "silvestri", 2025, "literary", ["ita"], "A daughter returns to Naples to clear her mother's flat and finds the letters she never sent.", ["lutto", "napoli", "lettere"], ["lutto", "compagnia"]],
  ["OL1002W", "Il mare di settembre", "silvestri", 2026, "literary", ["ita"], "Three childhood friends meet on Procida for the family house's last summer.", ["amicizia", "isole", "mare"], ["estate"]],
  ["OL1003W", "Quello che resta del pane", "silvestri", 2025, "memoir", ["ita"], "Forty years of a bakery in the Quartieri Spagnoli and the people who worked there.", ["cucina", "napoli", "famiglia"], []],
  ["OL1004W", "The Quiet Orbit", "thorne", 2025, "scifi", ["eng"], "A lone maintenance AI keeps a generation ship running while its crew sleeps.", ["space", "solitudine", "ai"], ["sfgentile", "compagnia"]],
  ["OL1005W", "Letters to a Distant Station", "thorne", 2026, "scifi", ["eng", "ita"], "Two engineers at opposite ends of the solar system fall into a slow correspondence.", ["lettere", "space", "solitudine"], ["sfgentile"]],
  ["OL1006W", "Salt and Static", "thorne", 2025, "scifi", ["eng"], "A coastal radio operator picks up signals from a ship that sank decades ago.", ["mare", "famiglia"], []],
  ["OL1007W", "Le case degli altri", "arcangeli", 2025, "literary", ["ita"], "A translator looks after her neighbours' empty houses through a mountain winter.", ["solitudine", "montagna"], ["compagnia"]],
  ["OL1008W", "L'inverno di Clara", "arcangeli", 2026, "historical", ["ita"], "Trentino, 1944: a teacher hides a boy in a school closed by snow.", ["montagna", "famiglia"], []],
  ["OL1009W", "The Lemon Year", "haddad", 2025, "memoir", ["eng"], "A year of cooking her grandmother's recipes after the funeral, one dish a week.", ["lutto", "cucina", "famiglia"], ["lutto"]],
  ["OL1010W", "Harbour Lights", "haddad", 2026, "romance", ["eng"], "A ferry captain and a chef stranded on the same island for a storm season.", ["isole", "mare", "cucina"], ["estate"]],
  ["OL1011W", "Il commissario e la nebbia", "bellini", 2025, "crime", ["ita"], "A detective close to retirement looks into a drowning in the port of Genoa.", ["mare"], ["treno"]],
  ["OL1012W", "L'ultimo treno per Ventimiglia", "bellini", 2026, "crime", ["ita"], "A murder on a night train: seven passengers, nobody gets off.", [], ["treno"]],
  ["OL1013W", "Nordljus", "vallstrom", 2025, "literary", ["eng", "ita"], "A widower moves to a lighthouse island and starts writing to his late wife.", ["lutto", "isole", "lettere", "solitudine"], ["lutto", "compagnia"]],
  ["OL1014W", "The Ice Archive", "vallstrom", 2026, "crime", ["eng"], "A glaciologist finds a body preserved in a core sample.", ["montagna"], ["treno"]],
  ["OL1015W", "Kindred Machines", "okafor", 2025, "scifi", ["eng"], "A grieving teenager trains a small AI on her brother's messages.", ["ai", "lutto", "amicizia"], ["sfgentile", "lutto"]],
  ["OL1016W", "The Garden Protocol", "okafor", 2026, "scifi", ["eng"], "Botanists and their robots tend the last seed vault on a flooded Earth.", ["ai", "mare"], []],
  ["OL1017W", "Ragazzi di via Foria", "fabbri", 2025, "kids", ["ita"], "Four kids, a scrappy football pitch and the summer everything changes.", ["amicizia", "napoli"], ["estate"]],
  ["OL1018W", "Il guardiano del faro spento", "fabbri", 2026, "kids", ["ita"], "A boy and an old keeper bring an abandoned lighthouse back to life.", ["amicizia", "isole", "solitudine"], ["compagnia"]],
  ["OL1019W", "Una cucina per due", "monforte", 2025, "romance", ["ita"], "Two rival chefs forced to share one kitchen in Turin.", ["cucina"], []],
  ["OL1020W", "The Weight of Feathers", "achterberg", 2025, "fantasy", ["eng"], "A girl who hears birds speak must carry a message across a dying kingdom.", ["amicizia"], []],
  ["OL1021W", "Il bosco che non dorme", "rinaldi", 2026, "horror", ["ita"], "In an Apennine village, the trees start moving at night.", ["montagna"], []],
  ["OL1022W", "Minor Hours", "castellane", 2025, "poetry", ["eng"], "Poems written on night shifts in a hospital laundry.", ["solitudine"], ["compagnia"]],
  ["OL1023W", "Elegia per una casa", "sanna", 2026, "poetry", ["ita"], "Poems about a Sardinian house sold after a father's death.", ["lutto", "isole", "famiglia"], ["lutto"]],
  ["OL1024W", "Come stare da soli", "aloisi", 2025, "nonfiction", ["ita"], "Chosen solitude and imposed loneliness, through philosophy and interviews.", ["solitudine", "amicizia"], ["compagnia"]],
  ["OL1025W", "The Algorithm of Mourning", "reyes", 2026, "nonfiction", ["eng"], "How people grieve with chatbots, archives and voice notes.", ["lutto", "ai"], ["lutto"]],
  ["OL1026W", "Isole minori", "luxoro", 2025, "nonfiction", ["ita"], "A journey to fifteen Italian islands with fewer than a hundred residents.", ["isole", "mare"], ["estate"]],
  ["OL1027W", "The Cartographer's Daughter", "ellison", 2025, "historical", ["eng"], "Venice, 1580: a mapmaker's daughter completes her father's last chart.", ["mare", "famiglia"], []],
  ["OL1028W", "Sotto il Vesuvio, d'estate", "russo", 2026, "romance", ["ita"], "A bookshop closing down and two people who meet too late.", ["napoli"], ["estate"]],
  ["OL1029W", "Starlight Tenancy", "brandt", 2025, "scifi", ["eng"], "Roommates on an orbital habitat run a tiny noodle shop.", ["space", "cucina", "amicizia"], ["sfgentile"]],
  ["OL1030W", "La memoria dell'acqua", "contini", 2025, "literary", ["ita"], "A grandmother and granddaughter piece together the family story along the Po.", ["famiglia"], []],
  ["OL1031W", "Night Ferry", "marsh", 2026, "crime", ["eng"], "A disappearance on an overnight ferry between Scotland and the islands.", ["isole", "mare"], ["treno"]],
  ["OL1032W", "La strega di Monteluce", "ferraris", 2025, "fantasy", ["ita"], "A young herbalist finds she can talk to the mountain.", ["montagna"], []],
  ["OL1033W", "Ninety Letters", "wren", 2025, "memoir", ["eng"], "A son publishes the letters his parents exchanged while his father emigrated.", ["lettere", "famiglia"], []],
  ["OL1034W", "Il quaderno di Lia", "ceriani", 2026, "kids", ["ita"], "After a move, a girl keeps a diary in a city where she knows no one.", ["solitudine", "amicizia"], []],
  ["OL1035W", "What the Tide Keeps", "holm", 2026, "literary", ["eng"], "Two sisters inherit a beach house and the secret buried under it.", ["mare", "lutto"], ["estate"]],
  ["OL1036W", "Cento modi di dire pane", "gallo", 2025, "nonfiction", ["ita"], "A history of Italian bread, region by region.", ["cucina"], []],
  ["OL1037W", "The House on Hollow Lane", "stroud", 2025, "horror", ["eng"], "A family moves into a house that remembers every previous owner.", ["famiglia"], []],
  ["OL1038W", "Ali di carta", "lodi", 2026, "other", ["ita"], "Origami and short stories for slow days.", ["solitudine"], []],
  ["OL1039W", "Dispacci dal fondo del mare", "marchi", 2026, "scifi", ["ita"], "An undersea colony talks to the surface only by letter.", ["mare", "lettere", "solitudine"], []],
  ["OL1040W", "A Year Without Mail", "pike", 2025, "literary", ["eng", "ita"], "A country postman's last year before the post office closes.", ["lettere", "solitudine", "amicizia"], ["compagnia"]],
];

export const BOOKS: Book[] = R.map(([id, title, author, year, genre, languages, blurb, subjects, lists]) => ({
  id, title, authors: [author], year, genre, languages, blurb, subjects, lists,
}));
export const bookById = (id: string) => BOOKS.find((b) => b.id === id)!;

export const BRIDGES: Bridge[] = [
  ...Object.entries(AUTHORS).map(([id, label]) => ({ id: `author:${id}`, kind: "author" as const, label })),
  ...Object.entries(SUBJECTS).map(([id, label]) => ({ id: `subject:${id}`, kind: "subject" as const, label })),
  ...Object.entries(LISTS).map(([id, label]) => ({ id: `list:${id}`, kind: "list" as const, label })),
];

/** Session A — by mood, run with Both. Pixie and ToG share 4 books. */
export const SESSION_A = {
  id: "ses_20261205_a",
  mode: "taste" as const,
  phrase: "I'm feeling sad today, what should I read to feel less alone?",
  seeds: ["OL1013W", "OL1001W", "OL1004W", "OL1024W", "OL1009W"],
  pixie: ["OL1040W", "OL1005W", "OL1018W", "OL1023W", "OL1007W", "OL1015W", "OL1022W", "OL1003W", "OL1039W", "OL1002W"],
  tog: ["OL1005W", "OL1015W", "OL1040W", "OL1023W", "OL1025W", "OL1033W", "OL1035W", "OL1034W", "OL1029W", "OL1030W"],
};

/** Session B — from my books, Pixie only, template notes. */
export const SESSION_B = {
  id: "ses_20261203_b",
  mode: "mine" as const,
  seeds: ["OL1002W", "OL1017W", "OL1010W", "OL1026W", "OL1028W"],
  pixie: ["OL1035W", "OL1003W", "OL1031W", "OL1018W", "OL1001W", "OL1029W", "OL1011W", "OL1019W", "OL1023W", "OL1036W"],
};

export const LIBRARY = {
  pool: ["OL1013W", "OL1001W", "OL1004W", "OL1024W", "OL1009W", "OL1002W", "OL1017W", "OL1010W", "OL1026W", "OL1028W"],
  liked: ["OL1040W", "OL1005W"],
  excluded: ["OL1012W", "OL1037W"],
};
