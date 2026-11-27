import { describe, expect, it, vi } from "vitest";
import type { Claim, Path } from "../types";

vi.mock("../core/labels", () => {
  const titles: Record<string, string> = { w1: "First Book", w2: "Second Book", w3: "Third Book" };
  const bridges: Record<string, string> = { "subject:s1": "Islands", "list:l1": "Winter reads" };
  return {
    bookView: (key: string) => ({ id: key, title: titles[key] ?? key, authors: [], year: 0, genre: "other", languages: [], blurb: "" }),
    bridgeLabel: (key: string) => bridges[key] ?? key,
  };
});

import { claimPathHTML } from "./explain";

const path: Path = { id: "p1", seed: "w1", nodes: ["w1", "subject:s1", "w2", "list:l1", "w3"], weight: 1 };
const claim: Claim = { id: "c1", kind: "indirect", seed: "w1", via: "list:l1", path: "p1", hint: "connected to First Book through Second Book" };

describe("explain", () => {
  it("T20-A4 cammino libro-subject-libro-lista-libro: cinque nodi in ordine con has subject e in list", () => {
    const html = claimPathHTML(claim, path);
    const order = ["First Book", "has subject", "Islands", "Second Book", "in list", "Winter reads", "Third Book"].map((s) => html.indexOf(s));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(html).not.toContain("written by");
  });
});
