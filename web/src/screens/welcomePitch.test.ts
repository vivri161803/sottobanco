import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PITCH } from "./welcome";

const source = readFileSync(new URL("./welcome.ts", import.meta.url), "utf8");

describe("welcome pitch", () => {
  it("T25-A2 the presentation text is the pitch from the design", () => {
    expect(PITCH).toBe(
      "Recent books picked for you. Pixie runs entirely on your device; ToG and LLM explanations are optional and send data only to the service you choose.",
    );
  });

  it("T25-A2 the old prototype sentence is gone", () => {
    expect(source).not.toContain("The best books for you from the last two years");
  });

  it("T25-A2 the welcome source uses PITCH", () => {
    expect(source).toMatch(/\bPITCH\b/);
  });
});
