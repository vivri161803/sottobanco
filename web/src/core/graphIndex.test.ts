import { describe, expect, it } from "vitest";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { buildGraphIndex } from "./graphIndex";

describe("graphIndex", () => {
  const snap = fixtureSnapshot();
  const g = buildGraphIndex(snap);

  it("T1-A4 exposes version and size", () => {
    expect(g.version).toBe(snap.version);
    expect(g.size).toBe(24);
  });

  it("T1-A4 maps keys to indices and back, -1 when missing", () => {
    expect(g.indexOf("NOPE")).toBe(-1);
    for (const key of ["OL1W", "author:OL1A", "subject:s3", "list:OL2L"]) {
      expect(g.keyOf(g.indexOf(key))).toBe(key);
    }
  });

  it("T1-A4 distinguishes works from B nodes", () => {
    expect(g.isWork(g.indexOf("OL1W"))).toBe(true);
    expect(g.isWork(g.indexOf("author:OL1A"))).toBe(false);
    expect(g.isWork(g.indexOf("subject:s1"))).toBe(false);
    expect(g.isWork(g.indexOf("list:OL1L"))).toBe(false);
  });

  it("T1-A4 labels are titles for works and labels for B nodes", () => {
    expect(g.label(g.indexOf("OL1W"))).toBe("Book 1");
    expect(g.label(g.indexOf("author:OL1A"))).toBe("Ada Writer");
    expect(g.label(g.indexOf("list:OL1L"))).toBe("List OL1L");
  });

  it("T1-A4 neighbors are undirected typed arrays", () => {
    const n = g.neighbors(g.indexOf("OL1W"));
    expect(n).toBeInstanceOf(Int32Array);
    expect(Array.from(n, (i) => g.keyOf(i)).sort()).toEqual(["author:OL1A", "list:OL1L", "subject:s1"]);
    const m = g.neighbors(g.indexOf("author:OL1A"));
    expect(Array.from(m, (i) => g.keyOf(i)).sort()).toEqual(["OL1W", "OL2W", "OL3W"]);
  });

  it("T1-A4 maxWorkDegree is the largest work degree", () => {
    expect(g.maxWorkDegree).toBe(4);
  });

  it("T1-A4 neighbor order is stable across builds", () => {
    const h = buildGraphIndex(fixtureSnapshot());
    const i = g.indexOf("subject:s4");
    expect(Array.from(h.neighbors(h.indexOf("subject:s4")))).toEqual(Array.from(g.neighbors(i)));
  });
});
