import { describe, expect, it } from "vitest";
import { createAiProvider, DEFAULT_GROQ_MODEL, parseAiConfig } from "./index";

describe("parseAiConfig", () => {
  it("uses the default model and no key when unset", () => {
    expect(parseAiConfig({})).toEqual({ groqApiKey: undefined, groqModel: DEFAULT_GROQ_MODEL });
  });

  it("defaults to qwen/qwen3.8-27b", () => {
    expect(DEFAULT_GROQ_MODEL).toBe("qwen/qwen3.8-27b");
  });

  it("trims values and treats blanks as unset", () => {
    expect(parseAiConfig({ GROQ_API_KEY: "  k  ", GROQ_MODEL: " m " })).toEqual({
      groqApiKey: "k",
      groqModel: "m",
    });
    expect(parseAiConfig({ GROQ_API_KEY: "  ", GROQ_MODEL: "" })).toEqual({
      groqApiKey: undefined,
      groqModel: DEFAULT_GROQ_MODEL,
    });
  });
});

describe("createAiProvider", () => {
  it("returns not_configured without a key", () => {
    const result = createAiProvider({ groqApiKey: undefined, groqModel: DEFAULT_GROQ_MODEL });
    expect(result).toMatchObject({ ok: false, error: { code: "not_configured", retryable: false } });
  });

  it("returns a groq provider with the configured model", () => {
    const result = createAiProvider({ groqApiKey: "k", groqModel: "some/model" });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.name).toBe("groq");
      expect(result.value.model).toBe("some/model");
    }
  });
});
