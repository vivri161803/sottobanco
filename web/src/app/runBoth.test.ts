import { describe, expect, it } from "vitest";
import { runBoth, type PendingLike } from "./runBoth";
import { buildSessionInput } from "../core/session";
import type { SessionInput } from "../types";

const input = buildSessionInput({
  mode: "seeds", seeds: ["OL1W", "OL4W"], languages: ["eng"], language_mode: "soft",
  genres: [], exclude: [], graph_version: "v",
});

function setup(pixieGate?: Promise<void>) {
  const log: string[] = [];
  const inputs: Record<string, SessionInput> = {};
  const pending = (algo: "pixie" | "tog", gate?: Promise<void>): PendingLike => ({
    id: `run_${algo}`,
    algo,
    result: (gate ?? Promise.resolve()).then(() => {
      log.push(`${algo}:done`);
      return { run: { id: `run_${algo}` } } as never;
    }),
  });
  const deps = {
    startPixie: (i: SessionInput) => { log.push("pixie:start"); inputs.pixie = i; return pending("pixie", pixieGate); },
    startTog: (i: SessionInput) => { log.push("tog:start"); inputs.tog = i; return pending("tog"); },
  };
  return { log, inputs, deps };
}

describe("runBoth", () => {
  it("T38-A3 con entrambi gira prima Pixie e ToG parte solo quando Pixie ha finito", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const { log, deps } = setup(gate);
    const out = runBoth(input, deps);
    await Promise.resolve();
    await Promise.resolve();
    expect(log).toEqual(["pixie:start"]);
    release();
    await out.tog;
    expect(log).toEqual(["pixie:start", "pixie:done", "tog:start", "tog:done"]);
  });

  it("T38-A3 Pixie e ToG ricevono gli stessi seed", async () => {
    const { inputs, deps } = setup();
    const out = runBoth(input, deps);
    await out.tog;
    expect(inputs.pixie.seeds.map((s) => s.id)).toEqual(["OL1W", "OL4W"]);
    expect(inputs.tog.seeds).toEqual(inputs.pixie.seeds);
  });

  it("T38-A3 i due run stanno nella stessa sessione", async () => {
    const { inputs, deps } = setup();
    const out = runBoth(input, deps);
    await out.tog;
    expect(inputs.pixie).toBe(input);
    expect(inputs.tog).toBe(input);
    expect(inputs.tog).toBe(inputs.pixie);
  });

  it("T38-A3 restituisce i due run lanciati", async () => {
    const { deps } = setup();
    const out = runBoth(input, deps);
    expect((await out.pixie).id).toBe("run_pixie");
    expect((await out.tog).id).toBe("run_tog");
  });
});
