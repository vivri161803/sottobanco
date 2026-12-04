import { afterEach, describe, expect, it, vi } from "vitest";
import { isSupportedBrowser } from "./welcome";

const CHROME_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("T51 caratterizzazione del controllo del browser", () => {
  it("Chrome con userAgentData è supportato", () => {
    vi.stubGlobal("navigator", { userAgent: CHROME_UA, userAgentData: { brands: [{ brand: "Google Chrome" }, { brand: "Chromium" }] } });
    expect(isSupportedBrowser()).toBe(true);
  });

  it("Chrome riconosciuto solo dallo user agent è supportato", () => {
    vi.stubGlobal("navigator", { userAgent: CHROME_UA });
    expect(isSupportedBrowser()).toBe(true);
  });
});
