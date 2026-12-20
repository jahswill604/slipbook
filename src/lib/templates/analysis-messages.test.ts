import { describe, expect, it } from "vitest";
import type { AnalysisFailureCode } from "./analysis";
import {
  failureMessage,
  isAnalysisFailureCode,
  isRetryableFailure,
} from "./analysis-messages";

const CODES: AnalysisFailureCode[] = [
  "not_configured",
  "unsupported_type",
  "rate_limited",
  "provider_unavailable",
  "provider_error",
  "invalid_output",
  "timeout",
  "image_unavailable",
];

describe("failureMessage", () => {
  it.each(CODES)("has plain wording for %s", (code) => {
    const message = failureMessage(code);
    expect(message.length).toBeGreaterThan(20);
    // Never show the stored code or provider names to the vendor.
    expect(message).not.toContain(code);
    expect(message).not.toMatch(/groq|http|api/i);
    expect(message).toMatch(/standard layout/i);
  });
});

describe("isAnalysisFailureCode", () => {
  it.each(CODES)("accepts %s", (code) => {
    expect(isAnalysisFailureCode(code)).toBe(true);
  });

  it.each([["nope"], [""], [null], [undefined], [42], ["toString"], ["__proto__"]])(
    "rejects %j",
    (value) => {
      expect(isAnalysisFailureCode(value)).toBe(false);
    },
  );
});

describe("isRetryableFailure", () => {
  it("does not offer a retry when nothing can change", () => {
    expect(isRetryableFailure("not_configured")).toBe(false);
    expect(isRetryableFailure("unsupported_type")).toBe(false);
  });

  it.each(["rate_limited", "provider_unavailable", "provider_error", "invalid_output", "timeout", "image_unavailable"] as const)(
    "offers a retry for %s",
    (code) => {
      expect(isRetryableFailure(code)).toBe(true);
    },
  );
});
