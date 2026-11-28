import { describe, expect, it } from "vitest";
import { catalogueFacts, type CurrentCatalogue } from "./catalogue";

const current: CurrentCatalogue = {
  version: "ol-2026-11-v3",
  built_at: "2026-11-28T10:15:00Z",
  works: 41206,
  nodes: 68930,
  edges: 312447,
  size_bytes: 40000000,
};

describe("catalogueFacts", () => {
  it("T25-A1 facts come from the current catalogue", () => {
    expect(catalogueFacts(current, "ol-old")).toEqual({
      version: "ol-2026-11-v3",
      built: "28 November 2026",
      books: "41,206",
      nodesEdges: "68,930 · 312,447",
    });
  });

  it("T25-A1 without current the saved version is used and numbers are dashes", () => {
    const facts = catalogueFacts(null, "ol-saved");
    expect(facts?.version).toBe("ol-saved");
    expect(facts?.books).toBe("—");
    expect(facts?.nodesEdges).toBe("—");
  });

  it("T25-A1 without current nor version there are no facts", () => {
    expect(catalogueFacts(null, null)).toBeNull();
  });

  it("T25-A1 the date is read in UTC", () => {
    expect(catalogueFacts({ ...current, built_at: "2026-12-31T23:30:00Z" }, null)?.built).toBe("31 December 2026");
  });
});
