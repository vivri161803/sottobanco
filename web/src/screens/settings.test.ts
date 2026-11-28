import { describe, expect, it } from "vitest";
import { persistenceText } from "./settings";

describe("settings", () => {
  it("T12-A4 says when Chrome keeps the data", () => {
    expect(persistenceText(true)).toBe("Chrome keeps Sottobanco's data on this device, even when space runs low.");
  });

  it("T12-A4 says when Chrome has not made storage persistent", () => {
    expect(persistenceText(false)).toBe("Chrome has not made storage persistent: it may clear Sottobanco's data if the disk fills up.");
  });

  it("T12-A4 says it is checking while unknown", () => {
    expect(persistenceText(null)).toBe("Checking whether Chrome keeps Sottobanco's data…");
  });
});
