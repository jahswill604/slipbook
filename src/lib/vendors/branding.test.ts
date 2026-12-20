import { describe, expect, it } from "vitest";
import { EMAIL_MAX, TAGLINE_MAX, validateBranding } from "./branding";

const blank = { email: "", tagline: "", whatsappPhone: "" };

describe("validateBranding", () => {
  it("accepts nothing at all: every field is optional", () => {
    expect(validateBranding(blank)).toEqual({
      ok: true,
      value: { email: null, tagline: null, whatsappPhone: null },
    });
  });

  it("tidies and normalises what was typed", () => {
    const result = validateBranding({
      email: "  Sales@TecFone.NG ",
      tagline: "  Genuine   phones,\nfair prices ",
      whatsappPhone: "0803 123 4567",
    });
    expect(result).toEqual({
      ok: true,
      value: {
        email: "sales@tecfone.ng",
        tagline: "Genuine phones, fair prices",
        whatsappPhone: "+2348031234567",
      },
    });
  });

  it.each(["not-an-email", "a b@c.co", "@c.co", "a@b", "a@@b.co"])(
    "rejects the email %j",
    (email) => {
      const result = validateBranding({ ...blank, email });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.errors.email).toBeDefined();
    },
  );

  it("rejects an email longer than the limit", () => {
    const email = `${"a".repeat(EMAIL_MAX)}@x.co`;
    const result = validateBranding({ ...blank, email });
    expect(result.ok).toBe(false);
  });

  it("accepts a tagline at the limit and rejects one over it", () => {
    expect(validateBranding({ ...blank, tagline: "x".repeat(TAGLINE_MAX) }).ok).toBe(true);
    const over = validateBranding({ ...blank, tagline: "x".repeat(TAGLINE_MAX + 1) });
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.errors.tagline).toBeDefined();
  });

  it("counts a tagline in characters, not UTF-16 units", () => {
    // 120 emoji are 240 UTF-16 units but 120 characters, which the database allows.
    expect(validateBranding({ ...blank, tagline: "😀".repeat(TAGLINE_MAX) }).ok).toBe(true);
  });

  it("treats a tagline of only spaces and line breaks as empty", () => {
    expect(validateBranding({ ...blank, tagline: " \n\t " })).toEqual({
      ok: true,
      value: { email: null, tagline: null, whatsappPhone: null },
    });
  });

  it.each(["12345", "call me", "+0123456789"])("rejects the WhatsApp number %j", (whatsappPhone) => {
    const result = validateBranding({ ...blank, whatsappPhone });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.whatsappPhone).toBeDefined();
  });

  it("reports every problem at once", () => {
    const result = validateBranding({
      email: "nope",
      tagline: "x".repeat(TAGLINE_MAX + 1),
      whatsappPhone: "abc",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(["email", "tagline", "whatsappPhone"]);
  });
});
