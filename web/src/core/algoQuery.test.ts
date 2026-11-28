import { describe, expect, it, vi } from "vitest";
import type { RelateClient } from "./relateClient";
import { createWorkerQuery, forwardRelateQuery } from "./algoQuery";

const clientWith = (impl: (type: string, payload: unknown, priority?: string) => Promise<unknown>) => {
  const request = vi.fn(impl);
  const client = { request, onEvent: () => () => undefined } as unknown as RelateClient;
  return { client, request };
};

describe("createWorkerQuery", () => {
  it("T35-A4 query posts a relateQuery event with reqId, cypher and params", () => {
    const post = vi.fn();
    const { query } = createWorkerQuery(post);
    void query("MATCH (n) RETURN n", { a: 1 });
    expect(post).toHaveBeenCalledTimes(1);
    const msg = post.mock.calls[0][0];
    expect(msg.type).toBe("relateQuery");
    expect(msg.payload.cypher).toBe("MATCH (n) RETURN n");
    expect(msg.payload.params).toEqual({ a: 1 });
    expect(msg.payload.reqId).toBeDefined();
  });

  it("T35-A4 query resolves with the rows of the matching relateResult", async () => {
    const post = vi.fn();
    const { query, receive } = createWorkerQuery(post);
    const p = query("Q", {});
    const reqId = post.mock.calls[0][0].payload.reqId;
    expect(receive({ type: "relateResult", payload: { reqId, ok: true, rows: [{ x: 1 }] } })).toBe(true);
    await expect(p).resolves.toEqual([{ x: 1 }]);
  });

  it("T35-A4 query rejects with the error of a failed relateResult", async () => {
    const post = vi.fn();
    const { query, receive } = createWorkerQuery(post);
    const p = query("Q", {});
    const reqId = post.mock.calls[0][0].payload.reqId;
    receive({ type: "relateResult", payload: { reqId, ok: false, error: "boom" } });
    await expect(p).rejects.toThrow("boom");
  });

  it("T35-A4 concurrent queries are matched by reqId", async () => {
    const post = vi.fn();
    const { query, receive } = createWorkerQuery(post);
    const a = query("A", {});
    const b = query("B", {});
    const ida = post.mock.calls[0][0].payload.reqId;
    const idb = post.mock.calls[1][0].payload.reqId;
    expect(ida).not.toBe(idb);
    receive({ type: "relateResult", payload: { reqId: idb, ok: true, rows: [{ r: "b" }] } });
    receive({ type: "relateResult", payload: { reqId: ida, ok: true, rows: [{ r: "a" }] } });
    await expect(a).resolves.toEqual([{ r: "a" }]);
    await expect(b).resolves.toEqual([{ r: "b" }]);
  });

  it("T35-A4 receive ignores messages that are not relateResult", () => {
    const { receive } = createWorkerQuery(vi.fn());
    expect(receive({ type: "other", payload: {} })).toBe(false);
    expect(receive("nope")).toBe(false);
  });
});

describe("forwardRelateQuery", () => {
  it("T35-A4 a relateQuery goes to relateClient with algo priority", async () => {
    const { client, request } = clientWith(async () => [{ k: 1 }]);
    const reply = vi.fn();
    const handled = forwardRelateQuery(
      { type: "relateQuery", payload: { reqId: 7, cypher: "Q", params: { p: 2 } } }, client, reply,
    );
    expect(handled).toBe(true);
    await vi.waitFor(() => expect(reply).toHaveBeenCalled());
    expect(request).toHaveBeenCalledWith("query", { cypher: "Q", params: { p: 2 } }, "algo");
    expect(reply).toHaveBeenCalledWith({ type: "relateResult", payload: { reqId: 7, ok: true, rows: [{ k: 1 }] } });
  });

  it("T35-A4 a failing query answers with ok false and the error message", async () => {
    const { client } = clientWith(async () => {
      throw new Error("db down");
    });
    const reply = vi.fn();
    forwardRelateQuery({ type: "relateQuery", payload: { reqId: 3, cypher: "Q", params: {} } }, client, reply);
    await vi.waitFor(() => expect(reply).toHaveBeenCalled());
    expect(reply).toHaveBeenCalledWith({ type: "relateResult", payload: { reqId: 3, ok: false, error: "db down" } });
  });

  it("T35-A4 other events are not handled and do not reach relateClient", () => {
    const { client, request } = clientWith(async () => []);
    const reply = vi.fn();
    expect(forwardRelateQuery({ type: "visit", payload: {} }, client, reply)).toBe(false);
    expect(request).not.toHaveBeenCalled();
    expect(reply).not.toHaveBeenCalled();
  });
});
