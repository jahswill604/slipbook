import { describe, expect, it } from "vitest";
import { DOCUMENT_LABEL, getBrand } from "./brand";

describe("getBrand", () => {
  it("returns defaults when no env is set", () => {
    expect(getBrand({})).toEqual({
      name: "Slipbook",
      tagline: "AI invoice digitisation for businesses",
    });
  });

  it("uses env overrides", () => {
    const brand = getBrand({
      NEXT_PUBLIC_BRAND_NAME: "Acme",
      NEXT_PUBLIC_BRAND_TAGLINE: "Invoices, sorted",
    });
    expect(brand).toEqual({ name: "Acme", tagline: "Invoices, sorted" });
  });

  it("ignores blank overrides", () => {
    expect(getBrand({ NEXT_PUBLIC_BRAND_NAME: "   " }).name).toBe("Slipbook");
  });
});

describe("DOCUMENT_LABEL", () => {
  it("names the vendor's documents as invoices", () => {
    expect(DOCUMENT_LABEL).toEqual({ singular: "invoice", plural: "invoices" });
  });
});
