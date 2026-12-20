import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, redirectToSignIn } = vi.hoisted(() => ({
  auth: vi.fn(),
  redirectToSignIn: vi.fn(() => {
    throw new Error("NEXT_REDIRECT");
  }),
}));

vi.mock("@clerk/nextjs/server", () => ({ auth }));

import { requireUserId } from "./session";

describe("requireUserId", () => {
  beforeEach(() => {
    auth.mockReset();
    redirectToSignIn.mockClear();
  });

  it("returns the Clerk user id for a signed-in visitor", async () => {
    auth.mockResolvedValue({ userId: "user_2abc", redirectToSignIn });
    await expect(requireUserId()).resolves.toBe("user_2abc");
    expect(redirectToSignIn).not.toHaveBeenCalled();
  });

  it("sends a signed-out visitor to sign in", async () => {
    auth.mockResolvedValue({ userId: null, redirectToSignIn });
    await expect(requireUserId()).rejects.toThrow("NEXT_REDIRECT");
    expect(redirectToSignIn).toHaveBeenCalledOnce();
  });
});
