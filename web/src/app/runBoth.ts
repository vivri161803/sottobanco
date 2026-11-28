import type { RunResult, SessionInput } from "../types";

export interface PendingLike {
  id: string;
  algo: "pixie" | "tog";
  result: Promise<RunResult>;
}

export function runBoth<P extends PendingLike = PendingLike>(
  input: SessionInput,
  deps: { startPixie(input: SessionInput): P; startTog(input: SessionInput): P | PromiseLike<P> },
): { pixie: Promise<P>; tog: Promise<P> } {
  const pixieRun = deps.startPixie(input);
  const pixie = Promise.resolve(pixieRun);
  const tog = pixieRun.result.then(
    () => deps.startTog(input),
    () => deps.startTog(input),
  );
  return { pixie, tog };
}
