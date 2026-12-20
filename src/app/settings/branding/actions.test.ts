import { beforeEach, describe, expect, it, vi } from "vitest";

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

vi.mock("next/cache", () => ({ revalidatePath: h.revalidatePath }));
vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("@/lib/auth/session", () => ({ requireUserId: h.requireUserId }));
vi.mock("@/lib/logger", () => ({ getLogger: () => h.log }));
vi.mock("@/lib/vendors/membership", () => ({
  getCurrentMembership: h.getCurrentMembership,
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ rpc: h.rpc }),
}));

import { updateBrandingAction } from "./actions";
import { initialBrandingState } from "./state";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

const GOOD = {
  email: "Sales@TecFone.NG",
  tagline: "Genuine phones, fair prices",
  whatsappPhone: "0803 123 4567",
};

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

describe("updateBrandingAction", () => {
  it("saves normalised values for the caller's own vendor", async () => {
    const result = await updateBrandingAction(initialBrandingState, form(GOOD));
    expect(h.rpc).toHaveBeenCalledWith("update_vendor_branding", {
      p_vendor_id: "vendor-1",
      p_email: "sales@tecfone.ng",
      p_tagline: "Genuine phones, fair prices",
      p_whatsapp_phone: "+2348031234567",
    });
    expect(result).toEqual({ attempt: 1, errors: {}, saved: true });
    expect(h.revalidatePath).toHaveBeenCalledWith("/settings/branding");
  });

  it("sends blank fields as null so they are cleared", async () => {
    await updateBrandingAction(initialBrandingState, form({ email: "", tagline: "  ", whatsappPhone: "" }));
    expect(h.rpc).toHaveBeenCalledWith("update_vendor_branding", {
      p_vendor_id: "vendor-1",
      p_email: null,
      p_tagline: null,
      p_whatsapp_phone: null,
    });
  });

  it("ignores a vendor id sent in the form", async () => {
    await updateBrandingAction(
      initialBrandingState,
      form({ ...GOOD, vendorId: "someone-elses-vendor", p_vendor_id: "someone-elses-vendor" }),
    );
    expect(JSON.stringify(h.rpc.mock.calls)).not.toContain("someone-elses-vendor");
  });

  it("counts attempts upward", async () => {
    const result = await updateBrandingAction({ attempt: 4, errors: {} }, form(GOOD));
    expect(result.attempt).toBe(5);
  });

  it("returns field errors without calling the database", async () => {
    const result = await updateBrandingAction(
      initialBrandingState,
      form({ email: "nope", tagline: "", whatsappPhone: "abc" }),
    );
    expect(result.errors.email).toBeDefined();
    expect(result.errors.whatsappPhone).toBeDefined();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("requires a signed-in user", async () => {
    h.requireUserId.mockRejectedValue(new Error("REDIRECT:/sign-in"));
    await expect(updateBrandingAction(initialBrandingState, form(GOOD))).rejects.toThrow(
      "REDIRECT:/sign-in",
    );
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("sends a user with no business to onboarding", async () => {
    h.getCurrentMembership.mockResolvedValue(null);
    await expect(updateBrandingAction(initialBrandingState, form(GOOD))).rejects.toThrow(
      "REDIRECT:/onboarding",
    );
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("refuses staff without calling the database", async () => {
    h.getCurrentMembership.mockResolvedValue({ vendorId: "vendor-1", role: "staff", vendorName: null });
    const result = await updateBrandingAction(initialBrandingState, form(GOOD));
    expect(result.formError).toMatch(/owner/i);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("does not continue when the membership check fails", async () => {
    h.getCurrentMembership.mockRejectedValue(new Error("db down"));
    const result = await updateBrandingAction(initialBrandingState, form(GOOD));
    expect(result.formError).toBeDefined();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["28000", /session/i],
    ["42501", /owner/i],
    ["55000", /suspended/i],
  ])("explains database error %s in plain words", async (code, expected) => {
    h.rpc.mockResolvedValue({ data: null, error: { code, message: "internal detail" } });
    const result = await updateBrandingAction(initialBrandingState, form(GOOD));
    expect(result.formError).toMatch(expected);
    expect(result.formError).not.toContain("internal detail");
    expect(result.saved).toBeUndefined();
  });

  it("maps a database validation error to its field", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "invalid email" } });
    const result = await updateBrandingAction(initialBrandingState, form(GOOD));
    expect(result.errors.email).toBeDefined();
    expect(result.saved).toBeUndefined();
  });

  it("shows a generic message for any other database failure", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "boom" } });
    const result = await updateBrandingAction(initialBrandingState, form(GOOD));
    expect(result.formError).toBe("We could not save your changes. Please try again.");
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it("keeps contact details out of the logs", async () => {
    await updateBrandingAction(initialBrandingState, form(GOOD));
    const logged = JSON.stringify([
      h.log.info.mock.calls,
      h.log.warn.mock.calls,
      h.log.error.mock.calls,
      h.log.child.mock.calls,
    ]);
    expect(logged).not.toContain("tecfone.ng");
    expect(logged).not.toContain("2348031234567");
    expect(logged).not.toContain("fair prices");
  });
});
