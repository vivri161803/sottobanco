import { isResponse, type WorkerEvent } from "./protocol";

type Pending = { resolve: (value: unknown) => void; reject: (error: Error) => void };

export class WorkerClient<Requests extends { [K in keyof Requests]: { payload: unknown; result: unknown } }> {
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private listeners = new Set<(event: WorkerEvent) => void>();

  constructor(private readonly worker: Worker) {
    worker.addEventListener("message", (event: MessageEvent<unknown>) => {
      const data = event.data;
      if (isResponse(data)) {
        const entry = this.pending.get(data.id);
        if (!entry) return;
        this.pending.delete(data.id);
        if (data.ok) entry.resolve(data.result);
        else entry.reject(new Error(data.error));
        return;
      }
      for (const listener of this.listeners) listener(data as WorkerEvent);
    });
    worker.addEventListener("error", (event) => {
      const error = new Error(event.message || "worker failed");
      for (const entry of this.pending.values()) entry.reject(error);
      this.pending.clear();
    });
  }

  request<T extends keyof Requests & string>(type: T, payload: Requests[T]["payload"]): Promise<Requests[T]["result"]> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      this.worker.postMessage({ id, type, payload });
    });
  }

  onEvent(listener: (event: WorkerEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
