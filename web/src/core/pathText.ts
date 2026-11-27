import type { Path } from "../types";
import type { GraphIndex } from "./graphIndex";
import { bridgeType } from "./snapshot";
import { edgeWordForBridge } from "./edgeWords";

function labelOf(key: string, graph: GraphIndex): string {
  const idx = graph.indexOf(key);
  return idx >= 0 ? graph.label(idx) : key;
}

export function pathText(path: Path, graph: GraphIndex): string {
  if (path.nodes.length === 0) return "";
  const parts: string[] = [labelOf(path.nodes[0], graph)];
  for (let i = 0; i < path.nodes.length - 1; i++) {
    const a = path.nodes[i];
    const b = path.nodes[i + 1];
    const bBridge = bridgeType(b);
    const aBridge = bridgeType(a);
    if (bBridge) {
      parts.push(` —${edgeWordForBridge(bBridge)}→ `, labelOf(b, graph));
    } else if (aBridge) {
      parts.push(` ←${edgeWordForBridge(aBridge)}— `, labelOf(b, graph));
    } else {
      parts.push(" — ", labelOf(b, graph));
    }
  }
  return parts.join("");
}
