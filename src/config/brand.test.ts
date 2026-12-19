import { describe, expect, it } from "vitest";
import { getBrand } from "./brand";

describe("getBrand", () => {
  it("returns defaults when no env is set", () => {
    expect(getBrand({})).toEqual({
      name: "Slipbook",
      tagline: "AI receipt digitisation for businesses",
    });
  });

  it("uses env overrides", () => {
    const brand = getBrand({
      NEXT_PUBLIC_BRAND_NAME: "Acme",
      NEXT_PUBLIC_BRAND_TAGLINE: "Receipts, sorted",
    });
    expect(brand).toEqual({ name: "Acme", tagline: "Receipts, sorted" });
  });

  it("ignores blank overrides", () => {
    expect(getBrand({ NEXT_PUBLIC_BRAND_NAME: "   " }).name).toBe("Slipbook");
  });
});
