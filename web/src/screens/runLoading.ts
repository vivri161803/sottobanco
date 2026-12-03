export const LOADING_VIDEO_PATH = "media/loading.mp4";

export type LoadingState = "running" | "failed";

export interface LoadingAreaOptions {
  state: LoadingState;
  reducedMotion: boolean;
  base: string;
}

function escapeAttr(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function videoSrc(base: string): string {
  const prefix = base.endsWith("/") ? base : `${base}/`;
  return escapeAttr(`${prefix}${LOADING_VIDEO_PATH}`);
}

export function loadingAreaHTML({ state, reducedMotion, base }: LoadingAreaOptions): string {
  if (state !== "running") return "";
  const src = videoSrc(base);
  if (reducedMotion) {
    return `<video class="sb-graph__video" src="${src}" muted playsinline preload="auto" aria-hidden="true"></video>`;
  }
  return `<video class="sb-graph__video" src="${src}" autoplay muted loop playsinline aria-hidden="true"></video>`;
}

export function showsLoading(run: { done: boolean }): boolean {
  return !run.done;
}
