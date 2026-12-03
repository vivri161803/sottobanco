// "Ink on paper" graph style, ready for sigma.js nodeReducer / edgeReducer.
// No sigma dependency here: returns plain attributes (size, color, type, zIndex…).
// Node shapes "ring", "square", "dashedRing" need custom programs
// (e.g. @sigma/node-border for rings, a square NodeProgram for subjects).

import type { NodeKind } from "../types";

export const C = {
  paper: "#F6F1E7", raised: "#FBF8F1", sunken: "#EFE8DA",
  ink: "#2A211B", ink2: "#5A4E44", edge: "#8C7F72", accent: "#A3432B",
  author: "#3D6584", authorFill: "#DCE5EC",
  subject: "#566A3A", subjectFill: "#DFE5D3",
  list: "#82631E", listFill: "#F1E5C6",
} as const;

export type GraphMode = "rest" | "pixie" | "tog" | "path" | "compare";
export type CompareAlgo = "pixie" | "tog" | "both";
export type NodeState = {
  kind: NodeKind; isSeed?: boolean; rank?: number;
  heat?: number;                          // 0..1, Pixie
  tog?: "frontier" | "chosen" | "pruned"; // ToG
  onPath?: boolean; isBridge?: boolean;   // active path
};

export interface NodeLook { size: number; color: string; borderColor: string; borderSize: number; shape: "circle" | "ring" | "square" | "dashedRing"; opacity: number; label?: string; zIndex: number; }

const BASE: Record<NodeKind, Omit<NodeLook, "opacity" | "zIndex">> = {
  book:    { size: 4,  color: C.ink,         borderColor: C.ink,     borderSize: 0,   shape: "circle" },
  author:  { size: 8,  color: C.authorFill,  borderColor: C.author,  borderSize: .3,  shape: "ring" },
  subject: { size: 8,  color: C.subjectFill, borderColor: C.subject, borderSize: .2,  shape: "square" },
  list:    { size: 13, color: C.listFill,    borderColor: C.list,    borderSize: .1,  shape: "dashedRing" },
};

export function nodeLook(mode: GraphMode, s: NodeState): NodeLook {
  const look: NodeLook = { ...BASE[s.kind], opacity: 1, zIndex: 1 };
  if (s.isSeed) Object.assign(look, { size: 7, color: C.raised, borderColor: C.accent, borderSize: .35, shape: "ring", zIndex: 3 });
  if (s.rank) look.label = String(s.rank);

  if (mode === "pixie") {
    const h = s.heat ?? 0;
    look.size *= 1 + 0.7 * h;               // heat grows with size…
    look.opacity = 0.3 + 0.7 * h;           // …and saturation
    if (s.kind === "book" && !s.isSeed && h > 0.5) look.color = C.accent;
  }
  if (mode === "tog") {
    if (s.tog === "pruned") look.opacity = 0.18;
    if (s.tog === "chosen") Object.assign(look, { borderColor: C.accent, borderSize: .4, zIndex: 2 });
    if (s.tog === "frontier") Object.assign(look, { borderColor: C.accent, shape: "dashedRing", size: look.size + 3, zIndex: 2 });
  }
  if (mode === "path") {
    if (!s.onPath) look.opacity = 0.2;
    else look.zIndex = 4;
    if (s.isBridge) Object.assign(look, { borderColor: C.accent, borderSize: .4, size: look.size + 3 });
    if (s.onPath && s.kind === "book" && !s.isSeed) look.color = C.accent;
  }
  if (mode === "compare") {
    look.zIndex = 4;
    if (s.onPath && s.kind === "book" && !s.isSeed) look.color = C.accent;
  }
  return look;
}

export type EdgeKind = "written_by" | "has_subject" | "in_list";
export function edgeLook(mode: GraphMode, e: { kind: EdgeKind; heat?: number; onPath?: boolean; pruned?: boolean; chosen?: boolean; algo?: CompareAlgo }) {
  let color: string = C.edge, size = 1, opacity = 0.7;
  const dashed = e.kind === "in_list";
  if (mode === "pixie") opacity = 0.25 + 0.6 * (e.heat ?? 0);
  if (mode === "tog") { if (e.pruned) opacity = 0.12; else if (e.chosen) { color = C.accent; opacity = 0.8; } }
  if (mode === "path") { if (e.onPath) { color = C.accent; size = 3; opacity = 1; } else opacity = 0.15; }
  if (mode === "compare") {
    color = C.accent;
    if (e.algo === "tog") {
      size = 1.8;
      opacity = 0.55;
    } else {
      size = 3;
      opacity = 1;
    }
  }
  const compareDash = e.algo === "tog" ? "8 4" : undefined;
  return { color, size, opacity, dashed, compareDash };
}
