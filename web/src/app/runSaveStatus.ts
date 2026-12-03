import { feedbackActions, type FeedbackAction } from "../screens/feedbackActions";

export type RunSaveStatus = "saved" | "failed" | "unknown";

const statusByRun = new Map<string, RunSaveStatus>();

export async function trackRunSave(runId: string, write: () => Promise<void>): Promise<void> {
  try {
    await write();
    statusByRun.set(runId, "saved");
  } catch (error) {
    statusByRun.set(runId, "failed");
    console.warn(`Run ${runId} was not saved:`, error);
  }
}

export const getRunSaveStatus = (runId: string): RunSaveStatus => statusByRun.get(runId) ?? "unknown";

export function saveWarningText(status: RunSaveStatus): string | null {
  if (status !== "failed") return null;
  return "This run was not saved on this device: it won't appear in your history, and feedback on these books can't be recorded.";
}

export function judgementActionsForRun(status: RunSaveStatus, judgement: { liked: boolean; excluded: boolean }): FeedbackAction[] {
  return status === "failed" ? [] : feedbackActions(judgement);
}
