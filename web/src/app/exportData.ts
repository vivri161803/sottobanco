import type { RelateRequests } from "../core/protocol";

export interface ExportRelate {
  request(type: "export", payload: Record<string, never>): Promise<RelateRequests["export"]["result"]>;
}

export interface ExportFile {
  name: string;
  type: string;
  text: string;
}

export async function exportFile(relate: ExportRelate, now: Date = new Date()): Promise<ExportFile> {
  const data = await relate.request("export", {});
  const day = now.toISOString().slice(0, 10);
  return { name: `sottobanco-export-${day}.json`, type: "application/json", text: JSON.stringify(data, null, 2) };
}
