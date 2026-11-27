// In-memory app state for the prototype. In the real app this lives in IndexedDB/OPFS (runWriter, library).
import type { PrivacyState } from "../types";
import { SESSION_A, LIBRARY } from "../data/mock";

export type AlgoChoice = "pixie" | "tog" | "both";

export const state = {
  privacy: "remote" as PrivacyState,      // an OpenRouter key is set up in the demo
  llmConsented: false,                     // the first-call notice has been accepted
  counter: {
    mode: "mood" as "mood" | "mine",
    phrase: SESSION_A.phrase,
    moodSeeds: [...SESSION_A.seeds],
    mineSeeds: LIBRARY.pool.slice(0, 5),
    algo: "both" as AlgoChoice,
  },
  liked: new Set<string>(LIBRARY.liked),
  excluded: new Set<string>(LIBRARY.excluded),
};
