import { state } from "./state";
import { relateClient } from "../core/relateClient";
import { createUserStore, type FeedbackValue, type LibrarySource, type UserData, type UserStore } from "../core/userStore";

let store: UserStore | null = null;

export const userStore = (): UserStore => (store ??= createUserStore(relateClient()));

export function hydrateState(data: UserData | null): void {
  state.onboarded = data !== null;
  state.library = data ? data.library.map((entry) => entry.work_key) : [];
  state.librarySource = data ? Object.fromEntries(data.library.map((entry) => [entry.work_key, entry.source])) : {};
  state.liked = new Set(data ? data.library.filter((entry) => entry.source === "like").map((entry) => entry.work_key) : []);
  state.excluded = new Set(data?.disliked ?? []);
  if (!data) return;
  state.languages = [...data.languages];
  state.languagesStrict = data.language_mode === "hard";
  state.genres = [...data.genres];
}

export async function loadUser(): Promise<void> {
  hydrateState(await userStore().load());
  if (!state.library.length) state.onboarded = false;
}

export async function finishOnboarding(picked: string[]): Promise<void> {
  state.onboarded = true;
  try {
    await saveProfile();
    for (const key of state.library.filter((k) => !picked.includes(k))) await removeFromLibrary(key);
    for (const key of picked) await addToLibrary(key, "onboarding");
  } catch (error) {
    state.onboarded = false;
    throw error;
  }
}

export async function saveProfile(): Promise<void> {
  if (!state.onboarded) return;
  await userStore().saveProfile({
    languages: state.languages,
    language_mode: state.languagesStrict ? "hard" : "soft",
    genres: state.genres,
  });
}

export async function addToLibrary(key: string, source: LibrarySource): Promise<void> {
  await userStore().addToLibrary(key, source);
  if (state.library.includes(key)) return;
  state.library = [...state.library, key];
  state.librarySource = { ...state.librarySource, [key]: source };
}

export async function removeFromLibrary(key: string): Promise<void> {
  await userStore().removeFromLibrary(key);
  state.library = state.library.filter((k) => k !== key);
  const { [key]: _removed, ...rest } = state.librarySource;
  state.librarySource = rest;
  state.liked.delete(key);
}

export async function giveFeedback(recId: string, workKey: string, value: FeedbackValue): Promise<void> {
  await userStore().addFeedback(recId, value);
  if (value === "dislike") {
    state.excluded.add(workKey);
    return;
  }
  state.liked.add(workKey);
  if (state.library.includes(workKey)) return;
  state.library = [...state.library, workKey];
  state.librarySource = { ...state.librarySource, [workKey]: "like" };
}

export async function restoreExcluded(workKey: string): Promise<void> {
  await userStore().clearDislike(workKey);
  state.excluded.delete(workKey);
}
