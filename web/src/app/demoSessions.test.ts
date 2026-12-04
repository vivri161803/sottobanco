import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { initSync, RelateDb } from "@relate/relate-wasm";
import { fixtureSnapshot } from "../test/fixtureGraph";
import { memStorage } from "../test/memStorage";
import { importSnapshot, type Execute, type Rows } from "../core/relateImport";
import { createRelateService } from "../core/relateService";
import { createUserStore, type UserStoreRelate } from "../core/userStore";
import { historyHTML } from "../screens/history";
import { demoButtonHTML, demoErrorHTML, loadDemoSessions } from "./demoSessions";

const packageDir = dirname(createRequire(import.meta.url).resolve("@relate/relate-wasm"));
const repoRoot = resolve(__dirname, "../../..");
const demoPath = join(repoRoot, "demo/demo-session.json");
const servedPath = join(repoRoot, "web/public/data/demo-session.json");

beforeAll(() => {
  initSync({ module: readFileSync(join(packageDir, "relate_bg.wasm")) });
});

const noop = () => {};

function memoryExecute(): Execute {
  const db = new RelateDb();
  return (cypher, params) => {
    const envelope = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null)) as { rows?: Rows; error?: string };
    if (envelope.error) throw new Error(envelope.error);
    return envelope.rows ?? [];
  };
}

const relateOf = (execute: Execute): UserStoreRelate => ({ request: async (_type, payload) => execute(payload.cypher, payload.params) });

function target() {
  const snapshot = fixtureSnapshot();
  const execute = memoryExecute();
  importSnapshot(execute, snapshot);
  const store = createUserStore(relateOf(execute), () => "2026-12-04T09:00:00.000Z");
  const service = createRelateService({
    acquireLock: async () => true,
    openStore: async () => execute,
    loadSnapshot: async () => snapshot,
    backup: memStorage(),
  });
  const client = { request: (type: string, payload: unknown) => service.handle(type, payload, noop) as Promise<never> };
  return { execute, store, service, client };
}

const demoText = () => readFileSync(demoPath, "utf8");

function okFetch() {
  return vi.fn(async (_url: unknown) => new Response(demoText(), { status: 200 })) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

const count = (execute: Execute, label: string) => Number(execute(`MATCH (n:${label}) RETURN count(n) AS c`)[0]?.c ?? 0);

describe("T64 sessioni demo con un clic", () => {
  it("T64-A1 lo storico vuoto offre Go to the counter e Load demo sessions con la riga che spiega", () => {
    const html = historyHTML([], () => "");
    expect(html).toContain("Go to the counter");
    expect(html).toContain("Load demo sessions");
    expect(html).toMatch(/recorded by the authors/i);
    expect(html).toContain("ToG");
  });

  it("T64-A1 il pulsante ha un'azione riconoscibile e la riga esplicativa", () => {
    const html = demoButtonHTML();
    expect(html).toContain("Load demo sessions");
    expect(html).toContain('data-action="load-demo"');
    expect(html).toMatch(/recorded by the authors/i);
  });

  it("T64-A1 uno storico non vuoto non mostra il pulsante nello storico", () => {
    const html = historyHTML(
      [{ id: "s1", at: "2026-12-01T10:00:00.000Z", mode: "seeds", query: "", seeds: [], algos: ["pixie"], liked: 0 }] as never,
      () => "",
    );
    expect(html).not.toContain("Load demo sessions");
  });

  it("T64-A2 il file demo è servito con l'app ed è la copia di demo/demo-session.json", () => {
    expect(existsSync(servedPath)).toBe(true);
    expect(readFileSync(servedPath, "utf8")).toBe(demoText());
  });

  it("T64-A2 il caricamento chiede solo il file servito con l'app, senza servizi esterni", async () => {
    const dst = target();
    const fetchFn = okFetch();
    await loadDemoSessions(dst.client as never, fetchFn);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const url = String((fetchFn as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![0]);
    expect(url).not.toMatch(/^[a-z][a-z0-9+.-]*:\/\//i);
    expect(url).not.toMatch(/^\/\//);
    expect(url).toMatch(/data\/demo-session\.json$/);
  });

  it("T64-A2 dopo il caricamento lo storico ha 8 sessioni, 5 con un run ToG", async () => {
    const dst = target();
    const outcome = await loadDemoSessions(dst.client as never, okFetch());
    expect(outcome.ok).toBe(true);
    expect((outcome as { sessions: number }).sessions).toBe(8);
    const history = await dst.store.history();
    expect(history).toHaveLength(8);
    expect(history.filter((s) => s.algos.includes("tog"))).toHaveLength(5);
    expect(count(dst.execute, "Step")).toBeGreaterThan(0);
  });

  it("T64-A3 premere di nuovo il pulsante non crea doppioni", async () => {
    const dst = target();
    await loadDemoSessions(dst.client as never, okFetch());
    const sessions = count(dst.execute, "Session");
    const runs = count(dst.execute, "Run");
    const recs = count(dst.execute, "Rec");
    const steps = count(dst.execute, "Step");
    const again = await loadDemoSessions(dst.client as never, okFetch());
    expect(again.ok).toBe(true);
    expect(await dst.store.history()).toHaveLength(8);
    expect(count(dst.execute, "Session")).toBe(sessions);
    expect(count(dst.execute, "Run")).toBe(runs);
    expect(count(dst.execute, "Rec")).toBe(recs);
    expect(count(dst.execute, "Step")).toBe(steps);
  });

  it("T64-A3 il Profilo mostra lo stesso pulsante", () => {
    expect(demoButtonHTML()).toContain("Load demo sessions");
  });

  it("T64-A4 con il fetch che fallisce l'esito è un errore e lo storico resta com'era", async () => {
    const dst = target();
    await dst.store.addToLibrary("OL3W", "search");
    const before = await dst.service.handle("export", {}, noop);
    const fetchFn = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }) as unknown as typeof fetch;
    const outcome = await loadDemoSessions(dst.client as never, fetchFn);
    expect(outcome.ok).toBe(false);
    expect((outcome as { message: string }).message).not.toBe("");
    expect(await dst.service.handle("export", {}, noop)).toEqual(before);
    expect(await dst.store.history()).toEqual([]);
  });

  it("T64-A4 con una risposta non ok l'esito è un errore e non si importa nulla", async () => {
    const dst = target();
    const request = vi.fn(dst.client.request);
    const fetchFn = vi.fn(async () => new Response("not found", { status: 404 })) as unknown as typeof fetch;
    const outcome = await loadDemoSessions({ request } as never, fetchFn);
    expect(outcome.ok).toBe(false);
    expect(request).not.toHaveBeenCalled();
    expect(await dst.store.history()).toEqual([]);
  });

  it("T64-A4 il messaggio d'errore mostra il testo e Try again", () => {
    const html = demoErrorHTML("The demo sessions could not be loaded.");
    expect(html).toContain("The demo sessions could not be loaded.");
    expect(html).toContain("Try again");
    expect(html).toContain('data-action="load-demo"');
  });
});
