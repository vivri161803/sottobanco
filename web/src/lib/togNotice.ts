import type { RunResult } from "../types";

export const TOG_EMPTY_NOTICE = "ToG found no books on this graph; showing Pixie instead.";

export function togFallbackNotice(tog: RunResult, pixie: RunResult | undefined): string | null {
  if (tog.run.algo !== "tog" || tog.recommendations.length > 0 || !pixie) return null;
  return TOG_EMPTY_NOTICE;
}
