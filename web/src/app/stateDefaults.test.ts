import { describe, expect, it } from "vitest";
import { MAX_SEEDS, MIN_SEEDS } from "../lib/weights";
import { state } from "./state";

describe("state defaults", () => {
  it("T16-A4 a new user has 3 seeds per session", () => {
    expect(state.seedsPerSession).toBe(3);
  });

  it("T16-A4 seeds per session range from 3 to 10", () => {
    expect(MIN_SEEDS).toBe(3);
    expect(MAX_SEEDS).toBe(10);
  });

  it("T16-A4 default languages are codes", () => {
    expect(state.languages).toEqual(["eng"]);
  });
});
