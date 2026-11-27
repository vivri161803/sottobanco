import type { ImportPhase, ImportProgress } from "../core/protocol";
import { relateClient } from "../core/relateClient";

export interface CurrentCatalogue {
  version: string;
  built_at: string;
  works: number;
  nodes: number;
  edges: number;
  size_bytes: number;
}

export interface CatalogueStatus {
  current: CurrentCatalogue | null;
  version: string | null;
  progress: Record<ImportPhase, number>;
  ready: boolean;
  error: string | null;
}

const status: CatalogueStatus = {
  current: null,
  version: null,
  progress: { download: 0, import: 0, index: 0 },
  ready: false,
  error: null,
};
const listeners = new Set<() => void>();
let started: Promise<void> | null = null;

export const dataUrl = (path: string) => `${import.meta.env.BASE_URL}data/${path}`;
export const catalogueStatus = (): Readonly<CatalogueStatus> => status;

export function onCatalogueChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const notify = () => { for (const listener of listeners) listener(); };

function applyProgress(p: ImportProgress) {
  status.progress[p.phase] = p.total > 0 ? Math.min(100, Math.round((p.done / p.total) * 100)) : 0;
  if (p.phase !== "download") status.progress.download = 100;
  if (p.phase === "index") status.progress.import = 100;
  notify();
}

async function fetchCurrent(): Promise<CurrentCatalogue | null> {
  try {
    const response = await fetch(dataUrl("current.json"), { cache: "no-cache" });
    return response.ok ? ((await response.json()) as CurrentCatalogue) : null;
  } catch {
    return null;
  }
}

export interface CatalogueRelate {
  request(type: "status", payload: Record<string, never>): Promise<{ version: string | null }>;
  request(type: "import", payload: { version: string; url: string }): Promise<{ version: string }>;
}

export async function syncCatalogue(relate: CatalogueRelate, current: CurrentCatalogue | null): Promise<string> {
  const stored = await relate.request("status", {});
  if (!current) {
    if (!stored.version) throw new Error("The catalogue could not be downloaded.");
    return stored.version;
  }
  if (stored.version !== current.version) {
    await relate.request("import", { version: current.version, url: dataUrl(`${current.version}/snapshot.json.gz`) });
  }
  return current.version;
}

async function load(): Promise<void> {
  const relate = relateClient();
  relate.onEvent((event) => { if (event.type === "importProgress") applyProgress(event.payload as ImportProgress); });
  const current = await fetchCurrent();
  status.current = current;
  status.version = await syncCatalogue(relate as CatalogueRelate, current);
  status.progress = { download: 100, import: 100, index: 100 };
  status.ready = true;
  notify();
}

export function startCatalogue(): Promise<void> {
  started ??= load().catch((error: unknown) => {
    status.error = error instanceof Error ? error.message : String(error);
    notify();
  });
  return started;
}

export function retryCatalogue(): Promise<void> {
  started = null;
  status.error = null;
  return startCatalogue();
}
