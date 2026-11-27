import { describe, expect, it } from "vitest";
import type { Claim, Path } from "../types";
import { templateExplanation } from "./explainer";

const titles: Record<string, string> = { sa: "Alpha", sb: "Beta", sc: "Gamma" };
const titleOf = (id: string) => titles[id] ?? id;
const TAU = 0.15;

const paths: Path[] = [
  { id: "p1", seed: "sa", nodes: ["sa", "subject:s1", "bk"], weight: 0.2 },
  { id: "p2", seed: "sb", nodes: ["sb", "list:l1", "bk"], weight: 0.9 },
];
const claims: Claim[] = [
  { id: "c1", kind: "shared_subject", seed: "sa", via: "subject:s1", path: "p1", hint: "shares the subject Islands with Alpha" },
  { id: "c2", kind: "same_list", seed: "sb", via: "list:l1", path: "p2", hint: "is in the list Winter with Beta" },
];
const via = [
  { id: "subject:s1", type: "subject" as const, label: "Islands", count: 3 },
  { id: "list:l1", type: "list" as const, label: "Winter", count: 1 },
];

describe("explainer", () => {
  it("T20-A1 due seed: Because you chose A and B con la prova del cammino più pesante", () => {
    const e = templateExplanation({ seeds: [{ id: "sa", share: 0.55 }, { id: "sb", share: 0.45 }], via, claims, paths, tau: TAU }, titleOf);
    expect(e.source).toBe("template");
    expect(e.text.startsWith("Because you chose Alpha and Beta: ")).toBe(true);
    expect(e.text).toContain("is in the list Winter with Beta");
    expect(e.text).not.toContain("shares the subject Islands");
  });

  it("T20-A1 tre seed: Because you chose A, B and C", () => {
    const e = templateExplanation({ seeds: [{ id: "sa", share: 0.4 }, { id: "sb", share: 0.35 }, { id: "sc", share: 0.25 }], via, claims, paths, tau: TAU }, titleOf);
    expect(e.text.startsWith("Because you chose Alpha, Beta and Gamma: ")).toBe(true);
    expect(e.text).toContain("is in the list Winter with Beta");
  });

  it("T20-A1 un seed sotto la quota minima non compare", () => {
    const e = templateExplanation({ seeds: [{ id: "sa", share: 0.6 }, { id: "sb", share: 0.3 }, { id: "sc", share: 0.1 }], via, claims, paths, tau: TAU }, titleOf);
    expect(e.text.startsWith("Because you chose Alpha and Beta: ")).toBe(true);
    expect(e.text).not.toContain("Gamma");
  });

  it("T20-A2 libro senza affermazioni: Close to the books you chose, through X con il gruppo più attraversato", () => {
    const e = templateExplanation({ seeds: [{ id: "sa", share: 1 }], via, claims: [], paths: [], tau: TAU }, titleOf);
    expect(e.source).toBe("template");
    expect(e.text.startsWith("Close to the books you chose, through Islands")).toBe(true);
    expect(e.text).not.toContain("Winter");
  });

  it("T20-A3 nessun seed sopra la quota minima: usa il seed con la quota più alta", () => {
    const e = templateExplanation({ seeds: [{ id: "sa", share: 0.08 }, { id: "sb", share: 0.12 }, { id: "sc", share: 0.05 }], via, claims, paths, tau: TAU }, titleOf);
    expect(e.text.startsWith("Because you chose Beta: ")).toBe(true);
    expect(e.text).not.toContain("Alpha");
    expect(e.text).not.toContain("Gamma");
  });
});
