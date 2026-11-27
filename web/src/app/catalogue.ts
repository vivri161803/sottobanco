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

async function load(): Promise<void> {
  const relate = relateClient();
  relate.onEvent((event) => { if (event.type === "importProgress") applyProgress(event.payload as ImportProgress); });
  const [current, stored] = await Promise.all([fetchCurrent(), relate.request("status", {})]);
  status.current = current;
  if (!current && !stored.version) throw new Error("The catalogue could not be downloaded.");
  if (current && stored.version !== current.version) {
    await relate.request("import", { version: current.version, url: dataUrl(`${current.version}/snapshot.json.gz`) });
  }
  status.version = current?.version ?? stored.version;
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
