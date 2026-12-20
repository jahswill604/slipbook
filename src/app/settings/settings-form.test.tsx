import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("./actions", () => ({ updateBusinessProfileAction: vi.fn() }));

import { SettingsForm } from "./settings-form";

const categories = [
  { code: "electronics_gadgets", label: "Electronics & Gadgets" },
  { code: "general_retail", label: "General Retail" },
];

const initial = {
  name: "TecFone Gadgets",
  categoryCode: "general_retail",
  phone: "+2348031234567",
  address: "12 Computer Village, Ikeja",
};

const owner = renderToStaticMarkup(
  <SettingsForm initial={initial} categories={categories} canEdit />,
);
const staff = renderToStaticMarkup(
  <SettingsForm initial={initial} categories={categories} canEdit={false} />,
);

describe("SettingsForm for an owner", () => {
  it("shows every profile field labelled and filled with the stored value", () => {
    for (const label of ["Business name", "Business category", "Phone number", "Business address"]) {
      expect(owner).toContain(label);
    }
    expect(owner).toContain('value="TecFone Gadgets"');
    expect(owner).toContain('value="+2348031234567"');
    expect(owner).toContain('value="12 Computer Village, Ikeja"');
  });

  it("offers each category with the stored one selected", () => {
    expect(owner).toContain('name="categoryCode"');
    expect(owner).toContain("Electronics &amp; Gadgets");
    expect(owner).toMatch(/<option value="general_retail"[^>]*selected/);
    expect(owner).not.toMatch(/<option value="electronics_gadgets"[^>]*selected/);
  });

  it("has a working save button and no read-only notice", () => {
    expect(owner).toContain("Save changes");
    expect(owner).not.toContain("Only the business owner");
    expect(owner).not.toMatch(/<input[^>]*disabled/);
  });

  it("limits field lengths to what the database accepts", () => {
    expect(owner).toContain('maxLength="120"');
    expect(owner).toContain('maxLength="300"');
  });

  it("starts with no status or error messages", () => {
    expect(owner).not.toContain('role="alert"');
    expect(owner).not.toContain('role="status"');
  });

  it("leaves the category on the placeholder when none is stored", () => {
    const html = renderToStaticMarkup(
      <SettingsForm
        initial={{ name: "Old Shop", categoryCode: null, phone: null, address: null }}
        categories={categories}
        canEdit
      />,
    );
    expect(html).toMatch(/<option value=""[^>]*selected/);
    expect(html).toContain('value="Old Shop"');
  });
});

describe("SettingsForm for staff", () => {
  it("shows the details read-only with an explanation", () => {
    expect(staff).toContain("Only the business owner can change these details.");
    expect(staff).toContain('value="TecFone Gadgets"');
    expect(staff).toMatch(/<input[^>]*disabled/);
    expect(staff).toMatch(/<select[^>]*disabled/);
  });

  it("has no save button", () => {
    expect(staff).not.toContain("Save changes");
  });
});
