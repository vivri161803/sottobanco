import type { RunResult, ToGStep } from "../types";
import { bridgeType } from "./snapshot";

export type TogStepView = ToGStep & {
  frontier: string[];
  bridges: string[];
  books: string[];
  pending?: boolean;
};

export interface TogStepsTracker {
  event(ev: unknown): void;
  query(cypher: string): void;
  steps(): ToGStep[];
  views(): TogStepView[];
}

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((x): x is string => typeof x === "string") : [];
}

function cloneView(v: TogStepView, pending?: boolean): TogStepView {
  const copy: TogStepView = {
    i: v.i,
    cypher: [...v.cypher],
    chosen: [...v.chosen],
    pruned: [...v.pruned],
    frontier: [...v.frontier],
    bridges: [...v.bridges],
    books: [...v.books],
  };
  if (pending) copy.pending = true;
  return copy;
}

export function createTogSteps(): TogStepsTracker {
  const closed: TogStepView[] = [];
  let open: TogStepView | null = null;

  return {
    event(ev: unknown) {
      if (typeof ev !== "object" || ev === null) return;
      const rec = ev as Record<string, unknown>;
      if (rec.kind === "frontier") {
        if (open) closed.push(open);
        const hop = typeof rec.hop === "number" ? rec.hop : closed.length + 1;
        open = {
          i: hop,
          cypher: [],
          chosen: [],
          pruned: [],
          frontier: stringList(rec.keys),
          bridges: [],
          books: [],
        };
      } else if (rec.kind === "prune") {
        const hop = typeof rec.hop === "number" ? rec.hop : (open?.i ?? closed.length + 1);
        const bridges = stringList(rec.bridges);
        const books = stringList(rec.books);
        const pruned = stringList(rec.pruned);
        const step: TogStepView = open ?? {
          i: hop,
          cypher: [],
          chosen: [],
          pruned: [],
          frontier: [],
          bridges: [],
          books: [],
        };
        step.bridges = bridges;
        step.books = books;
        step.chosen = [...bridges, ...books];
        step.pruned = pruned;
        closed.push(step);
        open = null;
      }
    },
    query(cypher: string) {
      if (open) open.cypher.push(cypher);
    },
    steps(): ToGStep[] {
      return closed.map(({ i, cypher, chosen, pruned }) => ({
        i,
        cypher: [...cypher],
        chosen: [...chosen],
        pruned: [...pruned],
      }));
    },
    views(): TogStepView[] {
      const list = closed.map((v) => cloneView(v));
      if (open) list.push(cloneView(open, true));
      return list;
    },
  };
}

export function savedStepViews(result: RunResult): TogStepView[] {
  if (result.trace.kind !== "tog") return [];
  let prevFrontier = result.profile.seeds.map((s) => s.id);
  return result.trace.steps.map((st) => {
    const bridges = st.chosen.filter((k) => bridgeType(k) !== null);
    const books = st.chosen.filter((k) => !bridgeType(k));
    const view: TogStepView = { ...st, frontier: prevFrontier, bridges, books };
    if (books.length > 0) prevFrontier = books;
    return view;
  });
}
