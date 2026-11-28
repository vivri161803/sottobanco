import { describe, expect, it } from "vitest";
import { CONSENT_NOTE } from "./counter";

describe("T32 dialog di consenso", () => {
  it("T32-A2 il dialog dice che le richieste passano anche al fornitore del modello", () => {
    expect(CONSENT_NOTE).toMatch(/provider/i);
  });
});
