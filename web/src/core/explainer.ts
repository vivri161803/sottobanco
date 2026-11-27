import type { Claim, Explanation, Path, Recommendation } from "../types";

export interface TemplateExplanationInput {
  seeds: { id: string; share: number }[];
  via: Recommendation["via"];
  claims: Claim[];
  paths: Path[];
  tau: number;
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function topBridgeLabel(via: Recommendation["via"]): string {
  if (via.length === 0) return "the catalogue";
  const best = via.reduce((acc, cur) => (cur.count > acc.count ? cur : acc), via[0]);
  return best.label;
}

function strongestClaim(claims: Claim[], paths: Path[]): Claim {
  const weights = new Map(paths.map((p) => [p.id, p.weight]));
  let best = claims[0];
  let bestWeight = weights.get(best.path) ?? -Infinity;
  for (let i = 1; i < claims.length; i++) {
    const w = weights.get(claims[i].path) ?? -Infinity;
    if (w > bestWeight) {
      best = claims[i];
      bestWeight = w;
    }
  }
  return best;
}

export function templateExplanation(
  input: TemplateExplanationInput,
  titleOf: (seedId: string) => string,
): Explanation {
  if (input.claims.length === 0 || input.seeds.length === 0) {
    return {
      source: "template",
      text: `Close to the books you chose, through ${topBridgeLabel(input.via)}.`,
      cited: [],
    };
  }
  const above = input.seeds.filter((s) => s.share >= input.tau);
  const chosen = above.length > 0
    ? above
    : [input.seeds.reduce((acc, cur) => (cur.share > acc.share ? cur : acc), input.seeds[0])];
  const claim = strongestClaim(input.claims, input.paths);
  const who = joinNames(chosen.map((s) => titleOf(s.id)));
  return {
    source: "template",
    text: `Because you chose ${who}: ${claim.hint}.`,
    cited: [claim.id],
  };
}
