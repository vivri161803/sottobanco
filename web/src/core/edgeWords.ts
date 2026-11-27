import type { BridgeType } from "./snapshot";

export type EdgeKind = "WRITTEN_BY" | "HAS_SUBJECT" | "IN_LIST";

export const EDGE_WORDS: Record<EdgeKind, string> = {
  WRITTEN_BY: "written by",
  HAS_SUBJECT: "has subject",
  IN_LIST: "in list",
};

export const BRIDGE_EDGE_KIND: Record<BridgeType, EdgeKind> = {
  author: "WRITTEN_BY",
  subject: "HAS_SUBJECT",
  list: "IN_LIST",
};

export function edgeWordForBridge(type: BridgeType): string {
  return EDGE_WORDS[BRIDGE_EDGE_KIND[type]];
}
