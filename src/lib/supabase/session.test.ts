import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

type CookieToSet = {
  name: string;
  value: string;
  options?: Record<string, unknown>;
};
type CookieAdapter = {
  getAll: () => { name: string; value: string }[];
  setAll: (cookies: CookieToSet[]) => void;
};

const { createServerClient, getUser, warn, state } = vi.hoisted(() => {
  const state: { adapter?: CookieAdapter } = {};
  const getUser = vi.fn(async () => ({ data: { user: null }, error: null }));
  return {
    state,
    getUser,
    warn: vi.fn(),
    createServerClient: vi.fn(
      (_url: string, _key: string, options: { cookies: CookieAdapter }) => {
        state.adapter = options.cookies;
        return { auth: { getUser } };
      },
    ),
  };
});

vi.mock("@supabase/ssr", () => ({ createServerClient }));
vi.mock("../logger", () => ({ getLogger: () => ({ warn }) }));

function makeRequest() {
  return new NextRequest("http://localhost/dashboard", {
    headers: { cookie: "sb-token=abc" },
  });
}

async function run(request = makeRequest()) {
  const { refreshSession } = await import("./session");
  const response = await refreshSession(request);
  return { request, response };
}

describe("refreshSession", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllEnvs();
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.co");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_abc123");
    createServerClient.mockClear();
    getUser.mockReset();
    getUser.mockResolvedValue({ data: { user: null }, error: null });
    warn.mockReset();
    state.adapter = undefined;
  });

  it("verifies the session with the validated url and publishable key", async () => {
    await run();
    expect(createServerClient).toHaveBeenCalledWith(
      "https://abc.supabase.co",
      "sb_publishable_abc123",
      expect.any(Object),
    );
    expect(getUser).toHaveBeenCalledTimes(1);
  });

  it("reads cookies from the incoming request", async () => {
    await run();
    expect(state.adapter?.getAll()).toEqual([{ name: "sb-token", value: "abc" }]);
  });

  it("passes the request through and sets no cache header when nothing refreshed", async () => {
    const { response } = await run();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBeNull();
  });

  it("copies refreshed cookies to the request and response and forbids caching", async () => {
    getUser.mockImplementation(async () => {
      state.adapter?.setAll([
        { name: "sb-token", value: "new", options: { path: "/" } },
      ]);
      return { data: { user: null }, error: null };
    });
    const { request, response } = await run();
    expect(request.cookies.get("sb-token")?.value).toBe("new");
    expect(response.cookies.get("sb-token")?.value).toBe("new");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("fails open and logs only the error type when the environment is invalid", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    const { response } = await run();
    expect(response.status).toBe(200);
    expect(getUser).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("session refresh skipped", {
      errorType: expect.any(String),
    });
  });

  it("fails open when Supabase cannot be reached", async () => {
    getUser.mockRejectedValue(new Error("network down"));
    const { response } = await run();
    expect(response.status).toBe(200);
    expect(warn).toHaveBeenCalledWith("session refresh skipped", {
      errorType: "Error",
    });
  });
});
