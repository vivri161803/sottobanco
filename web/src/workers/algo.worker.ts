import type { AlgoRunPayload, Request, Response } from "../core/protocol";
import type { Snapshot } from "../core/snapshot";
import type { GenreId } from "../types";
import { loadGraphIndex, type GraphIndex } from "../core/graphIndex";
import { opfsStorage } from "../core/opfsStorage";
import { closeTogRun, runPipeline, type PipelineBook } from "../core/pipeline";
import { neighborhood, type NeighborhoodNode } from "../core/neighborhood";
import { nearestWorks, pickTasteSeeds, TASTE_CANDIDATES } from "../core/taste";
import { runTog } from "../algo/tog";
import { createLlmClient } from "../core/llm";
import { explainWithLlm } from "../core/explainer";
import { createWorkerQuery } from "../core/algoQuery";
import { createTogSteps } from "../core/togSteps";
import { loadSnapshot } from "./snapshotFile";

interface SnapshotData {
  books: Map<string, PipelineBook>;
  vectors: Map<string, Int8Array>;
}

const storage = opfsStorage();
const relate = createWorkerQuery((msg) => self.postMessage(msg));
const placedBySeeds = new Map<string, NeighborhoodNode[]>();
let loaded: { graphIndex: GraphIndex; url: string; data: SnapshotData | null } | null = null;

function decodeEmb(emb: string): Int8Array | null {
  if (!emb) return null;
  const bin = atob(emb);
  if (bin.length === 0) return null;
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Int8Array(bytes.buffer);
}

function dataFrom(snapshot: Snapshot): SnapshotData {
  const books = new Map<string, PipelineBook>();
  const vectors = new Map<string, Int8Array>();
  for (const w of snapshot.works) {
    books.set(w.key, {
      id: w.key, title: w.title, authors: w.authors, languages: w.languages, genre: w.genre as GenreId, blurb: w.blurb,
    });
    const vec = decodeEmb(w.emb);
    if (vec) vectors.set(w.key, vec);
  }
  return { books, vectors };
}

async function ensureData(): Promise<{ graphIndex: GraphIndex; data: SnapshotData }> {
  if (!loaded) throw new Error("catalogue not loaded");
  if (!loaded.data) {
    loaded.data = dataFrom(await loadSnapshot(loaded.graphIndex.version, loaded.url));
  }
  return { graphIndex: loaded.graphIndex, data: loaded.data };
}

const handlers: Record<string, (payload: never) => Promise<unknown>> = {
  init: async ({ version, url }: { version: string; url: string }) => {
    if (loaded?.graphIndex.version !== version) {
      let data: SnapshotData | null = null;
      const graphIndex = await loadGraphIndex(storage, version, async () => {
        const snapshot = await loadSnapshot(version, url);
        data = dataFrom(snapshot);
        return snapshot;
      });
      loaded = { graphIndex, url, data };
    }
    return { version, works: loaded.graphIndex.workCount };
  },
  neighborhood: async ({ seeds, extra, limit, bridges }: { seeds: string[]; extra: string[]; limit: number; bridges?: string[] }) => {
    if (!loaded) throw new Error("catalogue not loaded");
    const id = [...seeds].sort().join("|");
    const result = neighborhood(loaded.graphIndex, { seeds, extra, limit, bridges }, placedBySeeds.get(id));
    placedBySeeds.set(id, result.nodes);
    return result;
  },
  encode: async ({ text }: { text: string }) => {
    const { encodeQuery } = await import("../core/encoder");
    return { vector: Array.from(await encodeQuery(text)) };
  },
  tasteSeeds: async ({ vector, candidates, count }: { vector: number[]; candidates: string[] | null; count: number }) => {
    const { data } = await ensureData();
    const pool = candidates ?? nearestWorks(vector, data.vectors, TASTE_CANDIDATES).map((h) => h.key);
    return { seeds: pickTasteSeeds(vector, pool, (k) => data.vectors.get(k), count) };
  },
  run: async (payload: AlgoRunPayload) => {
    const { graphIndex, data } = await ensureData();
    const now = () => performance.now() + performance.timeOrigin;
    const books = (keys: string[]) => keys.flatMap((k) => data.books.get(k) ?? []);
    const vectors = (id: string) => data.vectors.get(id);
    if (payload.algo === "tog") {
      const { input, params, runId, llm, memory } = payload;
      if (!llm || llm.provider === "none") {
        throw new Error("ToG requires an LLM endpoint. Configure one in Settings first.");
      }
      const startedAt = now();
      const client = createLlmClient(llm, (url, init) => fetch(url, init));
      let llmFailed = false;
      const steps = createTogSteps();
      const pool = await runTog(input, {
        graphIndex,
        query: (cypher, params) => {
          steps.query(cypher);
          return relate.query(cypher, params);
        },
        llm: client,
        vectors,
        memory,
        emit: (event) => {
          steps.event(event);
          const { kind, ...rest } = event;
          self.postMessage({ type: kind, payload: { runId, ...rest } });
        },
        onLlmError: () => {
          llmFailed = true;
        },
      });
      const result = await closeTogRun(input, pool, params, runId, {
        graphIndex,
        books,
        vectors,
        now,
        startedAt,
        llm: client,
        model: llm.model,
        llmFailed,
        steps: steps.steps(),
        memory,
      });
      self.postMessage({ type: "done", payload: { runId } });
      return result;
    }
    const { input, params, runId, llm } = payload;
    const piped = runPipeline(input, "pixie", params, runId, {
      graphIndex,
      books,
      vectors,
      now,
      emit: (event) => {
        self.postMessage({ type: "visit", payload: { runId, keys: event.keys, edges: event.edges } });
      },
    });
    const result = llm && llm.provider !== "none" ? await explainWithLlm(piped, createLlmClient(llm, (url, init) => fetch(url, init)), llm.model) : piped;
    self.postMessage({ type: "done", payload: { runId } });
    return result;
  },
};

self.onmessage = async (event: MessageEvent<Request | unknown>) => {
  if (relate.receive(event.data)) return;
  const { id, type, payload } = event.data as Request;
  let response: Response;
  try {
    const handler = handlers[type];
    if (!handler) throw new Error(`unknown request: ${type}`);
    response = { id, ok: true, result: await handler(payload as never) };
  } catch (error) {
    response = { id, ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  self.postMessage(response);
};
