import type { NeighborhoodEdge, NeighborhoodNode } from "./neighborhood";
import type { ExportV1, RunResult, SessionInput } from "../types";
import type { PixieParams } from "../algo/pixie";
import type { TogParams } from "../algo/tog";
import type { LlmSettings } from "./llm";

export interface Request<T extends string = string, P = unknown> {
  id: number;
  type: T;
  payload: P;
}

export type Response<R = unknown> = { id: number; ok: true; result: R } | { id: number; ok: false; error: string };

export interface WorkerEvent<T extends string = string, P = unknown> {
  type: T;
  payload: P;
}

export type ImportPhase = "download" | "import" | "index";

export interface ImportProgress {
  phase: ImportPhase;
  done: number;
  total: number;
}

export interface RelateRequests {
  status: { payload: Record<string, never>; result: { version: string | null } };
  import: { payload: { version: string; url: string }; result: { version: string } };
  query: { payload: { cypher: string; params?: Record<string, unknown> }; result: Record<string, unknown>[] };
  write: { payload: { cypher: string; params?: Record<string, unknown> }; result: Record<string, unknown>[] };
  searchText: { payload: { text: string; k: number }; result: { key: string; score: number }[] };
  searchVector: { payload: { vector: number[]; k: number }; result: { key: string; score: number }[] };
  export: { payload: Record<string, never>; result: ExportV1 };
  forget: { payload: Record<string, never>; result: Record<string, never> };
}

export type AlgoRunPayload =
  | { input: SessionInput; algo: "pixie"; params: PixieParams; runId: string; llm?: LlmSettings | null }
  | { input: SessionInput; algo: "tog"; params: TogParams; runId: string; llm?: LlmSettings | null; memory?: string };

export interface AlgoRequests {
  init: { payload: { version: string; url: string }; result: { version: string; works: number } };
  encode: { payload: { text: string }; result: { vector: number[] } };
  tasteSeeds: {
    payload: { vector: number[]; candidates: string[] | null; count: number };
    result: { seeds: string[] };
  };
  neighborhood: {
    payload: { seeds: string[]; extra: string[]; limit: number; bridges?: string[] };
    result: { nodes: NeighborhoodNode[]; edges: NeighborhoodEdge[] };
  };
  run: { payload: AlgoRunPayload; result: RunResult };
}

export type RelateEvent = WorkerEvent<"importProgress", ImportProgress>;

export interface RelateQueryPayload {
  reqId: number;
  cypher: string;
  params?: Record<string, unknown>;
}

export type RelateResultPayload =
  | { reqId: number; ok: true; rows: Record<string, unknown>[] }
  | { reqId: number; ok: false; error: string };

export interface RelateResultMessage {
  type: "relateResult";
  payload: RelateResultPayload;
}

export type AlgoEvent =
  | WorkerEvent<"visit", { runId: string; keys: string[]; edges: [string, string][] }>
  | WorkerEvent<"frontier", { runId: string; hop: number; keys: string[] }>
  | WorkerEvent<"prune", { runId: string; hop: number; bridges: string[]; books: string[]; pruned: string[] }>
  | WorkerEvent<"relateQuery", RelateQueryPayload>
  | WorkerEvent<"done", { runId: string }>;

export const isResponse = (data: unknown): data is Response =>
  typeof data === "object" && data !== null && "id" in data && "ok" in data;
