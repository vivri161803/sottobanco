import { describe, expect, it, vi } from "vitest";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { memStorage } from "../test/memStorage";
import { buildGraphIndex, loadGraphIndex, type GraphIndex } from "./graphIndex";

const FILE = "graphindex-ol-fixture-v1.bin";

function expectSameIndex(a: GraphIndex, b: GraphIndex) {
  expect(a.version).toBe(b.version);
  expect(a.maxWorkDegree).toBe(b.maxWorkDegree);
  expect(a.size).toBe(b.size);
  expect(a.workCount).toBe(b.workCount);
  for (let i = 0; i < b.size; i++) {
    expect(a.keyOf(i)).toBe(b.keyOf(i));
    expect(a.indexOf(b.keyOf(i))).toBe(i);
    expect(a.label(i)).toBe(b.label(i));
    expect(a.isWork(i)).toBe(b.isWork(i));
    expect(a.degree(i)).toBe(b.degree(i));
    expect(Array.from(a.neighbors(i))).toEqual(Array.from(b.neighbors(i)));
  }
  expect(a.indexOf("NOPE")).toBe(-1);
}

describe("graphIndex cache", () => {
  const snap = fixtureSnapshot();
  const expected = buildGraphIndex(snap);

  it("T13-A1 index read back from cache is identical to the one saved", async () => {
    const storage = memStorage();
    const first = await loadGraphIndex(storage, snap.version, async () => snap);
    expect(storage.files.has(FILE)).toBe(true);
    const getSnapshot = vi.fn(async () => snap);
    const second = await loadGraphIndex(storage, snap.version, getSnapshot);
    expect(getSnapshot).not.toHaveBeenCalled();
    expectSameIndex(first, expected);
    expectSameIndex(second, expected);
  });

  it("T13-A2 cache written for another catalog version is ignored and index rebuilt", async () => {
    const old = fixtureSnapshot();
    old.version = "ol-old";
    old.works[0].title = "Stale title";
    const storage = memStorage();
    await loadGraphIndex(storage, "ol-old", async () => old);
    storage.files.set(FILE, storage.files.get("graphindex-ol-old.bin")!);
    const getSnapshot = vi.fn(async () => snap);
    const g = await loadGraphIndex(storage, snap.version, getSnapshot);
    expect(getSnapshot).toHaveBeenCalledTimes(1);
    expect(g.version).toBe(snap.version);
    expectSameIndex(g, expected);
  });

  it("T13-A3 unreadable cache content is rebuilt without errors", async () => {
    const storage = memStorage({ [FILE]: new Uint8Array([1, 2, 3, 250, 251, 252, 253, 254, 255, 0, 9]) });
    const getSnapshot = vi.fn(async () => snap);
    const g = await loadGraphIndex(storage, snap.version, getSnapshot);
    expect(getSnapshot).toHaveBeenCalledTimes(1);
    expectSameIndex(g, expected);
  });

  it("T13-A3 truncated cache is rebuilt without errors", async () => {
    const storage = memStorage();
    await loadGraphIndex(storage, snap.version, async () => snap);
    const full = storage.files.get(FILE)!;
    storage.files.set(FILE, full.slice(0, Math.floor(full.length / 2)));
    const getSnapshot = vi.fn(async () => snap);
    const g = await loadGraphIndex(storage, snap.version, getSnapshot);
    expect(getSnapshot).toHaveBeenCalledTimes(1);
    expectSameIndex(g, expected);
  });

  it("T13-A3 storage that throws on read is rebuilt without errors", async () => {
    const storage = memStorage();
    storage.read = async () => {
      throw new Error("boom");
    };
    const g = await loadGraphIndex(storage, snap.version, async () => snap);
    expectSameIndex(g, expected);
  });
});
