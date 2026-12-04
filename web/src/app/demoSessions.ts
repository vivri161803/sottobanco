import { esc } from "../lib/explain";
import { dataUrl } from "./catalogue";
import { importFile, type ImportOutcome, type ImportRelate } from "./importData";

export const DEMO_SESSIONS_FILE = "demo-session.json";
const LOAD_FAILED_MESSAGE = "The demo sessions could not be loaded.";

function failureMessage(error: unknown): string {
  const reason = error instanceof Error ? error.message : String(error);
  return reason ? `${LOAD_FAILED_MESSAGE} ${reason}` : LOAD_FAILED_MESSAGE;
}

export async function loadDemoSessions(
  relate: ImportRelate,
  fetchFn: typeof fetch = fetch,
): Promise<ImportOutcome> {
  let response: Response;
  try {
    response = await fetchFn(dataUrl(DEMO_SESSIONS_FILE));
  } catch (error: unknown) {
    return { ok: false, message: failureMessage(error) };
  }
  if (!response.ok) {
    return { ok: false, message: `${LOAD_FAILED_MESSAGE} (HTTP ${response.status})` };
  }
  let text: string;
  try {
    text = await response.text();
  } catch (error: unknown) {
    return { ok: false, message: failureMessage(error) };
  }
  return importFile(relate, text);
}

export function demoButtonHTML(loading = false): string {
  const label = loading ? "Loading demo sessions…" : "Load demo sessions";
  return `<div class="g-col" style="align-items:flex-start"><button type="button" class="sb-btn" data-action="load-demo"${loading ? " disabled" : ""}>${label}</button><p class="t-small t-muted">Eight sessions recorded by the authors, including ToG runs and their reasoning steps.</p></div>`;
}

export function demoErrorHTML(message: string): string {
  return `<div class="sb-alert sb-alert--error" role="alert"><span class="sb-alert__body"><span class="sb-alert__text">${esc(message)}</span><span><button type="button" class="sb-btn sb-btn--primary sb-btn--sm" data-action="load-demo"><span class="sb-icon sb-icon--replay"></span>Try again</button></span></span></div>`;
}
