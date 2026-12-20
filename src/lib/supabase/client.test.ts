import { beforeEach, describe, expect, it, vi } from "vitest";

type CreateClient = (
  url: string,
  key: string,
  options: { accessToken: () => Promise<string | null> },
) => unknown;

const { createClient } = vi.hoisted(() => ({
  createClient: vi.fn<CreateClient>(() => ({ kind: "browser-client" })),
}));

vi.mock("@supabase/supabase-js", () => ({ createClient }));

describe("createSupabaseBrowserClient", () => {
  beforeEach(() => {
    vi.resetModules();
    createClient.mockClear();
    vi.unstubAllEnvs();
  });

  it("creates a client from the validated public env", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co/");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_abc123");
    const { createSupabaseBrowserClient } = await import("./client");

    const client = createSupabaseBrowserClient(async () => "token");

    expect(client).toEqual({ kind: "browser-client" });
    expect(createClient).toHaveBeenCalledWith(
      "https://abc.supabase.co",
      "sb_publishable_abc123",
      expect.objectContaining({ accessToken: expect.any(Function) }),
    );
  });

  it("asks for a fresh token each time it is needed", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_abc123");
    const { createSupabaseBrowserClient } = await import("./client");
    const getToken = vi.fn().mockResolvedValueOnce("one").mockResolvedValueOnce("two");

    createSupabaseBrowserClient(getToken);
    const accessToken = createClient.mock.calls[0]![2].accessToken;

    await expect(accessToken()).resolves.toBe("one");
    await expect(accessToken()).resolves.toBe("two");
  });

  it("refuses to create a client when a secret key is configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_secret_nope");
    const { createSupabaseBrowserClient } = await import("./client");

    expect(() => createSupabaseBrowserClient(async () => null)).toThrow(/not a secret/);
    expect(createClient).not.toHaveBeenCalled();
  });
});
