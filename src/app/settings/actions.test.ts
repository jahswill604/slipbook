import { beforeEach, describe, expect, it, vi } from "vitest";
import { initialSettingsState } from "./state";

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

import { updateBusinessProfileAction } from "./actions";

function form(overrides: Record<string, string> = {}) {
  const data = new FormData();
  const fields = {
    name: "TecFone Gadgets",
    address: "12 Computer Village, Ikeja",
    phone: "0803 123 4567",
    categoryCode: "electronics_gadgets",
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

describe("updateBusinessProfileAction", () => {
  it("saves normalised values for the caller's own vendor and refreshes the pages", async () => {
    const result = await updateBusinessProfileAction(initialSettingsState, form());
    expect(h.rpc).toHaveBeenCalledWith("update_vendor_profile", {
      p_vendor_id: "vendor-1",
      p_name: "TecFone Gadgets",
      p_category_code: "electronics_gadgets",
      p_phone: "+2348031234567",
      p_address: "12 Computer Village, Ikeja",
    });
    expect(result).toEqual({ attempt: 1, errors: {}, saved: true });
    expect(h.revalidatePath).toHaveBeenCalledWith("/settings");
    expect(h.revalidatePath).toHaveBeenCalledWith("/dashboard");
  });

  it("ignores a vendor id sent in the form", async () => {
    await updateBusinessProfileAction(
      initialSettingsState,
      form({ vendorId: "someone-elses-vendor", vendor_id: "someone-elses-vendor" }),
    );
    expect(h.rpc.mock.calls[0]?.[1]).toMatchObject({ p_vendor_id: "vendor-1" });
    expect(JSON.stringify(h.rpc.mock.calls)).not.toContain("someone-elses-vendor");
  });

  it("requires a signed-in user before doing anything", async () => {
    h.requireUserId.mockRejectedValue(new Error("REDIRECT:/sign-in"));
    await expect(updateBusinessProfileAction(initialSettingsState, form())).rejects.toThrow(
      "REDIRECT:/sign-in",
    );
    expect(h.getCurrentMembership).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("sends a user with no business to onboarding", async () => {
    h.getCurrentMembership.mockResolvedValue(null);
    await expect(updateBusinessProfileAction(initialSettingsState, form())).rejects.toThrow(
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
    const result = await updateBusinessProfileAction(initialSettingsState, form());
    expect(result.formError).toMatch(/owner/i);
    expect(result.saved).toBeUndefined();
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it("does not save when the membership check fails", async () => {
    h.getCurrentMembership.mockRejectedValue(new Error("db down"));
    const result = await updateBusinessProfileAction(initialSettingsState, form());
    expect(result.formError).toBeTruthy();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("returns field errors and never calls the database for invalid input", async () => {
    const result = await updateBusinessProfileAction(
      initialSettingsState,
      form({ name: "", phone: "abc", categoryCode: "" }),
    );
    expect(Object.keys(result.errors).sort()).toEqual(["categoryCode", "name", "phone"]);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("rejects a tampered category code before the database sees it", async () => {
    const result = await updateBusinessProfileAction(
      initialSettingsState,
      form({ categoryCode: "x'; drop table vendors;--" }),
    );
    expect(result.errors.categoryCode).toBeTruthy();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("explains an unverified session", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "28000", message: "not authenticated" } });
    const result = await updateBusinessProfileAction(initialSettingsState, form());
    expect(result.formError).toMatch(/session/i);
    expect(h.log.warn).toHaveBeenCalled();
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it("tells a non-owner the database refused them", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "only the owner" } });
    const result = await updateBusinessProfileAction(initialSettingsState, form());
    expect(result.formError).toMatch(/owner/i);
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it("tells a suspended business its details cannot be changed", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "55000", message: "vendor is suspended" } });
    const result = await updateBusinessProfileAction(initialSettingsState, form());
    expect(result.formError).toMatch(/suspended/i);
    expect(result.errors).toEqual({});
    expect(result.saved).toBeUndefined();
    expect(h.log.warn).toHaveBeenCalled();
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it("maps a database validation rejection to its field", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "unknown category" } });
    const result = await updateBusinessProfileAction(initialSettingsState, form());
    expect(result.errors.categoryCode).toBeTruthy();
    expect(result.formError).toBeUndefined();
  });

  it("shows a generic message for any other database failure", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "internal detail" } });
    const result = await updateBusinessProfileAction(initialSettingsState, form());
    expect(result.formError).toBe("We could not save your changes. Please try again.");
    expect(result.formError).not.toContain("internal detail");
    expect(result.saved).toBeUndefined();
    expect(h.revalidatePath).not.toHaveBeenCalled();
  });

  it("increments the attempt counter on every answer", async () => {
    const first = await updateBusinessProfileAction(initialSettingsState, form({ name: "" }));
    const second = await updateBusinessProfileAction(first, form({ name: "" }));
    expect([first.attempt, second.attempt]).toEqual([1, 2]);
  });

  it("keeps business details out of the logs", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "x" } });
    await updateBusinessProfileAction(initialSettingsState, form());
    h.rpc.mockResolvedValue({ data: null, error: null });
    await updateBusinessProfileAction(initialSettingsState, form());
    const logged = JSON.stringify([
      h.log.info.mock.calls,
      h.log.warn.mock.calls,
      h.log.error.mock.calls,
      h.log.child.mock.calls,
    ]);
    for (const secret of ["TecFone", "Computer Village", "8031234567"]) {
      expect(logged).not.toContain(secret);
    }
  });
});
