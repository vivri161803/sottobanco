import type { Explanation } from "../types";

export function nearbyExplanation(bridgeLabel: string): Explanation {
  return { source: "template", text: `Close to the books you chose, through ${bridgeLabel}.`, cited: [] };
}
