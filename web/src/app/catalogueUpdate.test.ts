import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setRelateClient, type RelateClient } from "../core/relateClient";
import { catalogueStatus, catalogueUpdateLabel, checkCatalogueUpdate, installCatalogueUpdate, retryCatalogue } from "./catalogue";

const installed = { version: "ol-2022-2026-v1", built_at: "x", works: 4, nodes: 19, edges: 22, size_bytes: 778 };
const published = { ...installed, version: "ol-2022-2026-v2" };

function fakeClient() {
  const requests: { type: string; payload: unknown }[] = [];
  let stored: string | null = installed.version;
  const client = {
    request: async (type: string, payload: unknown) => {
      requests.push({ type, payload });
      if (type === "status") return { version: stored };
      if (type === "import") {
        stored = (payload as { version: string }).version;
        return { version: stored };
      }
      throw new Error(`unexpected ${type}`);
    },
    onEvent: () => () => {},
  } as unknown as RelateClient;
  return { client, requests };
}

function stubFetch(current: unknown) {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => current })));
}

beforeEach(() => {
  vi.stubGlobal("navigator", { storage: { persist: async () => true, persisted: async () => true } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  setRelateClient(null);
});

describe("T44 Check for updates", () => {
  it("T44-A1 senza un catalogo nuovo il pulsante resta Check for updates", () => {
    expect(catalogueUpdateLabel(null, installed.version)).toBe("Check for updates");
    expect(catalogueUpdateLabel(installed, installed.version)).toBe("Check for updates");
  });

  it("T44-A1 con un catalogo nuovo pubblicato il pulsante diventa Update to <versione>", () => {
    expect(catalogueUpdateLabel(published, installed.version)).toBe(`Update to ${published.version}`);
  });

  it("T44-A1 dopo il controllo la versione pubblicata diversa porta il pulsante a Update to", async () => {
    const { client } = fakeClient();
    setRelateClient(client);
    stubFetch(installed);
    await retryCatalogue();
    expect(catalogueStatus().version).toBe(installed.version);
    stubFetch(published);
    const fetched = await checkCatalogueUpdate();
    expect(catalogueUpdateLabel(fetched, catalogueStatus().version)).toBe(`Update to ${published.version}`);
  });

  it("T44-A1 premuto Update to manda l'import della nuova versione col suo snapshot e la versione installata cambia", async () => {
    const { client, requests } = fakeClient();
    setRelateClient(client);
    stubFetch(installed);
    await retryCatalogue();
    stubFetch(published);
    const fetched = await checkCatalogueUpdate();
    await installCatalogueUpdate(fetched!);
    const imports = requests.filter((r) => r.type === "import");
    expect(imports).toHaveLength(1);
    expect(imports[0].payload).toMatchObject({ version: published.version });
    expect((imports[0].payload as { url: string }).url).toMatch(/data\/ol-2022-2026-v2\/snapshot\.json\.gz$/);
    expect(catalogueStatus().version).toBe(published.version);
    expect(catalogueUpdateLabel(fetched, catalogueStatus().version)).toBe("Check for updates");
  });

  it("T44-A1 se l'aggiornamento fallisce la versione installata non cambia e l'errore arriva al chiamante", async () => {
    const { client } = fakeClient();
    setRelateClient(client);
    stubFetch(installed);
    await retryCatalogue();
    const failing = {
      request: async (type: string) => {
        if (type === "import") throw new Error("download failed");
        return { version: installed.version };
      },
      onEvent: () => () => {},
    } as unknown as RelateClient;
    setRelateClient(failing);
    await expect(installCatalogueUpdate(published)).rejects.toThrow("download failed");
    expect(catalogueStatus().version).toBe(installed.version);
  });
});
