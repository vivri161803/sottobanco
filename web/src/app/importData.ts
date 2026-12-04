import type { RelateRequests } from "../core/protocol";
import { INVALID_EXPORT_MESSAGE } from "../core/relateImportUser";

export interface ImportRelate {
  request(type: "importUser", payload: RelateRequests["importUser"]["payload"]): Promise<RelateRequests["importUser"]["result"]>;
}

export type ImportOutcome =
  | { ok: true; sessions: number; missing: number; message: string }
  | { ok: false; message: string };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export async function importFile(relate: ImportRelate, text: string): Promise<ImportOutcome> {
  try {
    const { sessions, missing } = await relate.request("importUser", { text });
    const added = `Imported ${plural(sessions, "session", "sessions")}.`;
    const notFound = missing ? ` ${plural(missing, "book was", "books were")} not found in this catalogue.` : "";
    return { ok: true, sessions, missing, message: added + notFound };
  } catch (error: unknown) {
    const reason = error instanceof Error ? error.message : String(error);
    if (reason.includes(INVALID_EXPORT_MESSAGE)) return { ok: false, message: INVALID_EXPORT_MESSAGE };
    return { ok: false, message: `Your data could not be imported: ${reason}` };
  }
}
