import type { Claim, ClaimKind, Path } from "../types";
import { edgeWordForBridge } from "../core/edgeWords";
import { bookView, bridgeLabel } from "../core/labels";
import { bridgeType } from "../core/snapshot";

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export const bridgeKind = (id: string) => id.split(":")[0] as "author" | "subject" | "list";

export const KIND_LABEL: Record<ClaimKind, string> = {
  same_author: "Same author", shared_subject: "Shared subject", same_list: "Same list", indirect: "Indirect",
};
export const KIND_GLYPH: Record<ClaimKind, string> = {
  same_author: "sb-kind--author", shared_subject: "sb-kind--subject", same_list: "sb-kind--list", indirect: "sb-kind--indirect",
};
export const KIND_COLOR: Record<ClaimKind, string> = {
  same_author: "var(--node-author)", shared_subject: "var(--node-subject)", same_list: "var(--node-list)", indirect: "var(--ink)",
};

export function explanationHTML(text: string, openClaim: string | null): string {
  return esc(text)
    .replace(/\*([^*]+)\*/g, "<cite>$1</cite>")
    .replace(/\[(c\d+)\]/g, (_, id: string) =>
      `<button type="button" class="sb-note__ref" data-claim="${id}" aria-expanded="${openClaim === id}" aria-label="Note ${id.slice(1)}">${id.slice(1)}</button>`);
}

export interface NodeNames {
  book(key: string): string;
  bridge(key: string): string;
}

const catalogueNames: NodeNames = {
  book: (key) => bookView(key).title,
  bridge: (key) => bridgeLabel(key),
};

export function claimPathHTML(_claim: Claim, path: Path, names: NodeNames = catalogueNames): string {
  if (path.nodes.length === 0) return "";
  const nodeHTML = (key: string) => bridgeType(key)
    ? `<span class="sb-note__bridge">${esc(names.bridge(key))}</span>`
    : `<em>${esc(names.book(key))}</em>`;
  const edge = (w: string) => ` <span class="sb-note__edge">${w}</span> `;
  const parts: string[] = [nodeHTML(path.nodes[0])];
  for (let i = 0; i < path.nodes.length - 1; i++) {
    const a = path.nodes[i];
    const b = path.nodes[i + 1];
    const bBridge = bridgeType(b);
    const aBridge = bridgeType(a);
    if (bBridge) {
      parts.push(edge(`—${edgeWordForBridge(bBridge)}→`), nodeHTML(b));
    } else if (aBridge) {
      parts.push(edge(`←${edgeWordForBridge(aBridge)}—`), nodeHTML(b));
    } else {
      parts.push(edge("—"), nodeHTML(b));
    }
  }
  return parts.join("");
}

export function claimHTML(claim: Claim, path: Path, hidden: boolean, names: NodeNames = catalogueNames): string {
  return `<div class="sb-note__claim" data-claim-body="${claim.id}" ${hidden ? "hidden" : ""}>
    <span class="sb-note__kind"><span class="sb-note__num">${claim.id.slice(1)}</span><span class="sb-kind ${KIND_GLYPH[claim.kind]}"></span><span class="sc" style="color:${KIND_COLOR[claim.kind]}">${KIND_LABEL[claim.kind]}</span></span>
    <span class="sb-note__path">${claimPathHTML(claim, path, names)}</span>
  </div>`;
}
