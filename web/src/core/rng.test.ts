import { describe, expect, it } from "vitest";
import { mulberry32 } from "./rng";

describe("rng", () => {
  it("T1-A4 mulberry32 gives values in [0,1)", () => {
    const r = mulberry32(42);
    for (let i = 0; i < 1000; i++) {
      const x = r();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it("T1-A4 mulberry32 with the same seed repeats the sequence", () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    expect(Array.from({ length: 20 }, () => a())).toEqual(Array.from({ length: 20 }, () => b()));
  });

  it("T1-A4 mulberry32 with different seeds differs", () => {
    expect(mulberry32(1)()).not.toBe(mulberry32(2)());
  });
});
