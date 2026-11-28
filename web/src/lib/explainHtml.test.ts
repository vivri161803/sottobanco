import { describe, expect, it } from "vitest";
import { explanationHTML } from "./explain";

describe("explanationHTML with LLM text", () => {
  it("T33-A3 HTML markup appears as plain text", () => {
    const html = explanationHTML("<img src=x onerror=alert(1)> Good [c1].", null);
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;img");
  });

  it("T33-A3 citations stay clickable", () => {
    const html = explanationHTML("<img src=x onerror=alert(1)> Good [c1].", null);
    expect(html).toContain('data-claim="c1"');
    expect(html).toContain("<button");
  });

  it("T33-A3 script tags are neutralised", () => {
    const html = explanationHTML("<script>alert(1)</script> Fine [c2].", null);
    expect(html).not.toContain("<script");
    expect(html).toContain('data-claim="c2"');
  });
});
