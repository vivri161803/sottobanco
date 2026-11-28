// In-memory app state for the prototype. In the real app this lives in IndexedDB/OPFS (runWriter, library).
import type { GenreId, PrivacyState } from "../types";
import { LIBRARY } from "../data/mock";
import type { LibrarySource } from "../core/userStore";
import { DEFAULT_LLM_SETTINGS, LLM_SETTINGS_KEY, loadLlmSettings, saveLlmSettings, type LlmProvider, type LlmSettings } from "../core/llm";

export type AlgoChoice = "pixie" | "tog" | "both";
export type Provider = LlmProvider;

const browserStorage = typeof localStorage === "undefined" ? null : localStorage;

export const state = {
  onboarded: false,                        // first launch + onboarding done
  catalogueReady: false,                   // the snapshot is downloaded and indexed
  llm: (browserStorage ? loadLlmSettings(browserStorage) : { ...DEFAULT_LLM_SETTINGS }) as LlmSettings,
  get provider(): Provider { return this.llm.provider; },
  set provider(provider: Provider) { setLlmSettings({ ...this.llm, provider }); },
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

export function setLlmSettings(next: LlmSettings): void {
  state.llm = next;
  if (browserStorage) saveLlmSettings(browserStorage, next);
}

const rememberedLlm = new Map<Provider, LlmSettings>();

export function switchProvider(
  current: LlmSettings,
  next: Provider,
  defaultModel: (provider: Provider) => string,
  remembered: Map<Provider, LlmSettings> = rememberedLlm,
): LlmSettings {
  if (current.provider !== "none") remembered.set(current.provider, current);
  if (next === "none") return { ...current, provider: "none" };
  const back = remembered.get(next);
  if (back) return { ...back, provider: next };
  return { provider: next, baseUrl: "", model: defaultModel(next), apiKey: "" };
}

export function forgetLlmSettings(storage: Pick<Storage, "removeItem"> | null = browserStorage): void {
  rememberedLlm.clear();
  state.llm = { ...DEFAULT_LLM_SETTINGS };
  storage?.removeItem(LLM_SETTINGS_KEY);
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isLocalUrl(url: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function privacyState(settings: Pick<LlmSettings, "provider" | "baseUrl"> = state.llm): PrivacyState {
  switch (settings.provider) {
    case "openrouter": return "remote";
    case "openai-compatible": return isLocalUrl(settings.baseUrl) ? "local-llm" : "remote";
    case "ollama":
    case "webllm": return "local-llm";
    default: return "device";
  }
}
export const hasLLM = () => state.provider !== "none";
