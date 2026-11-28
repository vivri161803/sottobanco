import { describe, expect, it } from "vitest";
import { LANGS, langLabel, langName, languageOptions } from "./genres";

describe("languages", () => {
  it("T16-A3 LANGS lists the five languages in order", () => {
    expect(LANGS).toEqual([
      { code: "eng", name: "English" },
      { code: "ita", name: "Italian" },
      { code: "fre", name: "French" },
      { code: "ger", name: "German" },
      { code: "spa", name: "Spanish" },
    ]);
  });

  it("T16-A3 languageOptions shows the five languages with their names", () => {
    const opts = languageOptions([]);
    expect(opts.map((o) => o.label)).toEqual(["English", "Italian", "French", "German", "Spanish"]);
    expect(opts.map((o) => o.code)).toEqual(["eng", "ita", "fre", "ger", "spa"]);
    expect(opts.every((o) => !o.on)).toBe(true);
  });

  it("T16-A3 languageOptions marks the selected languages", () => {
    const opts = languageOptions(["ita"]);
    expect(opts.filter((o) => o.on).map((o) => o.code)).toEqual(["ita"]);
  });

  it("T16-A3 a language outside the list is shown with the uppercase code", () => {
    const opts = languageOptions(["eng", "lat"]);
    expect(opts).toHaveLength(6);
    expect(opts[5]).toEqual({ code: "lat", label: "LAT", on: true });
    expect(opts[0]).toEqual({ code: "eng", label: "English", on: true });
  });

  it("T16-A3 langName and langLabel", () => {
    expect(langName("ita")).toBe("Italian");
    expect(langName("lat")).toBe("LAT");
    expect(langLabel("ita")).toBe("IT");
    expect(langLabel("eng")).toBe("EN");
    expect(langLabel("fre")).toBe("FR");
    expect(langLabel("ger")).toBe("DE");
    expect(langLabel("spa")).toBe("ES");
    expect(langLabel("lat")).toBe("LAT");
  });
});
