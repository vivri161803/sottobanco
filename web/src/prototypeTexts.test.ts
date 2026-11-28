import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const srcDir = fileURLToPath(new URL("./", import.meta.url));
const webDir = fileURLToPath(new URL("../", import.meta.url));
const excluded = new Set(["src/gallery.ts", "gallery.html", "src/screens/states.ts"]);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return walk(path);
    return /\.(ts|css|html)$/.test(name) && !name.endsWith(".test.ts") ? [path] : [];
  });
}

describe("prototype texts", () => {
  it("T25-A1 no invented catalogue text remains outside gallery and states", () => {
    const files = [...walk(srcDir), join(webDir, "index.html")].filter(
      (f) => !excluded.has(relative(webDir, f).split("\\").join("/")),
    );
    const banned = ["ol-2025-2026-v1", "41,206", "38 MB", "68,930", "312,447", "last two years"];
    const hits: string[] = [];
    for (const file of files) {
      const text = readFileSync(file, "utf8").toLowerCase();
      for (const word of banned) if (text.includes(word.toLowerCase())) hits.push(`${relative(webDir, file)}: ${word}`);
    }
    expect(hits).toEqual([]);
  });
});
