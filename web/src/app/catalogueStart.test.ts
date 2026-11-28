import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setRelateClient, type RelateClient } from "../core/relateClient";
import { STORE_LOCKED_MESSAGE } from "../core/relateService";
import { catalogueStatus, retryCatalogue } from "./catalogue";

const current = { version: "ol-2022-2026-v1", built_at: "x", works: 4, nodes: 19, edges: 22, size_bytes: 778 };

function fakeClient(handlers: { status: () => Promise<unknown>; import?: () => Promise<unknown> }) {
  const calls: string[] = [];
  const client = {
    request: async (type: string) => {
      calls.push(type);
      if (type === "status") return handlers.status();
      if (type === "import") return handlers.import ? handlers.import() : { version: current.version };
      throw new Error(`unexpected ${type}`);
    },
    onEvent: () => () => {},
  } as unknown as RelateClient;
  return { client, calls };
}

function stubNavigator(persist: () => Promise<boolean>, persisted: () => Promise<boolean>) {
  const spies = { persist: vi.fn(persist), persisted: vi.fn(persisted) };
  vi.stubGlobal("navigator", { storage: spies });
  return spies;
}

function stubFetchOk() {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => current })));
}

beforeEach(() => {
  stubFetchOk();
});

afterEach(() => {
  vi.unstubAllGlobals();
  setRelateClient(null);
});

describe("startCatalogue", () => {
  it("T12-A1 the locked message from the worker ends up as the catalogue error", async () => {
    const { client } = fakeClient({ status: async () => { throw new Error(STORE_LOCKED_MESSAGE); } });
    setRelateClient(client);
    stubNavigator(async () => true, async () => true);
    await retryCatalogue();
    expect(catalogueStatus().error).toBe(STORE_LOCKED_MESSAGE);
    expect(catalogueStatus().ready).toBe(false);
  });

  it("T12-A3 with the network down and a stored catalogue the app starts without errors", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const { client, calls } = fakeClient({ status: async () => ({ version: "ol-2024-2026-v1" }) });
    setRelateClient(client);
    stubNavigator(async () => true, async () => true);
    await retryCatalogue();
    expect(catalogueStatus().error).toBeNull();
    expect(catalogueStatus().ready).toBe(true);
    expect(catalogueStatus().version).toBe("ol-2024-2026-v1");
    expect(calls).not.toContain("import");
  });

  it("T12-A4 on first start persist is requested once after the import and the result is kept", async () => {
    const order: string[] = [];
    const { client } = fakeClient({
      status: async () => ({ version: null }),
      import: async () => { order.push("import"); return { version: current.version }; },
    });
    setRelateClient(client);
    const spies = stubNavigator(async () => { order.push("persist"); return true; }, async () => false);
    await retryCatalogue();
    expect(order).toEqual(["import", "persist"]);
    expect(spies.persist).toHaveBeenCalledTimes(1);
    expect(catalogueStatus().persisted).toBe(true);
  });

  it("T12-A4 a refused persist request is reported as false", async () => {
    const { client } = fakeClient({ status: async () => ({ version: null }) });
    setRelateClient(client);
    stubNavigator(async () => false, async () => true);
    await retryCatalogue();
    expect(catalogueStatus().persisted).toBe(false);
  });

  it("T12-A4 on a later start persist is not called and the state is read from persisted", async () => {
    const { client, calls } = fakeClient({ status: async () => ({ version: current.version }) });
    setRelateClient(client);
    const spies = stubNavigator(async () => true, async () => true);
    await retryCatalogue();
    expect(calls).not.toContain("import");
    expect(spies.persist).not.toHaveBeenCalled();
    expect(spies.persisted).toHaveBeenCalled();
    expect(catalogueStatus().persisted).toBe(true);
  });
});
