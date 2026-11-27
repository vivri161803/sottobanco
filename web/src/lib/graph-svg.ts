// Placeholder graph renderer (SVG) with the "ink on paper" style.
// In the real app this is replaced by sigma.js on a force layout; the inputs and the
// highlighting rules (which nodes/edges are lit, faded, chosen, pruned) stay the same.

import type { MockRec } from "../data/session-a";
import { AUTHORS, bookById, LISTS, SUBJECTS } from "../data/mock";
import { bridgeKind, esc } from "./explain";
import { C } from "./graph-style";

function bridgeLabel(id: string): string {
  const [kind, key] = id.split(":");
  return (kind === "author" ? AUTHORS : kind === "list" ? LISTS : SUBJECTS)[key] ?? key;
}

type Pt = [number, number];
const short = (t: string, k: number) => (t.length > k ? t.slice(0, k - 1) + "…" : t);

/** Layered positions: starting books left, bridges centre, results right. */
function layout(seeds: string[], bridges: string[], books: string[], rowStep: number): Record<string, Pt> {
  const pos: Record<string, Pt> = {};
  seeds.forEach((id, i) => { pos[id] = [150 + (i % 2) * 30, 92 + i * 112]; });
  bridges.forEach((id, i) => { pos[id] = [360 + ((i * 37) % 60), 44 + i * 55]; });
  books.forEach((id, i) => { pos[id] = [596 + ((i * 23) % 40), 40 + i * rowStep]; });
  return pos;
}

type Edge = { a: string; b: string; list: boolean; keys: string[] };
function collect(recs: MockRec[]) {
  const edges: Edge[] = []; const byKey: Record<string, Edge> = {}; const bridges = new Set<string>(); const extra = new Set<string>();
  const link = (a: string, b: string, list: boolean, key: string) => {
    const k = `${a}|${b}`; if (!byKey[k]) { byKey[k] = { a, b, list, keys: [] }; edges.push(byKey[k]); } byKey[k].keys.push(key);
  };
  recs.forEach((r) => r.claims.forEach((c) => {
    const key = `${r.rank}:${c.id}`;
    bridges.add(c.via);
    if (c.kind === "indirect" && c.through) {
      const author = `author:${bookById(c.through).authors[0]}`; bridges.add(author); extra.add(c.through);
      link(c.seed, author, false, key); link(author, c.through, false, key); link(c.through, c.via, false, key); link(c.via, r.book, false, key);
    } else {
      const list = bridgeKind(c.via) === "list";
      link(c.seed, c.via, list, key); link(c.via, r.book, list, key);
    }
  }));
  return { edges, bridges: [...bridges].sort(), extra: [...extra] };
}

function nodeSVG(id: string, kind: "seed" | "book" | "author" | "subject" | "list" | "rec", [x, y]: Pt, o: { op: number; stroke?: string; sw?: number; r?: number; fill?: string }) {
  const base = {
    seed: { r: 8, fill: C.raised, stroke: C.accent, sw: 2.5, dash: "" },
    book: { r: 5, fill: C.ink, stroke: "none", sw: 0, dash: "" },
    rec: { r: 5, fill: C.ink, stroke: "none", sw: 0, dash: "" },
    author: { r: 9, fill: C.authorFill, stroke: C.author, sw: 3, dash: "" },
    subject: { r: 8, fill: C.subjectFill, stroke: C.subject, sw: 1.5, dash: "" },
    list: { r: 14, fill: C.listFill, stroke: C.list, sw: 1.2, dash: "3 2" },
  }[kind];
  const r = o.r ?? base.r, fill = o.fill ?? base.fill, stroke = o.stroke ?? base.stroke, sw = o.sw ?? base.sw;
  const shape = kind === "subject"
    ? `<rect x="${x - r}" y="${y - r}" width="${2 * r}" height="${2 * r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" opacity="${o.op}"/>`
    : `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" ${base.dash ? `stroke-dasharray="${base.dash}"` : ""} opacity="${o.op}"/>`;
  return `<g data-node="${esc(id)}">${shape}</g>`;
}
const text = (x: number, y: number, s: string, o: { anchor?: string; serif?: boolean; size?: number; weight?: number; italic?: boolean; fill?: string; op: number }) =>
  `<text x="${x}" y="${y}" text-anchor="${o.anchor ?? "middle"}" font-family="${o.serif ? "Newsreader, serif" : "IBM Plex Sans, sans-serif"}" font-size="${o.size ?? 11}" font-weight="${o.weight ?? 400}" font-style="${o.italic ? "italic" : "normal"}" fill="${o.fill ?? C.ink2}" opacity="${o.op}">${esc(s)}</text>`;

export interface RunGraphOpts {
  algo: "pixie" | "tog"; seeds: string[]; recs: MockRec[];
  selected: number | null; claim: string | null;   // lit path: selected rank, one claim or all (null)
  chosen?: string[]; pruned?: string[];            // ToG bridges
}

export function runGraphSVG(o: RunGraphOpts): string {
  const { edges, bridges, extra } = collect(o.recs);
  const allBridges = [...new Set([...bridges, ...(o.algo === "tog" ? o.pruned ?? [] : [])])];
  const pos = layout(o.seeds, allBridges, o.recs.map((r) => r.book), 60);
  extra.forEach((id) => { pos[id] ??= [470, 380]; });
  const lit = new Set<string>(); const litEdges = new Set<string>();
  if (o.selected) edges.forEach((e) => e.keys.forEach((k) => {
    const [rank, cid] = k.split(":");
    if (Number(rank) === o.selected && (o.claim === null || cid === o.claim)) { litEdges.add(`${e.a}|${e.b}`); lit.add(e.a); lit.add(e.b); }
  }));
  const any = lit.size > 0;
  const degree = (id: string) => edges.filter((e) => e.a === id || e.b === id).length;
  const selBook = o.selected ? o.recs[o.selected - 1]?.book : undefined;

  const lines = edges.map((e) => {
    const [x1, y1] = pos[e.a], [x2, y2] = pos[e.b]; const on = litEdges.has(`${e.a}|${e.b}`);
    let stroke: string = C.edge, w = 1, op = 0.55;
    if (o.algo === "tog" && (o.chosen?.includes(e.a) || o.chosen?.includes(e.b))) { stroke = C.accent; op = 0.45; }
    if (any) { if (on) { stroke = C.accent; w = 2.5; op = 1; } else op = 0.12; }
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" opacity="${op}" ${e.list ? 'stroke-dasharray="4 3"' : ""}/>`;
  });
  if (o.algo === "tog") (o.pruned ?? []).forEach((id) => { const [x, y] = pos[id], [sx, sy] = pos[o.seeds[0]]; lines.push(`<line x1="${sx}" y1="${sy}" x2="${x}" y2="${y}" stroke="${C.edge}" opacity="0.1"/>`); });

  const parts: string[] = [];
  const fade = (id: string, base = 1) => (any && !lit.has(id) ? Math.min(base, 0.22) : base);
  o.seeds.forEach((id) => {
    const [x, y] = pos[id]; const op = fade(id);
    parts.push(nodeSVG(id, "seed", [x, y], { op }), text(x - 14, y + 4, short(bookById(id).title, 14), { anchor: "end", serif: true, size: 13, weight: 500, fill: C.accent, op }));
  });
  allBridges.forEach((id) => {
    const kind = bridgeKind(id); const [x, y] = pos[id];
    const pruned = o.algo === "tog" && o.pruned?.includes(id);
    const op = fade(id, pruned ? 0.2 : 1);
    const hot = (o.algo === "tog" && o.chosen?.includes(id)) || (any && lit.has(id));
    const heatR = o.algo === "pixie" ? { author: 9, subject: 8, list: 14 }[kind] * (0.8 + 0.5 * Math.min(1, 0.35 + degree(id) * 0.12)) : undefined;
    parts.push(nodeSVG(id, kind, [x, y], { op, stroke: hot ? C.accent : undefined, sw: hot ? 3 : undefined, r: heatR }));
    parts.push(text(x, y + (kind === "list" ? 27 : 22), short(bridgeLabel(id), 24), { op }));
  });
  extra.forEach((id) => { const [x, y] = pos[id]; const op = fade(id); parts.push(nodeSVG(id, "book", [x, y], { op }), text(x, y + 16, short(bookById(id).title, 20), { serif: true, italic: true, op })); });
  o.recs.forEach((r) => {
    const [x, y] = pos[r.book]; const op = fade(r.book); const isSel = any && r.book === selBook;
    parts.push(nodeSVG(r.book, "rec", [x, y], { op, fill: isSel || o.algo === "pixie" ? C.accent : C.ink, r: isSel ? 7 : 5 }));
    parts.push(text(x + 10, y + 4, String(r.rank), { anchor: "start", serif: true, size: 14, weight: 600, fill: C.accent, op }));
    parts.push(text(x + 24, y + 4, short(bookById(r.book).title, 22), { anchor: "start", serif: true, size: 12, italic: true, op }));
  });
  const label = `${o.algo === "pixie" ? "Pixie" : "ToG"} graph${selBook ? `, lit path to ${bookById(selBook).title}` : ""}`;
  return `<svg class="sb-graph__svg" viewBox="0 0 780 640" role="img" aria-label="${esc(label)}">${lines.join("")}${parts.join("")}</svg>`;
}

/** Compare view: the union of both lists, with Pixie's path solid and ToG's dashed for one book. */
export function compareGraphSVG(seeds: string[], pixie: MockRec[], tog: MockRec[], union: string[], selected: string): string {
  const all = collect([...pixie, ...tog.map((r) => ({ ...r, rank: r.rank + 100 }))]);
  const pos = layout(seeds, all.bridges, union, 37);
  all.extra.forEach((id) => { pos[id] ??= [470, 380]; });
  const pathOf = (recs: MockRec[], offset: number) => {
    const r = recs.find((x) => x.book === selected); if (!r) return [] as [string, string][];
    return all.edges.filter((e) => e.keys.some((k) => Number(k.split(":")[0]) === r.rank + offset)).map((e) => [e.a, e.b] as [string, string]);
  };
  const pe = pathOf(pixie, 0), te = pathOf(tog, 100);
  const lit = new Set([...pe, ...te].flat().concat(selected));
  const seg = ([a, b]: [string, string], stroke: string, w: number, dash = "", off = 0) =>
    `<line x1="${pos[a][0] + off}" y1="${pos[a][1] + off}" x2="${pos[b][0] + off}" y2="${pos[b][1] + off}" stroke="${stroke}" stroke-width="${w}" ${dash ? `stroke-dasharray="${dash}"` : ""}/>`;
  const lines = all.edges.map((e) => `<line x1="${pos[e.a][0]}" y1="${pos[e.a][1]}" x2="${pos[e.b][0]}" y2="${pos[e.b][1]}" stroke="${C.edge}" opacity="0.14"/>`)
    .concat(pe.map((e) => seg(e, C.accent, 3)), te.map((e) => seg(e, C.ink, 2.5, "7 4", 3)));
  const parts: string[] = [];
  const op = (id: string) => (lit.has(id) ? 1 : 0.3);
  seeds.forEach((id) => { const [x, y] = pos[id]; parts.push(nodeSVG(id, "seed", [x, y], { op: op(id) }), text(x - 14, y + 4, short(bookById(id).title, 14), { anchor: "end", serif: true, size: 13, weight: 500, fill: C.accent, op: op(id) })); });
  all.bridges.forEach((id) => { const k = bridgeKind(id); const [x, y] = pos[id]; const on = lit.has(id); parts.push(nodeSVG(id, k, [x, y], { op: op(id), stroke: on ? C.accent : undefined, sw: on ? 3 : undefined }), text(x, y + (k === "list" ? 27 : 22), short(bridgeLabel(id), 24), { op: op(id) })); });
  all.extra.forEach((id) => { if (!union.includes(id)) { const [x, y] = pos[id]; parts.push(nodeSVG(id, "book", [x, y], { op: op(id) })); } });
  union.forEach((id) => { const [x, y] = pos[id]; const sel = id === selected; parts.push(nodeSVG(id, "book", [x, y], { op: op(id), fill: sel ? C.accent : C.ink, r: sel ? 7 : 4.5 }), text(x + 12, y + 4, short(bookById(id).title, 24), { anchor: "start", serif: true, size: 12, weight: sel ? 600 : 400, italic: true, fill: sel ? C.ink : C.ink2, op: op(id) })); });
  return `<svg class="sb-graph__svg" viewBox="0 0 780 640" role="img" aria-label="${esc(`Paths to ${bookById(selected).title}: Pixie solid, ToG dashed`)}">${lines.join("")}${parts.join("")}</svg>`;
}
