import type { CameraView, GraphHandle, mountGraph as MountGraph } from "../lib/graph-sigma";
import type { GraphState } from "../lib/graph-state";

export interface RunGraphDeps {
  mountGraph: typeof MountGraph;
  findCanvas: () => HTMLElement | null;
  onLeave: (leave: () => void) => () => void;
}

export function createRunGraph(deps: RunGraphDeps) {
  let handle: GraphHandle | null = null;
  let view: CameraView | null = null;
  let closed = false;
  const unmount = () => {
    handle?.destroy();
    handle = null;
  };
  const close = () => {
    if (closed) return;
    closed = true;
    unmount();
    stopListening();
  };
  const stopListening = deps.onLeave(close);
  return {
    show(graphState: GraphState) {
      if (handle) view = handle.view() ?? view;
      unmount();
      if (closed) return;
      const canvas = deps.findCanvas();
      if (!canvas || graphState.nodes.length === 0) return;
      handle = deps.mountGraph(canvas, { mode: "run" });
      handle.update(graphState);
      if (view) handle.restore(view);
    },
    resetView() {
      view = null;
    },
    destroy: close,
    zoom(target: HTMLElement): boolean {
      const which = target.closest<HTMLElement>("[data-zoom]")?.dataset.zoom;
      if (!which || !handle) return false;
      if (which === "in") handle.zoomIn();
      else if (which === "out") handle.zoomOut();
      else handle.reset();
      return true;
    },
  };
}
