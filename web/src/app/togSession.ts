import type { RunResult, SessionInput } from "../types";

export async function pixieForEmptyTog(
  tog: RunResult,
  input: SessionInput,
  sessionRuns: readonly RunResult[],
  launchPixie: (input: SessionInput) => Promise<RunResult>,
): Promise<RunResult | null> {
  if (tog.recommendations.length > 0) return null;
  const existing = sessionRuns.find((r) => r.run.algo === "pixie");
  if (existing) return existing;
  return launchPixie(input);
}
