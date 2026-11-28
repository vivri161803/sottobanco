import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const css = readFileSync(here("./base.css"), "utf8");
const tokens = readFileSync(here("./tokens.css"), "utf8");
const html = readFileSync(here("../../index.html"), "utf8");
const fontsDir = here("../../public/fonts/");

const faces = [...css.matchAll(/@font-face\s*{([^}]*)}/g)].map((m) => {
  const body = m[1] ?? "";
  return {
    family: /font-family:\s*["']?([^;"']+)["']?\s*;/.exec(body)?.[1]?.trim() ?? "",
    style: /font-style:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? "normal",
    weight: /font-weight:\s*([^;]+);/.exec(body)?.[1]?.trim() ?? "",
    url: /url\(\s*["']?([^)"']+)["']?\s*\)/.exec(body)?.[1] ?? "",
  };
});

const expected = [
  { family: "Newsreader", style: "normal", file: "newsreader-roman.woff2" },
  { family: "Newsreader", style: "italic", file: "newsreader-italic.woff2" },
  { family: "IBM Plex Sans", style: "normal", weight: "400", file: "ibm-plex-sans-400.woff2" },
  { family: "IBM Plex Sans", style: "normal", weight: "500", file: "ibm-plex-sans-500.woff2" },
  { family: "IBM Plex Sans", style: "normal", weight: "600", file: "ibm-plex-sans-600.woff2" },
  { family: "IBM Plex Mono", style: "normal", weight: "400", file: "ibm-plex-mono-400.woff2" },
  { family: "IBM Plex Mono", style: "normal", weight: "500", file: "ibm-plex-mono-500.woff2" },
];

describe("local fonts", () => {
  it("T25-A3 base.css does not reference Google Fonts", () => {
    expect(css).not.toContain("fonts.googleapis.com");
    expect(css).not.toContain("fonts.gstatic.com");
  });

  it("T25-A3 index.html does not reference Google Fonts", () => {
    expect(html).not.toContain("fonts.googleapis.com");
    expect(html).not.toContain("fonts.gstatic.com");
  });

  for (const e of expected) {
    it(`T25-A3 ${e.family} ${e.style} ${e.weight ?? "variable"} is declared and the file exists`, () => {
      const face = faces.find(
        (f) => f.family === e.family && f.style === e.style && (e.weight === undefined || f.weight.split(/\s+/).includes(e.weight)),
      );
      expect(face).toBeDefined();
      expect(face?.url.endsWith(`/fonts/${e.file}`)).toBe(true);
      expect(existsSync(fontsDir + e.file)).toBe(true);
    });
  }

  it("T25-A3 the licence file is shipped", () => {
    expect(existsSync(fontsDir + "OFL.txt")).toBe(true);
  });

  it("T25-A3 the families in tokens.css are the declared ones", () => {
    const used = [...tokens.matchAll(/--font-(?:serif|sans|mono):\s*"([^"]+)"/g)].map((m) => m[1]);
    expect(used.length).toBe(3);
    const declared = new Set(faces.map((f) => f.family));
    for (const family of used) expect(declared.has(family ?? "")).toBe(true);
  });
});
