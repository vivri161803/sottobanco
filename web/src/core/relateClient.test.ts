import { describe, expect, it } from "vitest";
import { createRelateClient } from "./relateClient";

function fakeWorker() {
  const listeners: ((e: { data: unknown }) => void)[] = [];
  const sent: { id: number; type: string; payload: unknown }[] = [];
  const worker = {
    postMessage: (m: { id: number; type: string; payload: unknown }) => { sent.push(m); },
    addEventListener: (type: string, fn: (e: { data: unknown }) => void) => { if (type === "message") listeners.push(fn); },
  } as unknown as Worker;
  const reply = (id: number, result: unknown = []) => { for (const l of listeners) l({ data: { id, ok: true, result } }); };
  return { worker, sent, reply };
}

describe("relateClient", () => {
  it("T14-A1 la ricerca parte prima di una scrittura già in coda", async () => {
    const { worker, sent, reply } = fakeWorker();
    const client = createRelateClient(worker);
    const first = client.request("write", { cypher: "CREATE (a)" });
    const queuedWrite = client.request("write", { cypher: "CREATE (b)" });
    const search = client.request("searchText", { text: "dune", k: 5 });
    await Promise.resolve();
    expect(sent.length).toBeGreaterThanOrEqual(1);
    reply(sent[0].id);
    await first;
    await Promise.resolve();
    const order = sent.map((m) => m.type);
    const searchPos = order.indexOf("searchText");
    const secondWritePos = sent.findIndex((m, i) => i > 0 && m.type === "write");
    expect(searchPos).toBeGreaterThan(-1);
    if (secondWritePos !== -1) expect(searchPos).toBeLessThan(secondWritePos);
    expect(sent[1].type).toBe("searchText");
    reply(sent[1].id);
    await search;
    await Promise.resolve();
    reply(sent[2].id);
    await queuedWrite;
  });
});
