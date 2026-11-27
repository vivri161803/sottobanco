import { describe, expect, it } from "vitest";
import { syncCatalogue, type CatalogueRelate, type CurrentCatalogue } from "./catalogue";

const current: CurrentCatalogue = { version: "ol-2022-2026-v1", built_at: "x", works: 4, nodes: 19, edges: 22, size_bytes: 778 };

function fakeRelate(stored: string | null) {
  const calls: string[] = [];
  const relate = {
    request: async (type: string) => {
      calls.push(type);
      return type === "status" ? { version: stored } : { version: current.version };
    },
  } as CatalogueRelate;
  return { relate, calls };
}

describe("catalogue", () => {
  it("T1-A2 imports when the store has no catalogue", async () => {
    const { relate, calls } = fakeRelate(null);
    await expect(syncCatalogue(relate, current)).resolves.toBe(current.version);
    expect(calls).toEqual(["status", "import"]);
  });

  it("T1-A2 does not import again when the stored version matches", async () => {
    const { relate, calls } = fakeRelate(current.version);
    await expect(syncCatalogue(relate, current)).resolves.toBe(current.version);
    expect(calls).toEqual(["status"]);
  });

  it("T1-A2 imports when the published version differs", async () => {
    const { relate, calls } = fakeRelate("ol-2024-2026-v1");
    await syncCatalogue(relate, current);
    expect(calls).toEqual(["status", "import"]);
  });

  it("T1-A2 keeps the stored version when current.json cannot be read", async () => {
    const { relate, calls } = fakeRelate("ol-2024-2026-v1");
    await expect(syncCatalogue(relate, null)).resolves.toBe("ol-2024-2026-v1");
    expect(calls).toEqual(["status"]);
  });

  it("T1-A2 fails when there is neither a stored nor a published catalogue", async () => {
    await expect(syncCatalogue(fakeRelate(null).relate, null)).rejects.toThrow();
  });
});
