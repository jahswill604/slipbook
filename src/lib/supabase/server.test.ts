import { beforeEach, describe, expect, it, vi } from "vitest";

type CreateClient = (
  url: string,
  key: string,
  options: { accessToken: () => Promise<string | null> },
) => unknown;

const { createClient, getToken, auth } = vi.hoisted(() => {
  const getToken = vi.fn();
  return {
    getToken,
    auth: vi.fn(async () => ({ getToken })),
    createClient: vi.fn<CreateClient>(() => ({ kind: "server-client" })),
  };
});

vi.mock("@supabase/supabase-js", () => ({ createClient }));
vi.mock("@clerk/nextjs/server", () => ({ auth }));

async function setup() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_abc123");
  const { createSupabaseServerClient } = await import("./server");
  const client = await createSupabaseServerClient();
  return { client, accessToken: createClient.mock.calls[0]![2].accessToken };
}

describe("createSupabaseServerClient", () => {
  beforeEach(() => {
    vi.resetModules();
    createClient.mockClear();
    getToken.mockReset();
    vi.unstubAllEnvs();
  });

  it("passes the validated url and publishable key", async () => {
    const { client } = await setup();
    expect(client).toEqual({ kind: "server-client" });
    expect(createClient).toHaveBeenCalledWith(
      "https://abc.supabase.co",
      "sb_publishable_abc123",
      expect.objectContaining({ accessToken: expect.any(Function) }),
    );
  });

  it("sends the signed-in user's Clerk token", async () => {
    getToken.mockResolvedValue("clerk-jwt");
    const { accessToken } = await setup();
    await expect(accessToken()).resolves.toBe("clerk-jwt");
  });

  it("sends no token when signed out, so RLS treats the call as anonymous", async () => {
    getToken.mockResolvedValue(null);
    const { accessToken } = await setup();
    await expect(accessToken()).resolves.toBeNull();
  });
});
