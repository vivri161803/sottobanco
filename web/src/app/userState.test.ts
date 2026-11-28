import { beforeEach, describe, expect, it } from "vitest";
import { state } from "./state";
import { hydrateState } from "./userState";
import type { UserData } from "../core/userStore";

const data: UserData = {
  languages: ["eng", "ita"],
  language_mode: "hard",
  genres: ["scifi", "crime"],
  hidden: [],
  library: [
    { work_key: "OL2W", source: "onboarding", at: "2026-11-01T10:00:00.000Z" },
    { work_key: "OL5W", source: "search", at: "2026-11-02T10:00:00.000Z" },
  ],
};

beforeEach(() => {
  state.onboarded = false;
  state.library = [];
});

describe("userState", () => {
  it("T17-A1 hydrateState brings library order, sources and onboarded into the state", () => {
    hydrateState(data);
    expect(state.onboarded).toBe(true);
    expect(state.library).toEqual(["OL2W", "OL5W"]);
    expect(state.librarySource).toEqual({ OL2W: "onboarding", OL5W: "search" });
  });

  it("T17-A1 hydrateState with null empties the library and clears onboarded", () => {
    hydrateState(data);
    hydrateState(null);
    expect(state.onboarded).toBe(false);
    expect(state.library).toEqual([]);
  });

  it("T17-A2 hydrateState sets languages, strict mode and genres", () => {
    hydrateState(data);
    expect(state.languages).toEqual(["eng", "ita"]);
    expect(state.languagesStrict).toBe(true);
    expect(state.genres).toEqual(["scifi", "crime"]);
    hydrateState({ ...data, language_mode: "soft" });
    expect(state.languagesStrict).toBe(false);
  });

  it("T17-A2 hydrateState with null leaves languages and genres untouched", () => {
    hydrateState(data);
    hydrateState(null);
    expect(state.languages).toEqual(["eng", "ita"]);
    expect(state.genres).toEqual(["scifi", "crime"]);
  });
});
