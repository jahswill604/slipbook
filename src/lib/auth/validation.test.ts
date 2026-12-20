import { describe, expect, it } from "vitest";
import {
  normalizeEmail,
  PASSWORD_MAX_BYTES,
  PASSWORD_MIN_LENGTH,
  validateEmail,
  validateLoginPassword,
  validateNewPassword,
} from "./validation";

describe("normalizeEmail", () => {
  it("trims and lower-cases", () => {
    expect(normalizeEmail("  Owner@Shop.COM ")).toBe("owner@shop.com");
  });
  it("returns an empty string for non-strings", () => {
    expect(normalizeEmail(null)).toBe("");
    expect(normalizeEmail(42)).toBe("");
  });
});

describe("validateEmail", () => {
  it("accepts a normal address", () => {
    expect(validateEmail("owner@shop.com")).toBeUndefined();
  });
  it("rejects empty, malformed and oversized addresses", () => {
    expect(validateEmail("")).toBeDefined();
    expect(validateEmail("no-at-sign")).toBeDefined();
    expect(validateEmail("a@b")).toBeDefined();
    expect(validateEmail("a b@c.com")).toBeDefined();
    expect(validateEmail(`${"a".repeat(250)}@x.com`)).toBeDefined();
  });
});

describe("validateNewPassword", () => {
  it("accepts a password of the minimum length", () => {
    expect(validateNewPassword("a".repeat(PASSWORD_MIN_LENGTH))).toBeUndefined();
  });
  it("rejects missing, short and whitespace-only passwords", () => {
    expect(validateNewPassword(undefined)).toBeDefined();
    expect(validateNewPassword("")).toBeDefined();
    expect(validateNewPassword("short")).toBeDefined();
    expect(validateNewPassword(" ".repeat(12))).toBeDefined();
  });
  it("rejects passwords over the byte limit, counting multi-byte characters", () => {
    expect(validateNewPassword("a".repeat(PASSWORD_MAX_BYTES))).toBeUndefined();
    expect(validateNewPassword("a".repeat(PASSWORD_MAX_BYTES + 1))).toBeDefined();
    expect(validateNewPassword("é".repeat(PASSWORD_MAX_BYTES / 2 + 1))).toBeDefined();
  });
});

describe("validateLoginPassword", () => {
  it("only requires something to be entered", () => {
    expect(validateLoginPassword("x")).toBeUndefined();
    expect(validateLoginPassword("")).toBeDefined();
    expect(validateLoginPassword(null)).toBeDefined();
  });
  it("rejects absurdly long input", () => {
    expect(validateLoginPassword("a".repeat(2000))).toBeDefined();
  });
});
