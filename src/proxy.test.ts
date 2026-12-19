import type { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";

const { refreshSession } = vi.hoisted(() => ({
  refreshSession: vi.fn(async () => ({ kind: "response" })),
}));

vi.mock("./lib/supabase/session", () => ({ refreshSession }));

import { config, proxy } from "./proxy";

describe("proxy", () => {
  it("delegates to refreshSession and returns its response", async () => {
    const request = { url: "http://localhost/" } as unknown as NextRequest;
    const result = await proxy(request);
    expect(refreshSession).toHaveBeenCalledWith(request);
    expect(result).toEqual({ kind: "response" });
  });

  it("does not run for the health check or static assets", () => {
    const [pattern] = config.matcher;
    expect(pattern).toContain("api/health");
    expect(pattern).toContain("_next/static");
    expect(pattern).toContain("_next/image");
  });
});
