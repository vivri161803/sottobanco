import type { Request, Response } from "../core/protocol";
import type { Snapshot } from "../core/snapshot";
import type { GenreId, SessionInput } from "../types";
import { loadGraphIndex, type GraphIndex } from "../core/graphIndex";
import { opfsStorage } from "../core/opfsStorage";
import { runPipeline, type PipelineBook } from "../core/pipeline";
import type { PixieParams } from "../algo/pixie";
import { loadSnapshot } from "./snapshotFile";

const storage = opfsStorage();
let loaded: { graphIndex: GraphIndex; url: string; books: Map<string, PipelineBook> | null } | null = null;

function booksFrom(snapshot: Snapshot): Map<string, PipelineBook> {
  return new Map(snapshot.works.map((w) => [w.key, {
    id: w.key, title: w.title, authors: w.authors, languages: w.languages, genre: w.genre as GenreId, blurb: w.blurb,
  }]));
}

const handlers: Record<string, (payload: never) => Promise<unknown>> = {
  init: async ({ version, url }: { version: string; url: string }) => {
    if (loaded?.graphIndex.version !== version) {
      let books: Map<string, PipelineBook> | null = null;
      const graphIndex = await loadGraphIndex(storage, version, async () => {
        const snapshot = await loadSnapshot(version, url);
        books = booksFrom(snapshot);
        return snapshot;
      });
      loaded = { graphIndex, url, books };
    }
    return { version, works: loaded.graphIndex.workCount };
  },
  run: async ({ input, params, runId }: { input: SessionInput; algo: "pixie"; params: PixieParams; runId: string }) => {
    if (!loaded) throw new Error("catalogue not loaded");
    if (!loaded.books) {
      loaded.books = booksFrom(await loadSnapshot(loaded.graphIndex.version, loaded.url));
    }
    const { graphIndex, books } = loaded;
    return runPipeline(input, "pixie", params, runId, {
      graphIndex,
      books: (keys) => keys.flatMap((k) => books.get(k) ?? []),
      now: () => performance.now() + performance.timeOrigin,
    });
  },
};

self.onmessage = async (event: MessageEvent<Request>) => {
  const { id, type, payload } = event.data;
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
