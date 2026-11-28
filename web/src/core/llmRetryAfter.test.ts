import { describe, expect, it } from "vitest";
import { retryAfterMs } from "./llm";

describe("Retry-After", () => {
  it("T30-A1 seconds become milliseconds", () => {
    expect(retryAfterMs("1")).toBe(1000);
  });

  it("T30-A1 a missing, empty or invalid value waits the default 2 seconds", () => {
    expect(retryAfterMs(null)).toBe(2000);
    expect(retryAfterMs("")).toBe(2000);
    expect(retryAfterMs("soon")).toBe(2000);
    expect(retryAfterMs("-3")).toBe(2000);
  });

  it("T30-A2 a long wait is capped at 30 seconds", () => {
    expect(retryAfterMs("3600")).toBe(30000);
  });
});
