import type { RelateRequests } from "./protocol";
import { WorkerClient } from "./workerClient";

export type RelateClient = WorkerClient<RelateRequests>;

let client: RelateClient | null = null;

export function relateClient(): RelateClient {
  client ??= new WorkerClient<RelateRequests>(
    new Worker(new URL("../workers/relate.worker.ts", import.meta.url), { type: "module", name: "books" }),
  );
  return client;
}
