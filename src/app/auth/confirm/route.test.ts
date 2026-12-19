import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, warn } = vi.hoisted(() => ({
  auth: { exchangeCodeForSession: vi.fn(), verifyOtp: vi.fn() },
  warn: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({ auth }),
}));
vi.mock("@/lib/logger", () => ({ getLogger: () => ({ warn }) }));

import { GET } from "./route";

function call(query: string) {
  return GET(new NextRequest(`https://app.test/auth/confirm${query}`));
}

beforeEach(() => {
  auth.exchangeCodeForSession.mockReset();
  auth.verifyOtp.mockReset();
  warn.mockReset();
});

describe("GET /auth/confirm", () => {
  it("exchanges a PKCE code and redirects home", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: null });
    const response = await call("?code=abc");
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("abc");
    expect(response.headers.get("location")).toBe("https://app.test/");
  });

  it("verifies a token hash and honours a safe next path", async () => {
    auth.verifyOtp.mockResolvedValue({ error: null });
    const response = await call("?token_hash=h&type=email&next=/receipts");
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: "email", token_hash: "h" });
    expect(response.headers.get("location")).toBe("https://app.test/receipts");
  });

  it("ignores an unsafe next path", async () => {
    auth.verifyOtp.mockResolvedValue({ error: null });
    const response = await call("?token_hash=h&type=signup&next=//evil.example");
    expect(response.headers.get("location")).toBe("https://app.test/");
  });

  it("sends failures to login with an error flag", async () => {
    auth.exchangeCodeForSession.mockResolvedValue({ error: { code: "bad_code" } });
    const response = await call("?code=abc");
    expect(response.headers.get("location")).toBe(
      "https://app.test/login?error=confirm_failed",
    );
  });

  it("refuses types it does not handle yet, such as recovery", async () => {
    const response = await call("?token_hash=h&type=recovery");
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(response.headers.get("location")).toContain("error=confirm_failed");
  });

  it("fails when no code or token is supplied", async () => {
    const response = await call("");
    expect(response.headers.get("location")).toContain("error=confirm_failed");
  });
});
