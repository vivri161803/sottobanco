// Past sessions for the History screen. Session A opens the full sample run.
import type { AlgoChoice } from "../app/state";

export interface PastSession {
  id: string; month: string; day: string; time: string;
  mode: "mood" | "mine"; phrase?: string; seeds: string[]; algo: AlgoChoice; liked: number; href: string;
}

export const HISTORY: PastSession[] = [
  { id: "a", month: "December 2026", day: "5 Dec", time: "21:14", mode: "mood", phrase: "I'm feeling sad today, what should I read to feel less alone?", seeds: ["OL1013W", "OL1001W", "OL1004W", "OL1024W", "OL1009W"], algo: "both", liked: 3, href: "#/run/a?algo=both" },
  { id: "b", month: "December 2026", day: "3 Dec", time: "18:40", mode: "mine", seeds: ["OL1002W", "OL1017W", "OL1010W", "OL1026W", "OL1028W"], algo: "pixie", liked: 1, href: "#/run/a?algo=pixie" },
  { id: "c", month: "December 2026", day: "2 Dec", time: "22:05", mode: "mood", phrase: "Something set in Naples, warm and a little funny", seeds: ["OL1001W", "OL1002W", "OL1017W", "OL1028W"], algo: "pixie", liked: 2, href: "#/run/a?algo=pixie" },
  { id: "d", month: "December 2026", day: "1 Dec", time: "08:12", mode: "mood", phrase: "Short books for the train to work", seeds: ["OL1031W", "OL1011W", "OL1022W"], algo: "tog", liked: 0, href: "#/run/a?algo=tog" },
  { id: "e", month: "November 2026", day: "30 Nov", time: "20:30", mode: "mine", seeds: ["OL1013W", "OL1004W", "OL1015W", "OL1022W"], algo: "both", liked: 2, href: "#/run/a?algo=both" },
  { id: "f", month: "November 2026", day: "28 Nov", time: "23:51", mode: "mood", phrase: "Science fiction that isn't cold", seeds: ["OL1004W", "OL1015W", "OL1029W"], algo: "both", liked: 1, href: "#/run/a?algo=both" },
  { id: "g", month: "November 2026", day: "27 Nov", time: "19:02", mode: "mood", phrase: "Poems for the evening", seeds: ["OL1022W", "OL1023W", "OL1013W"], algo: "pixie", liked: 0, href: "#/run/a?algo=pixie" },
  { id: "h", month: "November 2026", day: "26 Nov", time: "17:45", mode: "mine", seeds: ["OL1013W", "OL1001W", "OL1004W"], algo: "pixie", liked: 1, href: "#/run/a?algo=pixie" },
];

/** Reading profile derived from liked books and the pool (counts over shared graph nodes). */
export const PROFILE_SUBJECTS: [string, number][] = [["correspondence", 5], ["loneliness", 5], ["grief", 4], ["islands", 3], ["artificial intelligence", 2], ["Naples", 2]];
export const PROFILE_AUTHORS: [string, number][] = [["Elias Thorne", 3], ["Marta Silvestri", 3], ["Noor Haddad", 2], ["Owen Pike", 1]];
