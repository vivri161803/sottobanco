import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const SRC = new URL(".", import.meta.url).pathname;
const WEB = new URL("../", import.meta.url).pathname;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const rel = (p: string) => relative(SRC, p).split(sep).join("/");
const sources = walk(SRC).filter((p) => p.endsWith(".ts") && !p.endsWith(".test.ts"));
const MOCK_PATH = /(gallery\/(mock|session-a|history)|data\/(mock|session-a|history))(\.ts)?$/;

function importedPaths(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/import\s[^;]*?from\s*["']([^"']+)["']/gs)) out.push(m[1]);
  for (const m of text.matchAll(/import\s*["']([^"']+)["']/g)) out.push(m[1]);
  for (const m of text.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g)) out.push(m[1]);
  return out;
}

describe("T48 il prototipo senza dati finti", () => {
  it("T48-A1 i tre file dei dati finti stanno in gallery/ e non in data/", () => {
    for (const f of ["mock", "session-a", "history"]) {
      expect(existsSync(join(SRC, "gallery", `${f}.ts`))).toBe(true);
      expect(existsSync(join(SRC, "data", `${f}.ts`))).toBe(false);
    }
    expect(existsSync(join(SRC, "data", "genres.ts"))).toBe(true);
    expect(existsSync(join(SRC, "data", "imprints.ts"))).toBe(true);
  });

  it("T48-A1 solo la galleria importa i dati finti", () => {
    const offenders = sources
      .filter((p) => {
        const r = rel(p);
        return r !== "gallery.ts" && !r.startsWith("gallery/");
      })
      .filter((p) => importedPaths(readFileSync(p, "utf8")).some((i) => MOCK_PATH.test(i)))
      .map(rel);
    expect(offenders).toEqual([]);
  });

  it("T48-A2 graph-svg.ts non esiste piu e nessun sorgente lo cita", () => {
    expect(existsSync(join(SRC, "lib", "graph-svg.ts"))).toBe(false);
    const citing = sources.filter((p) => readFileSync(p, "utf8").includes("graph-svg")).map(rel);
    expect(citing).toEqual([]);
  });

  it("T48-A3 gallery.html esiste ancora", () => {
    expect(existsSync(join(WEB, "gallery.html"))).toBe(true);
  });

  it("T48-A3 gallery.ts importa i dati finti dalla sua cartella", () => {
    const paths = importedPaths(readFileSync(join(SRC, "gallery.ts"), "utf8"));
    expect(paths.some((i) => /^\.\/gallery\/(mock|session-a|history)(\.ts)?$/.test(i))).toBe(true);
    expect(paths.some((i) => /data\/(mock|session-a|history)/.test(i))).toBe(false);
  });
});
