import { beforeEach, describe, expect, it, vi } from "vitest";
import { initialOnboardingState } from "./state";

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
    requireUserId: vi.fn(async () => "user_1"),
    getCurrentMembership: vi.fn(),
    redirect: vi.fn((url: string) => {
      throw new Error(`REDIRECT:${url}`);
    }),
  };
});

vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("@/lib/auth/session", () => ({ requireUserId: h.requireUserId }));
vi.mock("@/lib/logger", () => ({ getLogger: () => h.log }));
vi.mock("@/lib/vendors/membership", () => ({
  getCurrentMembership: h.getCurrentMembership,
}));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ rpc: h.rpc }),
}));

import { createBusinessAction } from "./actions";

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
  h.getCurrentMembership.mockResolvedValue(null);
  h.rpc.mockResolvedValue({ data: "vendor-uuid", error: null });
});

describe("createBusinessAction", () => {
  it("creates the business with normalised values, then goes to the dashboard", async () => {
    await expect(createBusinessAction(initialOnboardingState, form())).rejects.toThrow(
      "REDIRECT:/dashboard",
    );
    expect(h.rpc).toHaveBeenCalledWith("create_vendor", {
      p_name: "TecFone Gadgets",
      p_category_code: "electronics_gadgets",
      p_phone: "+2348031234567",
      p_address: "12 Computer Village, Ikeja",
    });
  });

  it("requires a signed-in user before doing anything", async () => {
    h.requireUserId.mockRejectedValue(new Error("REDIRECT:/sign-in"));
    await expect(createBusinessAction(initialOnboardingState, form())).rejects.toThrow(
      "REDIRECT:/sign-in",
    );
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("returns field errors and never calls the database for invalid input", async () => {
    const result = await createBusinessAction(
      initialOnboardingState,
      form({ name: "", phone: "abc", categoryCode: "" }),
    );
    expect(Object.keys(result.errors).sort()).toEqual(["categoryCode", "name", "phone"]);
    expect(result.attempt).toBe(1);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.getCurrentMembership).not.toHaveBeenCalled();
  });

  it("rejects a tampered category code before the database sees it", async () => {
    const result = await createBusinessAction(
      initialOnboardingState,
      form({ categoryCode: "x'; drop table vendors;--" }),
    );
    expect(result.errors.categoryCode).toBeTruthy();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("sends an existing owner to the dashboard instead of creating a second business", async () => {
    h.getCurrentMembership.mockResolvedValue({
      vendorId: "v1",
      role: "owner",
      vendorName: "TecFone",
    });
    await expect(createBusinessAction(initialOnboardingState, form())).rejects.toThrow(
      "REDIRECT:/dashboard",
    );
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("does not create a business when the membership check fails", async () => {
    h.getCurrentMembership.mockRejectedValue(new Error("db down"));
    const result = await createBusinessAction(initialOnboardingState, form());
    expect(result.formError).toBeTruthy();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("explains an unverified session", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "28000", message: "not authenticated" } });
    const result = await createBusinessAction(initialOnboardingState, form());
    expect(result.formError).toMatch(/session/i);
    expect(h.log.warn).toHaveBeenCalled();
  });

  it("maps a database validation rejection to its field", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "22023", message: "unknown category" } });
    const result = await createBusinessAction(initialOnboardingState, form());
    expect(result.errors.categoryCode).toBeTruthy();
    expect(result.formError).toBeUndefined();
  });

  it("shows a generic message for any other database failure", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "internal detail" } });
    const result = await createBusinessAction(initialOnboardingState, form());
    expect(result.formError).toBe("We could not create your business. Please try again.");
    expect(result.formError).not.toContain("internal detail");
  });

  it("increments the attempt counter on every answer", async () => {
    const first = await createBusinessAction(initialOnboardingState, form({ name: "" }));
    const second = await createBusinessAction(first, form({ name: "" }));
    expect([first.attempt, second.attempt]).toEqual([1, 2]);
  });

  it("keeps customer-style details out of the logs", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "x" } });
    await createBusinessAction(initialOnboardingState, form());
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
