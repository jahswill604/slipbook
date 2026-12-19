import { describe, expect, it } from "vitest";
import { safeNextPath } from "./redirect";

describe("safeNextPath", () => {
  it("keeps same-site paths, queries and hashes", () => {
    expect(safeNextPath("/receipts")).toBe("/receipts");
    expect(safeNextPath("/receipts?page=2#top")).toBe("/receipts?page=2#top");
  });

  it("falls back for missing or non-string values", () => {
    expect(safeNextPath(undefined)).toBe("/");
    expect(safeNextPath(null)).toBe("/");
    expect(safeNextPath(5)).toBe("/");
  });

  it("rejects absolute and protocol-relative URLs", () => {
    expect(safeNextPath("https://evil.example")).toBe("/");
    expect(safeNextPath("//evil.example")).toBe("/");
    expect(safeNextPath("/\\evil.example")).toBe("/");
    expect(safeNextPath("javascript:alert(1)")).toBe("/");
  });

  it("rejects control characters", () => {
    expect(safeNextPath("/ok\n//evil.example")).toBe("/");
    expect(safeNextPath("/\t/evil.example")).toBe("/");
  });

  it("uses the supplied fallback", () => {
    expect(safeNextPath("//evil.example", "/dashboard")).toBe("/dashboard");
  });
});
