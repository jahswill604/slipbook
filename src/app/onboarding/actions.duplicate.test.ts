import { beforeEach, describe, expect, it, vi } from "vitest";
import { initialOnboardingState } from "./state";

const h = vi.hoisted(() => {
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn(), child: vi.fn() };
  log.child.mockReturnValue(log);
  return {
    log,
    rpc: vi.fn(),
    redirect: vi.fn((url: string) => {
      throw new Error(`REDIRECT:${url}`);
    }),
  };
});

vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("@/lib/auth/session", () => ({ requireUserId: async () => "user_1" }));
vi.mock("@/lib/logger", () => ({ getLogger: () => h.log }));
vi.mock("@/lib/vendors/membership", () => ({ getCurrentMembership: async () => null }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ rpc: h.rpc }),
}));

import { createBusinessAction } from "./actions";

function form() {
  const data = new FormData();
  data.set("name", "TecFone Gadgets");
  data.set("address", "12 Computer Village, Ikeja");
  data.set("phone", "0803 123 4567");
  data.set("categoryCode", "electronics_gadgets");
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  h.log.child.mockReturnValue(h.log);
});

describe("createBusinessAction when the database already has the user's business", () => {
  // The database allows one owned business per account (migration
  // 20261220000005). A double tap or second tab can reach it after the app's
  // own check passed; the user should land on their business, not an error.
  it("sends the user to the dashboard on a unique violation", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "23505", message: "duplicate key" } });
    await expect(createBusinessAction(initialOnboardingState, form())).rejects.toThrow(
      "REDIRECT:/dashboard",
    );
  });
});
