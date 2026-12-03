import { describe, expect, it, vi } from "vitest";
import { getRunSaveStatus, judgementActionsForRun, saveWarningText, trackRunSave } from "./runSaveStatus";

describe("esito del salvataggio di un run", () => {
  it("T61-A1 una scrittura fallita segna il run come non salvato senza propagare l'errore", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await expect(trackRunSave("run-a1", async () => { throw new Error("boom"); })).resolves.toBeUndefined();
    expect(getRunSaveStatus("run-a1")).toBe("failed");
  });

  it("T61-A1 per un run non salvato compare un avviso che dice che non e' salvato, non e' nello storico e i giudizi non si registrano", () => {
    const text = saveWarningText("failed");
    expect(text).not.toBeNull();
    expect(text).toMatch(/not (been )?saved/i);
    expect(text).toMatch(/history/i);
    expect(text).toMatch(/(feedback|judg)/i);
  });

  it("T61-A2 una scrittura riuscita segna il run come salvato", async () => {
    await trackRunSave("run-a2", async () => {});
    expect(getRunSaveStatus("run-a2")).toBe("saved");
  });

  it("T61-A2 per un run salvato l'avviso non c'e'", () => {
    expect(saveWarningText("saved")).toBeNull();
  });

  it("T61-A2 per un run di cui non si sa l'esito l'avviso non c'e'", () => {
    expect(getRunSaveStatus("run-mai-visto")).toBe("unknown");
    expect(saveWarningText("unknown")).toBeNull();
  });

  it("T61-A3 per un run non salvato non c'e' nessuna azione di giudizio, qualunque sia lo stato del libro", () => {
    expect(judgementActionsForRun("failed", { liked: false, excluded: false })).toEqual([]);
    expect(judgementActionsForRun("failed", { liked: true, excluded: false })).toEqual([]);
    expect(judgementActionsForRun("failed", { liked: false, excluded: true })).toEqual([]);
  });

  it("T61-A3 per un run salvato le azioni di giudizio restano quelle di prima", () => {
    expect(judgementActionsForRun("saved", { liked: false, excluded: false })).toEqual(["like", "exclude"]);
    expect(judgementActionsForRun("saved", { liked: true, excluded: false })).toEqual(["in-library"]);
    expect(judgementActionsForRun("saved", { liked: false, excluded: true })).toEqual(["undo"]);
  });
});
