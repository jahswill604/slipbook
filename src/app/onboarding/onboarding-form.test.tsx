import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ createBusinessAction: vi.fn() }));

import { OnboardingForm } from "./onboarding-form";

const categories = [
  { code: "electronics_gadgets", label: "Electronics & Gadgets" },
  { code: "other", label: "Other" },
];

const html = renderToStaticMarkup(
  <OnboardingForm categories={categories} brandName="Slipbook" />,
);

describe("OnboardingForm (first render)", () => {
  it("starts on step 1 with every business-information field labelled", () => {
    expect(html).toContain("Step 1 of 2");
    expect(html).toContain("Business information");
    for (const label of ["Business name", "Business address", "Phone number"]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("Continue");
  });

  it("offers one radio per business type, named for the action, none preselected", () => {
    expect(html.match(/type="radio"/g)).toHaveLength(categories.length);
    expect(html).toContain('name="categoryCode"');
    expect(html).toContain('value="electronics_gadgets"');
    expect(html).toContain("Electronics &amp; Gadgets");
    expect(html).not.toContain("checked");
  });

  it("hides step 2 and keeps submit disabled until a type is chosen", () => {
    expect(html).toMatch(/<div hidden="" class="flex flex-col gap-4"><fieldset/);
    expect(html).toMatch(/type="submit"[^>]*disabled/);
  });

  it("limits field lengths to what the database accepts", () => {
    expect(html).toContain('maxLength="120"');
    expect(html).toContain('maxLength="300"');
  });

  it("shows the brand name from configuration", () => {
    expect(html).toContain("Slipbook");
  });

  it("starts with no error messages", () => {
    expect(html).not.toContain('role="alert"');
  });
});
