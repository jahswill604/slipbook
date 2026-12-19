import { beforeEach, describe, expect, it, vi } from "vitest";

const { createBrowserClient } = vi.hoisted(() => ({
  createBrowserClient: vi.fn(() => ({ kind: "browser-client" })),
}));

vi.mock("@supabase/ssr", () => ({ createBrowserClient }));

describe("createSupabaseBrowserClient", () => {
  beforeEach(() => {
    vi.resetModules();
    createBrowserClient.mockClear();
    vi.unstubAllEnvs();
  });

  it("creates a client from the validated public env", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co/");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_abc123");
    const { createSupabaseBrowserClient } = await import("./client");

    const client = createSupabaseBrowserClient();

    expect(client).toEqual({ kind: "browser-client" });
    expect(createBrowserClient).toHaveBeenCalledWith(
      "https://abc.supabase.co",
      "sb_publishable_abc123",
    );
  });

  it("refuses to create a client when a secret key is configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_secret_nope");
    const { createSupabaseBrowserClient } = await import("./client");

    expect(() => createSupabaseBrowserClient()).toThrow(/not a secret/);
    expect(createBrowserClient).not.toHaveBeenCalled();
  });
});
