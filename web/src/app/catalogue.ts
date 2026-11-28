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

export interface CatalogueFacts {
  version: string;
  built: string;
  books: string;
  nodesEdges: string;
}

function formatBuiltDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

export function catalogueFacts(current: CurrentCatalogue | null, version: string | null): CatalogueFacts | null {
  if (!current && !version) return null;
  if (!current) return { version: version!, built: "—", books: "—", nodesEdges: "—" };
  return {
    version: current.version,
    built: formatBuiltDate(current.built_at),
    books: current.works.toLocaleString("en"),
    nodesEdges: `${current.nodes.toLocaleString("en")} · ${current.edges.toLocaleString("en")}`,
  };
}

export interface CatalogueStatus {
  current: CurrentCatalogue | null;
  version: string | null;
  progress: Record<ImportPhase, number>;
  ready: boolean;
  error: string | null;
  persisted: boolean | null;
}

const status: CatalogueStatus = {
  current: null,
  version: null,
  progress: { download: 0, import: 0, index: 0 },
  ready: false,
  error: null,
  persisted: null,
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

export async function syncCatalogue(
  relate: CatalogueRelate,
  current: CurrentCatalogue | null,
  onImported: () => void = () => {},
): Promise<string> {
  const stored = await relate.request("status", {});
  if (!current) {
    if (!stored.version) throw new Error("The catalogue could not be downloaded.");
    return stored.version;
  }
  if (stored.version !== current.version) {
    await relate.request("import", { version: current.version, url: dataUrl(`${current.version}/snapshot.json.gz`) });
    onImported();
  }
  return current.version;
}

async function readPersistence(requestIt: boolean): Promise<boolean | null> {
  const storage = typeof navigator === "undefined" ? undefined : navigator.storage;
  if (!storage) return null;
  try {
    return requestIt ? await storage.persist() : await storage.persisted();
  } catch {
    return null;
  }
}

async function load(): Promise<void> {
  const relate = relateClient();
  const stop = relate.onEvent((event) => { if (event.type === "importProgress") applyProgress(event.payload as ImportProgress); });
  try {
    const current = await fetchCurrent();
    status.current = current;
    let imported = false;
    status.version = await syncCatalogue(relate as CatalogueRelate, current, () => { imported = true; });
    status.persisted = await readPersistence(imported);
    status.progress = { download: 100, import: 100, index: 100 };
    status.ready = true;
    notify();
  } finally {
    stop();
  }
}

export async function checkCatalogueUpdate(): Promise<CurrentCatalogue | null> {
  const fetched = await fetchCurrent();
  if (fetched && fetched.version === status.version) {
    status.current = fetched;
    notify();
  }
  return fetched;
}

export async function updateCatalogue(next: CurrentCatalogue): Promise<void> {
  const relate = relateClient();
  const stop = relate.onEvent((event) => { if (event.type === "importProgress") applyProgress(event.payload as ImportProgress); });
  status.progress = { download: 0, import: 0, index: 0 };
  status.error = null;
  notify();
  try {
    await (relate as CatalogueRelate).request("import", { version: next.version, url: dataUrl(`${next.version}/snapshot.json.gz`) });
    status.current = next;
    status.version = next.version;
    status.persisted = await readPersistence(true);
    status.progress = { download: 100, import: 100, index: 100 };
    status.ready = true;
    notify();
  } finally {
    stop();
  }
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
