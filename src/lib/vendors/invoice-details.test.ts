import { describe, expect, it } from "vitest";
import { createStandardDesign, validateInvoiceDesign } from "@/lib/templates/design-v2";
import {
  EMPTY_INVOICE_DETAILS,
  validateInvoiceDetails,
  toBusinessProfile,
  type InvoiceDetailsInput,
} from "./invoice-details";

function input(overrides: Partial<InvoiceDetailsInput> = {}): InvoiceDetailsInput {
  return {
    email: "shop@example.com",
    tagline: "Quality gadgets",
    extraPhones: "0805 555 0000\n0806 666 0000",
    taxId: "RC123456",
    paymentDetails: "Bank X, 0000000000",
    footerNote: "Thank you for your business",
    currency: "NGN",
    ...overrides,
  };
}

describe("validateInvoiceDetails", () => {
  it("accepts a full set of details and normalises phone numbers", () => {
    const result = validateInvoiceDetails(input());
    expect(result).toEqual({
      ok: true,
      value: {
        email: "shop@example.com",
        tagline: "Quality gadgets",
        extraPhones: ["+2348055550000", "+2348066660000"],
        taxId: "RC123456",
        paymentDetails: "Bank X, 0000000000",
        footerNote: "Thank you for your business",
        currency: "NGN",
      },
    });
  });

  it("turns blank optional fields into null and invents nothing", () => {
    const result = validateInvoiceDetails(
      input({ email: "  ", tagline: "", extraPhones: "", taxId: "", paymentDetails: "", footerNote: "", currency: "" }),
    );
    expect(result).toEqual({ ok: true, value: EMPTY_INVOICE_DETAILS });
  });

  it("separates phone numbers by line, comma or semicolon and removes duplicates", () => {
    const result = validateInvoiceDetails(
      input({ extraPhones: "0805 555 0000, 08055550000; +234 806 666 0000" }),
    );
    expect(result.ok && result.value.extraPhones).toEqual(["+2348055550000", "+2348066660000"]);
  });

  it("rejects a bad phone number, more than three numbers and a bad email", () => {
    expect(validateInvoiceDetails(input({ extraPhones: "abc" }))).toMatchObject({
      ok: false,
      errors: { extraPhones: expect.any(String) },
    });
    const four = validateInvoiceDetails(
      input({ extraPhones: "08030000001\n08030000002\n08030000003\n08030000004" }),
    );
    expect(four).toMatchObject({ ok: false, errors: { extraPhones: expect.any(String) } });
    expect(validateInvoiceDetails(input({ email: "not-an-email" }))).toMatchObject({
      ok: false,
      errors: { email: expect.any(String) },
    });
  });

  it("enforces the length limits", () => {
    const result = validateInvoiceDetails(
      input({
        tagline: "a".repeat(101),
        taxId: "a".repeat(61),
        paymentDetails: "a".repeat(301),
        footerNote: "a".repeat(301),
      }),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(Object.keys(result.errors).sort()).toEqual(["footerNote", "paymentDetails", "tagline", "taxId"]);
    }
  });

  it("accepts text at the limit", () => {
    expect(
      validateInvoiceDetails(input({ tagline: "a".repeat(100), paymentDetails: "a".repeat(300) })).ok,
    ).toBe(true);
  });

  it("rejects a currency that is not a three-letter code", () => {
    expect(validateInvoiceDetails(input({ currency: "naira" }))).toMatchObject({
      ok: false,
      errors: { currency: expect.any(String) },
    });
    const lower = validateInvoiceDetails(input({ currency: "usd" }));
    expect(lower.ok && lower.value.currency).toBe("USD");
  });
});

describe("toBusinessProfile", () => {
  const vendor = {
    name: "TecFone Gadgets",
    phone: "+2348031234567",
    address: "12 Computer Village\nIkeja, Lagos",
  };

  it("builds the profile from the vendor and the details", () => {
    const details = {
      ...EMPTY_INVOICE_DETAILS,
      email: "shop@example.com",
      tagline: "Quality gadgets",
      extraPhones: ["+2348055550000"],
    };
    expect(toBusinessProfile(vendor, details)).toEqual({
      name: "TecFone Gadgets",
      addressLines: ["12 Computer Village", "Ikeja, Lagos"],
      phones: ["+2348031234567", "+2348055550000"],
      email: "shop@example.com",
      tagline: "Quality gadgets",
    });
  });

  it("leaves out everything the vendor has not given", () => {
    const profile = toBusinessProfile({ name: "Only Name", phone: null, address: null }, EMPTY_INVOICE_DETAILS);
    expect(profile).toEqual({ name: "Only Name", addressLines: [], phones: [] });
    expect(profile).not.toHaveProperty("email");
    expect(profile).not.toHaveProperty("logo");
  });

  it("removes a main number repeated in the extra numbers", () => {
    const profile = toBusinessProfile(vendor, {
      ...EMPTY_INVOICE_DETAILS,
      extraPhones: ["+2348031234567", "+2348055550000"],
    });
    expect(profile.phones).toEqual(["+2348031234567", "+2348055550000"]);
  });

  it("produces a profile the v2 design validator accepts", () => {
    const profile = toBusinessProfile(vendor, {
      ...EMPTY_INVOICE_DETAILS,
      email: "shop@example.com",
      paymentDetails: "Bank X, 0000000000",
    });
    expect(validateInvoiceDesign(createStandardDesign(profile)).ok).toBe(true);
  });
});
