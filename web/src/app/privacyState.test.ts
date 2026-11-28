import { describe, expect, it } from "vitest";
import { privacyState } from "./state";

const p = (provider: string, baseUrl = "") => privacyState({ provider, baseUrl } as never);

describe("T29 privacyState", () => {
  it("T29-A3 i provider predefiniti", () => {
    expect(p("openrouter")).toBe("remote");
    expect(p("ollama")).toBe("local-llm");
    expect(p("webllm")).toBe("local-llm");
    expect(p("none")).toBe("device");
  });

  it("T29-A3 custom endpoint locale o remoto", () => {
    expect(p("openai-compatible", "http://localhost:8080/v1")).toBe("local-llm");
    expect(p("openai-compatible", "http://127.0.0.1:8080/v1")).toBe("local-llm");
    expect(p("openai-compatible", "http://[::1]:8080/v1")).toBe("local-llm");
    expect(p("openai-compatible", "https://api.example.com/v1")).toBe("remote");
  });
});
