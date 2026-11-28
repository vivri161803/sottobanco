// In-memory app state for the prototype. In the real app this lives in IndexedDB/OPFS (runWriter, library).
import type { GenreId, PrivacyState } from "../types";
import { LIBRARY } from "../data/mock";
import type { LibrarySource } from "../core/userStore";
import { DEFAULT_LLM_SETTINGS, LLM_SETTINGS_KEY, loadLlmSettings, saveLlmSettings, type LlmProvider, type LlmSettings } from "../core/llm";

export type AlgoChoice = "pixie" | "tog" | "both";
export type Provider = LlmProvider;

const browserStorage = typeof localStorage === "undefined" ? null : localStorage;

export const CONSENT_KEY = "sottobanco.consent";

export interface Consent {
  accepted_at: string;
  provider: Provider;
}

export function loadConsent(storage: Pick<Storage, "getItem">): Consent | null {
  try {
    const raw = storage.getItem(CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Consent>;
    return typeof parsed.provider === "string" && typeof parsed.accepted_at === "string"
      ? { accepted_at: parsed.accepted_at, provider: parsed.provider }
      : null;
  } catch {
    return null;
  }
}

export function saveConsent(
  storage: Pick<Storage, "setItem">,
  provider: Provider,
  now: () => string = () => new Date().toISOString(),
): Consent {
  const consent: Consent = { accepted_at: now(), provider };
  storage.setItem(CONSENT_KEY, JSON.stringify(consent));
  return consent;
}

export function runUsesLlm(algo: "pixie" | "tog" | "both", provider: Provider): boolean {
  return algo !== "pixie" || provider !== "none";
}

export const state = {
  onboarded: false,                        // first launch + onboarding done
  catalogueReady: false,                   // the snapshot is downloaded and indexed
  llm: (browserStorage ? loadLlmSettings(browserStorage) : { ...DEFAULT_LLM_SETTINGS }) as LlmSettings,
  get provider(): Provider { return this.llm.provider; },
  set provider(provider: Provider) { setLlmSettings({ ...this.llm, provider }); },
  consent: (browserStorage ? loadConsent(browserStorage) : null) as Consent | null,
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

export function forgetConsent(storage: Pick<Storage, "removeItem"> | null = browserStorage): void {
  state.consent = null;
  storage?.removeItem(CONSENT_KEY);
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isLocalUrl(url: string): boolean {
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function needsConsent(settings: Pick<LlmSettings, "provider" | "baseUrl">, consent: Consent | null, usesLlm: boolean): boolean {
  if (!usesLlm || privacyState(settings) !== "remote") return false;
  return !consent || consent.provider !== settings.provider;
}

export function acceptConsent(): void {
  state.consent = browserStorage ? saveConsent(browserStorage, state.provider) : { accepted_at: new Date().toISOString(), provider: state.provider };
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
