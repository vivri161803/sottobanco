import { readFileSync, existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isSupportedBrowser } from "../screens/welcome";
import { routeFor } from "./startRoute";

const REPO = resolve(__dirname, "../../..");
const WORKFLOW = resolve(REPO, ".github/workflows/pages.yml");
const DATA = resolve(REPO, "web/public/data");

afterEach(() => {
  vi.unstubAllGlobals();
});

function workflow(): string {
  return readFileSync(WORKFLOW, "utf8");
}

describe("T51-A1 deploy su GitHub Pages", () => {
  it("T51-A1 il workflow esiste e parte da push sul ramo main", () => {
    expect(existsSync(WORKFLOW)).toBe(true);
    const w = workflow();
    expect(w).toMatch(/^on:/m);
    expect(w).toMatch(/push:\s*\n\s+branches:\s*(\[\s*"?main"?\s*\]|\n\s+-\s*"?main"?)/);
  });

  it("T51-A1 il workflow ha i permessi pages e id-token in scrittura", () => {
    const w = workflow();
    expect(w).toMatch(/pages:\s*write/);
    expect(w).toMatch(/id-token:\s*write/);
  });

  it("T51-A1 il workflow installa Node e lancia npm ci e npm run build nella cartella web", () => {
    const w = workflow();
    expect(w).toMatch(/actions\/setup-node@/);
    expect(w).toMatch(/npm ci/);
    expect(w).toMatch(/npm run build/);
    expect(w).toMatch(/working-directory:\s*\.?\/?web\b/);
  });

  it("T51-A1 il workflow imposta VITE_BASE al nome del repo", () => {
    expect(workflow()).toMatch(/VITE_BASE:\s*["']?\/\$\{\{\s*github\.event\.repository\.name\s*\}\}\/["']?/);
  });

  it("T51-A1 il workflow carica web/dist e pubblica con deploy-pages", () => {
    const w = workflow();
    expect(w).toMatch(/actions\/upload-pages-artifact@/);
    expect(w).toMatch(/path:\s*["']?\.?\/?web\/dist\/?["']?/);
    expect(w).toMatch(/actions\/deploy-pages@/);
  });

  it("T51-A1 non esiste web/vercel.json", () => {
    expect(existsSync(resolve(REPO, "web/vercel.json"))).toBe(false);
  });

  it("T51-A1 i file del catalogo elencati in current.json esistono e stanno sotto i 100 MB", () => {
    const current = JSON.parse(readFileSync(resolve(DATA, "current.json"), "utf8")) as { version: string };
    const dir = resolve(DATA, current.version);
    const snapshot = resolve(dir, "snapshot.json.gz");
    expect(existsSync(snapshot)).toBe(true);
    expect(statSync(snapshot).size).toBeLessThan(100 * 1024 * 1024);
    expect(statSync(snapshot).size).toBeGreaterThan(0);
  });
});

describe("T51-A3 browser non supportato", () => {
  it("T51-A3 con browser non supportato ogni hash porta a unsupported", () => {
    const opts = { supported: false, onboarded: true };
    for (const h of ["", "#/new", "#/run/3", "#/welcome", "#/", "#/library"]) {
      expect(routeFor(h, opts)).toBe("#/unsupported");
    }
    expect(routeFor("", { supported: false, onboarded: false })).toBe("#/unsupported");
  });

  it("T51-A3 con browser non supportato #/unsupported resta dov'è", () => {
    expect(routeFor("#/unsupported", { supported: false, onboarded: false })).toBeNull();
    expect(routeFor("#/unsupported", { supported: false, onboarded: true })).toBeNull();
  });

  it("T51-A3 con browser supportato l'hash vuoto porta a new o welcome", () => {
    expect(routeFor("", { supported: true, onboarded: true })).toBe("#/new");
    expect(routeFor("", { supported: true, onboarded: false })).toBe("#/welcome");
  });

  it("T51-A3 con browser supportato un hash non vuoto non viene reindirizzato", () => {
    expect(routeFor("#/run/3", { supported: true, onboarded: true })).toBeNull();
    expect(routeFor("#/new", { supported: true, onboarded: false })).toBeNull();
  });

  it("T51-A3 Firefox senza userAgentData non è supportato", () => {
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0" });
    expect(isSupportedBrowser()).toBe(false);
  });

  it("T51-A3 Safari su macOS senza userAgentData non è supportato", () => {
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Safari/605.1.15" });
    expect(isSupportedBrowser()).toBe(false);
  });

  it("T51-A3 Safari su iOS senza userAgentData non è supportato", () => {
    vi.stubGlobal("navigator", { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.2 Mobile/15E148 Safari/604.1" });
    expect(isSupportedBrowser()).toBe(false);
  });
});
