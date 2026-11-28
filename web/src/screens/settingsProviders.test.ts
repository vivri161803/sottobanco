import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { PROVIDERS } from "./settings";

const rows = (PROVIDERS as unknown as unknown[]).map((r) =>
  Array.isArray(r) ? { id: r[0], name: r[2] } : (r as { id: unknown; name: unknown }),
);

describe("T29-A1 impostazioni provider", () => {
  it("T29-A1 quattro provider con Custom endpoint", () => {
    expect(rows.map((r) => r.id)).toEqual(["openrouter", "ollama", "openai-compatible", "webllm"]);
    expect(rows.find((r) => r.id === "openai-compatible")?.name).toBe("Custom endpoint");
  });

  it("T29-A1 la griglia usa sb-choice--4", () => {
    const src = readFileSync(new URL("./settings.ts", import.meta.url), "utf8");
    expect(src).toContain("sb-choice--4");
  });

  it("T29-A1 il css ha 4 colonne e una colonna su schermo stretto", () => {
    const css = readFileSync(new URL("../styles/app.css", import.meta.url), "utf8");
    expect(css).toMatch(/\.sb-choice--4\s*\{[^}]*repeat\(4,/);
    const media = css.split("@media").slice(1).find((b) => /\.sb-choice--3[^{]*\{[^}]*grid-template-columns:\s*1fr/.test(b));
    expect(media).toBeDefined();
    expect(media).toMatch(/\.sb-choice--4[^{]*\{[^}]*grid-template-columns:\s*1fr/s);
  });
});
