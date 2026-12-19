import { describe, expect, it } from "vitest";
import { EnvError, parseServerEnv } from "./env";

describe("parseServerEnv", () => {
  it("defaults to development with debug logging", () => {
    expect(parseServerEnv({})).toEqual({
      appEnv: "development",
      logLevel: "debug",
    });
  });

  it("defaults to production with info logging when NODE_ENV=production", () => {
    expect(parseServerEnv({ NODE_ENV: "production" })).toEqual({
      appEnv: "production",
      logLevel: "info",
    });
  });

  it("accepts explicit valid values", () => {
    expect(parseServerEnv({ APP_ENV: "preview", LOG_LEVEL: "warn" })).toEqual({
      appEnv: "preview",
      logLevel: "warn",
    });
  });

  it("treats blank values as unset", () => {
    expect(parseServerEnv({ LOG_LEVEL: "  " }).logLevel).toBe("debug");
  });

  it("reports every invalid value at once", () => {
    try {
      parseServerEnv({ APP_ENV: "staging", LOG_LEVEL: "verbose" });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EnvError);
      const problems = (error as EnvError).problems;
      expect(problems).toHaveLength(2);
      expect(problems.join(" ")).toContain("APP_ENV");
      expect(problems.join(" ")).toContain("LOG_LEVEL");
    }
  });

  it("does not echo the invalid value back", () => {
    expect(() => parseServerEnv({ LOG_LEVEL: "s3cret-value" })).toThrow(
      /LOG_LEVEL must be one of/,
    );
    try {
      parseServerEnv({ LOG_LEVEL: "s3cret-value" });
    } catch (error) {
      expect((error as Error).message).not.toContain("s3cret-value");
    }
  });
});
