// In-memory app state for the prototype. In the real app this lives in IndexedDB/OPFS (runWriter, library).
import type { GenreId, PrivacyState } from "../types";
import { LIBRARY } from "../data/mock";
import type { LibrarySource } from "../core/userStore";

export type AlgoChoice = "pixie" | "tog" | "both";
export type Provider = "openrouter" | "ollama" | "webllm" | "none";

export const state = {
  onboarded: false,                        // first launch + onboarding done
  catalogueReady: false,                   // the snapshot is downloaded and indexed
  provider: "openrouter" as Provider,      // an OpenRouter key is set up in the demo
  llmConsented: false,                     // the first-call notice has been accepted
  seedsPerSession: 3,
  languages: ["eng"],
  languagesStrict: false,
  genres: ["literary", "scifi", "poetry"] as GenreId[],
  counter: {
    mode: "taste" as "taste" | "seeds",
    phrase: "",
    searchedPhrase: "",
    moodSeeds: [] as string[],
    proposedSeeds: [] as string[],
    queryVector: null as number[] | null,
    mineSeeds: [] as string[],
    algo: "both" as AlgoChoice,
  },
  pool: [...LIBRARY.pool],
  library: [] as string[],
  librarySource: {} as Record<string, LibrarySource>,
  liked: new Set<string>(LIBRARY.liked),
  excluded: new Set<string>(LIBRARY.excluded),
  removedProfile: new Set<string>(),
};

export const privacyState = (): PrivacyState =>
  state.provider === "openrouter" ? "remote" : state.provider === "none" ? "device" : "local-llm";
export const hasLLM = () => state.provider !== "none";
