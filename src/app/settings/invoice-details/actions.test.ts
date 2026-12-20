import { beforeEach, describe, expect, it, vi } from "vitest";
import { initialInvoiceDetailsState } from "./state";

const h = vi.hoisted(() => {
  const log = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    child: vi.fn(),
  };
  log.child.mockReturnValue(log);
  return {
    log,
    rpc: vi.fn(),
    revalidatePath: vi.fn(),
    requireUserId: vi.fn(async () => "user_1"),
    getCurrentMembership: vi.fn(),
    redirect: vi.fn((url: string) => {
      throw new Error(`REDIRECT:${url}`);
    }),
  };
});

vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("next/cache", () => ({ revalidatePath: h.revalidatePath }));
vi.mock("@/lib/auth/session", () => ({ requireUserId: h.requireUserId }));
vi.mock("@/lib/logger", () => ({ getLogger: () => h.log }));
vi.mock("@/lib/vendors/membership", () => ({
  getCurrentMembership: h.getCurrentMembership,
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ rpc: h.rpc }),
}));

import { saveInvoiceDetailsAction } from "./actions";

function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  const fields = {
    email: "shop@example.com",
    tagline: "Quality gadgets",
    extraPhones: "0805 555 0000\n0806 666 0000",
    taxId: "RC123456",
    paymentDetails: "Bank X, 0000000000",
    footerNote: "Thank you",
    currency: "NGN",
    ...overrides,
  };
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.log.child.mockReturnValue(h.log);
  h.requireUserId.mockResolvedValue("user_1");
  h.getCurrentMembership.mockResolvedValue({
    vendorId: "vendor-1",
    role: "owner",
    vendorName: "TecFone",
  });
  h.rpc.mockResolvedValue({ data: null, error: null });
});

describe("saveInvoiceDetailsAction", () => {
  it("saves normalised values for the caller's own vendor and refreshes the pages", async () => {
    const result = await saveInvoiceDetailsAction(initialInvoiceDetailsState, form());
    expect(h.rpc).toHaveBeenCalledWith("save_vendor_invoice_details", {
      p_vendor_id: "vendor-1",
      p_email: "shop@example.com",
      p_tagline: "Quality gadgets",
      p_extra_phones: ["+2348055550000", "+2348066660000"],
      p_tax_id: "RC123456",
      p_payment_details: "Bank X, 0000000000",
      p_footer_note: "Thank you",
      p_currency: "NGN",
    });
    expect(result).toEqual({ attempt: 1, errors: {}, saved: true });
    expect(h.revalidatePath).toHaveBeenCalledWith("/settings/invoice-details");
    expect(h.revalidatePath).toHaveBeenCalledWith("/settings");
  });

  it("sends null for blank optional fields", async () => {
    await saveInvoiceDetailsAction(
      initialInvoiceDetailsState,
      form({ email: "", tagline: "", extraPhones: "", taxId: "", paymentDetails: "", footerNote: "" }),
    );
    expect(h.rpc.mock.calls[0]?.[1]).toMatchObject({
      p_email: null,
      p_tagline: null,
      p_extra_phones: [],
      p_tax_id: null,
      p_payment_details: null,
      p_footer_note: null,
    });
  });

  it("ignores a vendor id sent in the form", async () => {
    await saveInvoiceDetailsAction(
      initialInvoiceDetailsState,
      form({ vendorId: "someone-elses-vendor", vendor_id: "someone-elses-vendor" }),
    );
    expect(h.rpc.mock.calls[0]?.[1]).toMatchObject({ p_vendor_id: "vendor-1" });
    expect(JSON.stringify(h.rpc.mock.calls)).not.toContain("someone-elses-vendor");
  });

  it("requires a signed-in user before doing anything", async () => {
    h.requireUserId.mockRejectedValue(new Error("REDIRECT:/sign-in"));
    await expect(saveInvoiceDetailsAction(initialInvoiceDetailsState, form())).rejects.toThrow(
      "REDIRECT:/sign-in",
    );
    expect(h.getCurrentMembership).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("sends a user with no business to onboarding", async () => {
    h.getCurrentMembership.mockResolvedValue(null);
    await expect(saveInvoiceDetailsAction(initialInvoiceDetailsState, form())).rejects.toThrow(
      "REDIRECT:/onboarding",
    );
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("refuses staff without calling the database", async () => {
    h.getCurrentMembership.mockResolvedValue({
      vendorId: "vendor-1",
      role: "staff",
      vendorName: "TecFone",
    });
    const result = await saveInvoiceDetailsAction(initialInvoiceDetailsState, form());
    expect(result.formError).toMatch(/owner/i);
    expect(result.saved).toBeUndefined();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it("does not save when the membership check fails", async () => {
    h.getCurrentMembership.mockRejectedValue(new Error("db down"));
    const result = await saveInvoiceDetailsAction(initialInvoiceDetailsState, form());
    expect(result.formError).toBeTruthy();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("returns field errors and never calls the database for invalid input", async () => {
    const result = await saveInvoiceDetailsAction(
      initialInvoiceDetailsState,
      form({ email: "nope", extraPhones: "abc", currency: "naira" }),
    );
    expect(Object.keys(result.errors).sort()).toEqual(["currency", "email", "extraPhones"]);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("explains an unverified session", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "28000", message: "not authenticated" } });
    const result = await saveInvoiceDetailsAction(initialInvoiceDetailsState, form());
    expect(result.formError).toMatch(/session/i);
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it("tells a non-owner the database refused them", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "only the owner" } });
    const result = await saveInvoiceDetailsAction(initialInvoiceDetailsState, form());
    expect(result.formError).toMatch(/owner/i);
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it("tells a suspended business its details cannot be changed", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "55000", message: "vendor is suspended" } });
    const result = await saveInvoiceDetailsAction(initialInvoiceDetailsState, form());
    expect(result.formError).toMatch(/suspended/i);
    expect(result.saved).toBeUndefined();
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps a database validation rejection to its field", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "invalid email" } });
    const result = await saveInvoiceDetailsAction(initialInvoiceDetailsState, form());
    expect(result.errors.email).toBeTruthy();
    expect(result.formError).toBeUndefined();
  });

  it("shows a generic message for any other database failure", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "internal detail" } });
    const result = await saveInvoiceDetailsAction(initialInvoiceDetailsState, form());
    expect(result.formError).toBe("We could not save your changes. Please try again.");
    expect(result.formError).not.toContain("internal detail");
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it("increments the attempt counter on every answer", async () => {
    const first = await saveInvoiceDetailsAction(initialInvoiceDetailsState, form({ email: "x" }));
    const second = await saveInvoiceDetailsAction(first, form({ email: "x" }));
    expect([first.attempt, second.attempt]).toEqual([1, 2]);
  });

  it("keeps the details out of the logs", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "x" } });
    await saveInvoiceDetailsAction(initialInvoiceDetailsState, form());
    h.rpc.mockResolvedValue({ data: null, error: null });
    await saveInvoiceDetailsAction(initialInvoiceDetailsState, form());
    const logged = JSON.stringify([
      h.log.info.mock.calls,
      h.log.warn.mock.calls,
      h.log.error.mock.calls,
      h.log.child.mock.calls,
    ]);
    for (const secret of ["shop@example.com", "Bank X", "RC123456", "8055550000", "Quality gadgets"]) {
      expect(logged).not.toContain(secret);
    }
  });
});
