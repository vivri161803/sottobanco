import { isResponse, type RelateRequests, type WorkerEvent } from "./protocol";

export type RelatePriority = "ui" | "algo" | "write";

export interface RelateClient {
  request<T extends keyof RelateRequests & string>(
    type: T,
    payload: RelateRequests[T]["payload"],
    priority?: RelatePriority,
  ): Promise<RelateRequests[T]["result"]>;
  onEvent(listener: (event: WorkerEvent) => void): () => void;
}

const DEFAULT_PRIORITY: Record<keyof RelateRequests, RelatePriority> = {
  searchText: "ui",
  searchVector: "ui",
  query: "ui",
  status: "ui",
  write: "write",
  import: "write",
  export: "ui",
  importUser: "write",
  forget: "write",
};

const PRIORITY_RANK: Record<RelatePriority, number> = {
  ui: 0,
  algo: 1,
  write: 2,
};

interface QueuedRequest {
  id: number;
  type: keyof RelateRequests & string;
  payload: unknown;
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

export function createRelateClient(worker: Worker): RelateClient {
  let nextId = 1;
  let inFlight: QueuedRequest | null = null;
  const queues: [QueuedRequest[], QueuedRequest[], QueuedRequest[]] = [[], [], []];
  const listeners = new Set<(event: WorkerEvent) => void>();

  function dequeue(): QueuedRequest | undefined {
    return queues[0].shift() ?? queues[1].shift() ?? queues[2].shift();
  }

  function pump(): void {
    while (!inFlight) {
      const next = dequeue();
      if (!next) return;
      inFlight = next;
      try {
        worker.postMessage({ id: next.id, type: next.type, payload: next.payload });
      } catch (err) {
        inFlight = null;
        next.reject(err instanceof Error ? err : new Error(String(err)));
      }
    }
  }

  worker.addEventListener("message", (event: MessageEvent<unknown>) => {
    const data = event.data;
    if (isResponse(data)) {
      if (!inFlight || inFlight.id !== data.id) return;
      const current = inFlight;
      inFlight = null;
      if (data.ok) current.resolve(data.result);
      else current.reject(new Error(data.error));
      pump();
      return;
    }
    for (const listener of listeners) listener(data as WorkerEvent);
  });

  worker.addEventListener("error", (event: ErrorEvent) => {
    const error = new Error(event.message || "worker failed");
    const current = inFlight;
    inFlight = null;
    const waiting = queues.flatMap((q) => q.splice(0));
    if (current) current.reject(error);
    for (const entry of waiting) entry.reject(error);
  });

  return {
    request<T extends keyof RelateRequests & string>(
      type: T,
      payload: RelateRequests[T]["payload"],
      priority?: RelatePriority,
    ): Promise<RelateRequests[T]["result"]> {
      const id = nextId++;
      const rank = PRIORITY_RANK[priority ?? DEFAULT_PRIORITY[type]];
      return new Promise((resolve, reject) => {
        queues[rank].push({
          id,
          type,
          payload,
          resolve: resolve as (value: unknown) => void,
          reject,
        });
        pump();
      });
    },
    onEvent(listener: (event: WorkerEvent) => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

let client: RelateClient | null = null;

export function setRelateClient(next: RelateClient | null): void {
  client = next;
}

export function relateClient(): RelateClient {
  client ??= createRelateClient(
    new Worker(new URL("../workers/relate.worker.ts", import.meta.url), { type: "module", name: "books" }),
  );
  return client;
}
