import type { RelateClient } from "./relateClient";
import type { RelateQueryPayload, RelateResultMessage, RelateResultPayload } from "./protocol";

interface PendingQuery {
  resolve: (rows: Record<string, unknown>[]) => void;
  reject: (error: Error) => void;
}

export interface WorkerQueryBridge {
  query(cypher: string, params?: Record<string, unknown>): Promise<Record<string, unknown>[]>;
  receive(data: unknown): boolean;
}

function isRelateResult(data: unknown): data is RelateResultMessage {
  if (typeof data !== "object" || data === null) return false;
  const msg = data as { type?: unknown; payload?: unknown };
  return msg.type === "relateResult" && typeof msg.payload === "object" && msg.payload !== null;
}

export function createWorkerQuery(post: (msg: unknown) => void): WorkerQueryBridge {
  let nextId = 1;
  const pending = new Map<number, PendingQuery>();

  return {
    query(cypher: string, params?: Record<string, unknown>): Promise<Record<string, unknown>[]> {
      const reqId = nextId++;
      return new Promise((resolve, reject) => {
        pending.set(reqId, { resolve, reject });
        const payload: RelateQueryPayload = params === undefined ? { reqId, cypher } : { reqId, cypher, params };
        post({ type: "relateQuery", payload });
      });
    },
    receive(data: unknown): boolean {
      if (!isRelateResult(data)) return false;
      const payload = data.payload as RelateResultPayload;
      const entry = pending.get(payload.reqId);
      if (entry) {
        pending.delete(payload.reqId);
        if (payload.ok) entry.resolve(payload.rows);
        else entry.reject(new Error(payload.error));
      }
      return true;
    },
  };
}

export function forwardRelateQuery(
  event: { type: string; payload: unknown },
  client: RelateClient,
  reply: (msg: unknown) => void,
): boolean {
  if (event.type !== "relateQuery") return false;
  const { reqId, cypher, params } = event.payload as RelateQueryPayload;
  void client.request("query", { cypher, params }, "algo").then(
    (rows) => {
      reply({ type: "relateResult", payload: { reqId, ok: true, rows } });
    },
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      reply({ type: "relateResult", payload: { reqId, ok: false, error: message } });
    },
  );
  return true;
}
