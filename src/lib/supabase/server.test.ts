import { beforeEach, describe, expect, it, vi } from "vitest";

type CookieAdapter = {
  getAll: () => { name: string; value: string }[];
  setAll: (
    cookies: { name: string; value: string; options?: Record<string, unknown> }[],
  ) => void;
};

const { createServerClient, cookieStore } = vi.hoisted(() => ({
  createServerClient: vi.fn(
    (_url: string, _key: string, _options: { cookies: unknown }) => ({
      kind: "server-client",
    }),
  ),
  cookieStore: {
    getAll: vi.fn(() => [{ name: "sb-token", value: "abc" }]),
    set: vi.fn(),
  },
}));

vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));

async function setup() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_abc123");
  const { createSupabaseServerClient } = await import("./server");
  const client = await createSupabaseServerClient();
  const options = createServerClient.mock.calls[0]?.[2] as {
    cookies: CookieAdapter;
  };
  return { client, adapter: options.cookies };
}

describe("createSupabaseServerClient", () => {
  beforeEach(() => {
    vi.resetModules();
    createServerClient.mockClear();
    cookieStore.set.mockReset();
    vi.unstubAllEnvs();
  });

  it("passes the validated url and publishable key", async () => {
    const { client } = await setup();
    expect(client).toEqual({ kind: "server-client" });
    expect(createServerClient).toHaveBeenCalledWith(
      "https://abc.supabase.co",
      "sb_publishable_abc123",
      expect.any(Object),
    );
  });

  it("reads cookies from the request cookie store", async () => {
    const { adapter } = await setup();
    expect(adapter.getAll()).toEqual([{ name: "sb-token", value: "abc" }]);
  });

  it("writes refreshed cookies to the cookie store", async () => {
    const { adapter } = await setup();
    adapter.setAll([{ name: "sb-token", value: "new", options: { path: "/" } }]);
    expect(cookieStore.set).toHaveBeenCalledWith("sb-token", "new", { path: "/" });
  });

  it("ignores the error Server Components raise when writing cookies", async () => {
    const { adapter } = await setup();
    cookieStore.set.mockImplementation(() => {
      throw new Error("cookies cannot be set here");
    });
    expect(() => adapter.setAll([{ name: "a", value: "b" }])).not.toThrow();
  });
});
