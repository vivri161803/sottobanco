import { forgetConsent, forgetLlmSettings, resetPreferences } from "./state";
import { hydrateState } from "./userState";

export interface ForgetRelate {
  request(type: "forget", payload: Record<string, never>): Promise<unknown>;
}

export async function forgetEverything(relate: ForgetRelate, storage: Pick<Storage, "removeItem"> | null): Promise<void> {
  await relate.request("forget", {});
  forgetLlmSettings(storage);
  forgetConsent(storage);
  hydrateState(null);
  resetPreferences();
}
