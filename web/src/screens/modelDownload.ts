import type { DownloadProgress } from "../core/encoder";

const LABEL = "Downloading the language model";

const megabytes = (bytes: number) => Math.max(1, Math.round(bytes / 1_000_000));

export function modelDownloadVisible(progress: DownloadProgress | null): progress is DownloadProgress {
  return progress !== null && progress.loaded < progress.total;
}

export function modelDownloadPercent(progress: DownloadProgress): number {
  return Math.min(100, Math.max(0, Math.round((progress.loaded / progress.total) * 100)));
}

export function modelDownloadHTML(progress: DownloadProgress): string {
  const pct = modelDownloadPercent(progress);
  const status = `${megabytes(progress.loaded)} of ${megabytes(progress.total)} MB`;
  return `<div class="g-col" role="status" aria-live="polite">
    <ol class="sb-phases"><li class="sb-phase" data-state="active"><span class="sb-phase__dot" aria-hidden="true"></span>
      <span class="sb-phase__body"><span class="sb-phase__label">${LABEL}</span><span class="sb-phase__track" role="progressbar" aria-label="${LABEL}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></span></span>
      <span class="sb-phase__status">${status}</span></li></ol>
    <p class="t-small t-faint">The first search by mood downloads the model that reads your sentence. It happens once: after that the search starts right away, even offline.</p>
  </div>`;
}
