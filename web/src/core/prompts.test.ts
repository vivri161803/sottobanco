import { describe, expect, it } from "vitest";
import { pixieExplainerMessages, type ExplainerBook } from "./prompts";

const book = (over: Partial<ExplainerBook> = {}): ExplainerBook => ({
  id: "OL9W",
  title: "A Title",
  authors: ["An Author"],
  blurb: "Short blurb",
  seeds: [{ title: "Seed One", share: 0.6 }],
  claims: [{ id: "r1c1", hint: "shares the subject sea" }],
  ...over,
});

const dataBlock = (content: string) => {
  const m = content.match(/<data>([\s\S]*)<\/data>/);
  return m ? m[1] : null;
};

describe("pixieExplainerMessages", () => {
  it("T33-A1 returns a system message and a user message", () => {
    const msgs = pixieExplainerMessages([book()]);
    expect(msgs.map((m) => m.role)).toEqual(["system", "user"]);
  });

  it("T33-A1 catalogue data sits in a single data block of the user message only", () => {
    const msgs = pixieExplainerMessages([book({ title: "Unique Title Zed" })]);
    const user = msgs[1].content;
    expect(user.match(/<data>/g)).toHaveLength(1);
    expect(user.match(/<\/data>/g)).toHaveLength(1);
    expect(dataBlock(user)).toContain("Unique Title Zed");
    expect(msgs[0].content).not.toContain("Unique Title Zed");
  });

  it("T33-A1 the system message states the response schema with rec, id, text and cited", () => {
    const sys = pixieExplainerMessages([book()])[0].content;
    for (const w of ["rec", "id", "text", "cited"]) expect(sys).toContain(w);
  });

  it("T33-A1 the data block carries title, authors, blurb, seeds and claims", () => {
    const user = pixieExplainerMessages([book()])[1].content;
    const block = dataBlock(user)!;
    for (const s of ["OL9W", "A Title", "An Author", "Short blurb", "Seed One", "r1c1", "shares the subject sea"]) {
      expect(block).toContain(s);
    }
  });

  it("T33-A1 titles are cut to 120 characters and blurbs to 300", () => {
    const user = pixieExplainerMessages([
      book({ title: "T".repeat(200), blurb: "B".repeat(500), authors: ["A".repeat(200)] }),
    ])[1].content;
    expect(user).toContain("T".repeat(120));
    expect(user).not.toContain("T".repeat(121));
    expect(user).toContain("B".repeat(300));
    expect(user).not.toContain("B".repeat(301));
    expect(user).toContain("A".repeat(120));
    expect(user).not.toContain("A".repeat(121));
  });
});
