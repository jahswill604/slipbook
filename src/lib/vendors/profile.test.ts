import { describe, expect, it } from "vitest";
import {
  ADDRESS_MAX,
  BUSINESS_NAME_MAX,
  normalisePhone,
  readText,
  validateBusinessProfile,
} from "./profile";

describe("normalisePhone", () => {
  it.each([
    ["08031234567", "+2348031234567"],
    ["0803 123 4567", "+2348031234567"],
    ["0803-123-4567", "+2348031234567"],
    ["+234 803 123 4567", "+2348031234567"],
    ["+234 (803) 123-4567", "+2348031234567"],
    ["2348031234567", "+2348031234567"],
    ["002348031234567", "+2348031234567"],
    ["+14155552671", "+14155552671"],
    ["  08031234567  ", "+2348031234567"],
  ])("reads %s as %s", (input, expected) => {
    expect(normalisePhone(input)).toBe(expected);
  });

  it("drops the national 0 typed after the country code", () => {
    expect(normalisePhone("+234 0803 123 4567")).toBe("+2348031234567");
  });

  it.each([
    "",
    "   ",
    "abc",
    "0803 123 45x7",
    "8031234567", // no 0, no country code: ambiguous, so not guessed
    "12345",
    "0803",
    "+0123456789",
    "+1234567890123456", // 16 digits
    "080-3123-4567; drop table",
  ])("rejects %j", (input) => {
    expect(normalisePhone(input)).toBeNull();
  });

  it("uses the calling code it is given", () => {
    expect(normalisePhone("07911123456", "44")).toBe("+447911123456");
  });
});

describe("validateBusinessProfile", () => {
  const valid = {
    name: "  TecFone Gadgets  ",
    address: "  12 Computer Village, Ikeja  ",
    phone: "0803 123 4567",
    categoryCode: "electronics_gadgets",
  };

  it("returns trimmed, normalised values", () => {
    expect(validateBusinessProfile(valid)).toEqual({
      ok: true,
      value: {
        name: "TecFone Gadgets",
        address: "12 Computer Village, Ikeja",
        phone: "+2348031234567",
        categoryCode: "electronics_gadgets",
      },
    });
  });

  it("reports every problem at once", () => {
    const result = validateBusinessProfile({
      name: " ",
      address: "",
      phone: "nope",
      categoryCode: "",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual([
        "address",
        "categoryCode",
        "name",
        "phone",
      ]);
    }
  });

  it("enforces the length limits the database enforces", () => {
    const tooLong = validateBusinessProfile({
      ...valid,
      name: "a".repeat(BUSINESS_NAME_MAX + 1),
      address: "a".repeat(ADDRESS_MAX + 1),
    });
    expect(tooLong.ok).toBe(false);
    const atLimit = validateBusinessProfile({
      ...valid,
      name: "a".repeat(BUSINESS_NAME_MAX),
      address: "a".repeat(ADDRESS_MAX),
    });
    expect(atLimit.ok).toBe(true);
  });

  it("counts characters like the database, not UTF-16 units", () => {
    // 120 emoji are 240 UTF-16 units but 120 characters.
    expect(
      validateBusinessProfile({ ...valid, name: "😀".repeat(BUSINESS_NAME_MAX) }).ok,
    ).toBe(true);
  });

  it.each(["Electronics", "1abc", "a b", "x", "../etc", "a".repeat(42)])(
    "rejects the malformed category code %j",
    (categoryCode) => {
      expect(validateBusinessProfile({ ...valid, categoryCode }).ok).toBe(false);
    },
  );
});

describe("readText", () => {
  it("returns text, and an empty string for missing or non-text values", () => {
    const form = new FormData();
    form.set("a", "hello");
    form.set("file", new Blob(["x"]), "x.txt");
    expect(readText(form, "a")).toBe("hello");
    expect(readText(form, "missing")).toBe("");
    expect(readText(form, "file")).toBe("");
  });
});
