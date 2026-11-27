// Turns explanations and claims into markup: *Title* → <cite>, [c1] → superscript note button.
import type { ClaimKind } from "../types";
import type { MockClaim } from "../data/session-a";
import { bookById, AUTHORS, SUBJECTS, LISTS } from "../data/mock";

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

export function bridgeLabel(id: string): string {
  const [kind, key] = id.split(":");
  return (kind === "author" ? AUTHORS : kind === "list" ? LISTS : SUBJECTS)[key] ?? key;
}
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

/** Explanation text → HTML. openClaim marks the expanded note's button. */
export function explanationHTML(text: string, openClaim: string | null): string {
  return esc(text)
    .replace(/\*([^*]+)\*/g, "<cite>$1</cite>")
    .replace(/\[(c\d+)\]/g, (_, id: string) =>
      `<button type="button" class="sb-note__ref" data-claim="${id}" aria-expanded="${openClaim === id}" aria-label="Note ${id.slice(1)}">${id.slice(1)}</button>`);
}

const EDGE_WORDS = { author: ["—written by→", "←written by—"], subject: ["—has subject→", "←has subject—"], list: ["—in list→", "←in list—"] } as const;

/** The claim's path written out: Book A —has subject→ X ←has subject— Book P. */
export function claimPathHTML(claim: MockClaim, bookId: string): string {
  const t = (id: string) => `<em>${esc(bookById(id).title)}</em>`;
  const edge = (w: string) => ` <span class="sb-note__edge">${w}</span> `;
  const bridge = (id: string) => `<span class="sb-note__bridge">${esc(bridgeLabel(id))}</span>`;
  if (claim.kind === "indirect" && claim.through) {
    const author = bookById(claim.through).authors[0];
    return t(claim.seed) + edge(EDGE_WORDS.author[0]) + bridge(`author:${author}`) + edge(EDGE_WORDS.author[1]) + t(claim.through)
      + edge(EDGE_WORDS.subject[0]) + bridge(claim.via) + edge(EDGE_WORDS.subject[1]) + t(bookId);
  }
  const w = EDGE_WORDS[bridgeKind(claim.via)];
  return t(claim.seed) + edge(w[0]) + bridge(claim.via) + edge(w[1]) + t(bookId);
}

export function claimHTML(claim: MockClaim, bookId: string, hidden: boolean): string {
  return `<div class="sb-note__claim" data-claim-body="${claim.id}" ${hidden ? "hidden" : ""}>
    <span class="sb-note__kind"><span class="sb-note__num">${claim.id.slice(1)}</span><span class="sb-kind ${KIND_GLYPH[claim.kind]}"></span><span class="sc" style="color:${KIND_COLOR[claim.kind]}">${KIND_LABEL[claim.kind]}</span></span>
    <span class="sb-note__path">${claimPathHTML(claim, bookId)}</span>
  </div>`;
}
