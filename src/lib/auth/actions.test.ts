import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, warn } = vi.hoisted(() => ({
  auth: { signUp: vi.fn(), signInWithPassword: vi.fn() },
  warn: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));
vi.mock("@/lib/logger", () => ({ getLogger: () => ({ warn }) }));
vi.mock("./origin", () => ({ getRequestOrigin: async () => "https://app.test" }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

import { loginAction, registerAction } from "./actions";
import { initialAuthState } from "./state";

function form(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

beforeEach(() => {
  auth.signUp.mockReset();
  auth.signInWithPassword.mockReset();
  warn.mockReset();
});

describe("registerAction", () => {
  it("returns field errors and does not call Supabase for invalid input", async () => {
    const result = await registerAction(
      initialAuthState,
      form({ email: "nope", password: "short" }),
    );
    expect(result.status).toBe("error");
    expect(result.fieldErrors?.email).toBeDefined();
    expect(result.fieldErrors?.password).toBeDefined();
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it("signs up with the normalised email and the confirmation redirect", async () => {
    auth.signUp.mockResolvedValue({ data: { session: null }, error: null });
    const result = await registerAction(
      initialAuthState,
      form({ email: " Owner@Shop.com ", password: "correct-horse" }),
    );
    expect(auth.signUp).toHaveBeenCalledWith({
      email: "owner@shop.com",
      password: "correct-horse",
      options: { emailRedirectTo: "https://app.test/auth/confirm" },
    });
    expect(result.status).toBe("success");
    expect(result.email).toBe("owner@shop.com");
  });

  it("redirects home when confirmation is off and a session is returned", async () => {
    auth.signUp.mockResolvedValue({ data: { session: { access_token: "x" } }, error: null });
    await expect(
      registerAction(initialAuthState, form({ email: "a@b.co", password: "correct-horse" })),
    ).rejects.toThrow("REDIRECT:/");
  });

  it("maps a weak password error to the password field", async () => {
    auth.signUp.mockResolvedValue({
      data: { session: null },
      error: { code: "weak_password", status: 422 },
    });
    const result = await registerAction(
      initialAuthState,
      form({ email: "a@b.co", password: "password1" }),
    );
    expect(result.fieldErrors?.password).toBeDefined();
  });

  it("shows a generic message for other failures and logs only the code", async () => {
    auth.signUp.mockResolvedValue({
      data: { session: null },
      error: { code: "unexpected_failure", status: 500, message: "a@b.co exploded" },
    });
    const result = await registerAction(
      initialAuthState,
      form({ email: "a@b.co", password: "correct-horse" }),
    );
    expect(result.message).toMatch(/could not create/i);
    expect(JSON.stringify(warn.mock.calls)).not.toContain("a@b.co");
  });

  it("reports rate limiting", async () => {
    auth.signUp.mockResolvedValue({
      data: { session: null },
      error: { code: "over_email_send_rate_limit", status: 429 },
    });
    const result = await registerAction(
      initialAuthState,
      form({ email: "a@b.co", password: "correct-horse" }),
    );
    expect(result.message).toMatch(/too many/i);
  });
});

describe("loginAction", () => {
  it("returns field errors and does not call Supabase for empty input", async () => {
    const result = await loginAction(initialAuthState, form({ email: "", password: "" }));
    expect(result.status).toBe("error");
    expect(auth.signInWithPassword).not.toHaveBeenCalled();
  });

  it("sends the password unchanged", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: null });
    await expect(
      loginAction(initialAuthState, form({ email: "a@b.co", password: "  spaced pass " })),
    ).rejects.toThrow("REDIRECT:/");
    expect(auth.signInWithPassword).toHaveBeenCalledWith({
      email: "a@b.co",
      password: "  spaced pass ",
    });
  });

  it("redirects to a safe next path", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: null });
    await expect(
      loginAction(
        initialAuthState,
        form({ email: "a@b.co", password: "pw", next: "/receipts" }),
      ),
    ).rejects.toThrow("REDIRECT:/receipts");
  });

  it("ignores an unsafe next path", async () => {
    auth.signInWithPassword.mockResolvedValue({ error: null });
    await expect(
      loginAction(
        initialAuthState,
        form({ email: "a@b.co", password: "pw", next: "//evil.example" }),
      ),
    ).rejects.toThrow("REDIRECT:/");
  });

  it("uses one generic message for bad credentials", async () => {
    auth.signInWithPassword.mockResolvedValue({
      error: { code: "invalid_credentials", status: 400 },
    });
    const result = await loginAction(
      initialAuthState,
      form({ email: "a@b.co", password: "wrong" }),
    );
    expect(result.message).toBe("Incorrect email or password.");
    expect(result.email).toBe("a@b.co");
  });

  it("asks for confirmation when the email is not confirmed", async () => {
    auth.signInWithPassword.mockResolvedValue({
      error: { code: "email_not_confirmed", status: 400 },
    });
    const result = await loginAction(
      initialAuthState,
      form({ email: "a@b.co", password: "pw" }),
    );
    expect(result.message).toMatch(/confirm your email/i);
  });

  it("reports rate limiting", async () => {
    auth.signInWithPassword.mockResolvedValue({
      error: { code: "over_request_rate_limit", status: 429 },
    });
    const result = await loginAction(
      initialAuthState,
      form({ email: "a@b.co", password: "pw" }),
    );
    expect(result.message).toMatch(/too many/i);
  });
});
