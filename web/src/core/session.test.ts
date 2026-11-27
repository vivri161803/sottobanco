import { describe, expect, it } from "vitest";
import { buildSessionInput } from "./session";

const base = {
  mode: "seeds" as const,
  seeds: ["OL1W", "OL4W", "OL7W"],
  languages: ["eng"],
  language_mode: "soft" as const,
  genres: [] as never[],
  exclude: [] as string[],
  graph_version: "ol-fixture-v1",
};

describe("session", () => {
  it("T1-A4 three seeds get weights 0.50, 0.33, 0.17 in order", () => {
    const input = buildSessionInput(base);
    expect(input.seeds.map((s) => s.id)).toEqual(["OL1W", "OL4W", "OL7W"]);
    expect(input.seeds.map((s) => s.rank)).toEqual([1, 2, 3]);
    expect(input.seeds[0].w).toBeCloseTo(0.5, 2);
    expect(input.seeds[1].w).toBeCloseTo(0.33, 2);
    expect(input.seeds[2].w).toBeCloseTo(0.17, 2);
    expect(input.seeds.reduce((a, s) => a + s.w, 0)).toBeCloseTo(1, 10);
  });

  it("T1-A4 exclude always contains the seeds and the given books", () => {
    const input = buildSessionInput({ ...base, exclude: ["OL9W"] });
    expect(input.exclude).toEqual(expect.arrayContaining(["OL1W", "OL4W", "OL7W", "OL9W"]));
  });

  it("T1-A4 exclude contains the seeds even when none is given", () => {
    expect(buildSessionInput(base).exclude).toEqual(expect.arrayContaining(base.seeds));
  });

  it("T1-A4 carries mode, languages, language mode and graph version", () => {
    const input = buildSessionInput(base);
    expect(input.mode).toBe("seeds");
    expect(input.languages).toEqual(["eng"]);
    expect(input.language_mode).toBe("soft");
    expect(input.graph_version).toBe("ol-fixture-v1");
  });
});
