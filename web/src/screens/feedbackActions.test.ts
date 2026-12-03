import { describe, expect, it } from "vitest";
import { feedbackActions } from "./feedbackActions";

describe("azioni di giudizio di un consiglio", () => {
  it("T57-A1 dopo un mi piace il consiglio mostra il libro in libreria e non offre Not for me", () => {
    const actions = feedbackActions({ liked: true, excluded: false });
    expect(actions).toContain("in-library");
    expect(actions).not.toContain("exclude");
    expect(actions).not.toContain("like");
    expect(actions).not.toContain("undo");
  });

  it("T57-A2 dopo un Not for me il consiglio offre Undo", () => {
    const actions = feedbackActions({ liked: false, excluded: true });
    expect(actions).toEqual(["undo"]);
  });

  it("T57-A2 dopo l'annullamento il consiglio mostra di nuovo I like it e Not for me", () => {
    expect(feedbackActions({ liked: false, excluded: false })).toEqual(["like", "exclude"]);
  });

  it("T57-A3 premuto di nuovo Not for me il consiglio torna ad offrire solo Undo", () => {
    expect(feedbackActions({ liked: false, excluded: true })).toEqual(["undo"]);
  });
});
