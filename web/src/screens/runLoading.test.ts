import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { LOADING_VIDEO_PATH, loadingAreaHTML, showsLoading } from "./runLoading";

function videos(html: string): string[] {
  return html.match(/<video\b[^>]*>/gi) ?? [];
}

function hasAttr(tag: string, name: string): boolean {
  return new RegExp(`\\s${name}(\\s|=|/|>)`, "i").test(tag);
}

function attr(tag: string, name: string): string | null {
  const m = tag.match(new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`, "i"));
  return m ? m[1] : null;
}

describe("T55 animazione di caricamento", () => {
  it("T55-A1 un solo video in corso con autoplay, muted, loop, playsinline e senza controls", () => {
    const v = videos(loadingAreaHTML({ state: "running", reducedMotion: false, base: "/" }));
    expect(v).toHaveLength(1);
    for (const a of ["autoplay", "muted", "loop", "playsinline"]) expect(hasAttr(v[0], a)).toBe(true);
    expect(hasAttr(v[0], "controls")).toBe(false);
    expect(attr(v[0], "aria-hidden")).toBe("true");
  });

  it("T55-A1 il src con base / punta al file locale senza http", () => {
    const html = loadingAreaHTML({ state: "running", reducedMotion: false, base: "/" });
    expect(LOADING_VIDEO_PATH).toBe("media/loading.mp4");
    expect(attr(videos(html)[0], "src")).toBe("/media/loading.mp4");
    expect(html).not.toMatch(/https?:\/\//i);
  });

  it("T55-A1 il src con base /sottobanco/ rispetta la base", () => {
    const html = loadingAreaHTML({ state: "running", reducedMotion: false, base: "/sottobanco/" });
    expect(attr(videos(html)[0], "src")).toBe("/sottobanco/media/loading.mp4");
    expect(html).not.toMatch(/https?:\/\//i);
  });

  it("T55-A1 il file del video esiste nel repo e non e vuoto", () => {
    const p = resolve(__dirname, "../../public/media/loading.mp4");
    expect(existsSync(p)).toBe(true);
    expect(statSync(p).size).toBeGreaterThan(0);
  });

  it("T55-A2 con run fallito non c'e nessun video", () => {
    expect(videos(loadingAreaHTML({ state: "failed", reducedMotion: false, base: "/" }))).toHaveLength(0);
    expect(videos(loadingAreaHTML({ state: "failed", reducedMotion: true, base: "/" }))).toHaveLength(0);
  });

  it("T55-A2 a run finito il caricamento non e piu mostrato", () => {
    expect(showsLoading({ done: true })).toBe(false);
  });

  it("T55-A2 a run in corso il caricamento e mostrato", () => {
    expect(showsLoading({ done: false })).toBe(true);
  });

  it("T55-A3 con entrambi Pixie finito non mostra il video e ToG in corso si", () => {
    const pixie = { done: true };
    const tog = { done: false };
    expect(showsLoading(pixie)).toBe(false);
    expect(showsLoading(tog)).toBe(true);
  });

  it("T55-A4 con riduzione del movimento il video resta fermo: niente autoplay, loop, controls", () => {
    const v = videos(loadingAreaHTML({ state: "running", reducedMotion: true, base: "/" }));
    expect(v).toHaveLength(1);
    expect(hasAttr(v[0], "autoplay")).toBe(false);
    expect(hasAttr(v[0], "loop")).toBe(false);
    expect(hasAttr(v[0], "controls")).toBe(false);
    expect(hasAttr(v[0], "muted")).toBe(true);
    expect(hasAttr(v[0], "playsinline")).toBe(true);
  });

  it("T55-A4 con riduzione del movimento il primo fotogramma viene caricato dallo stesso src", () => {
    const v = videos(loadingAreaHTML({ state: "running", reducedMotion: true, base: "/sottobanco/" }));
    expect(attr(v[0], "src")).toBe("/sottobanco/media/loading.mp4");
    const preload = attr(v[0], "preload");
    expect(preload).not.toBeNull();
    expect(preload).not.toBe("none");
  });
});
