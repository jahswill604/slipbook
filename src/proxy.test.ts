import type { NextRequest } from "next/server";
import { describe, expect, it, vi } from "vitest";
import { config, proxy } from "./proxy";

const { refreshSession } = vi.hoisted(() => ({
  refreshSession: vi.fn(async (_request: unknown) => ({ kind: "response" })),
}));

vi.mock("./lib/supabase/session", () => ({ refreshSession }));

describe("proxy", () => {
  it("delegates to refreshSession and returns its response", async () => {
    const request = { url: "http://localhost/" } as unknown as NextRequest;
    const result = await proxy(request);
    expect(refreshSession).toHaveBeenCalledWith(request);
    expect(result).toEqual({ kind: "response" });
  });

  it("does not run for the health check or static assets", () => {
    const pattern = config.matcher[0] ?? "";
    expect(pattern).toContain("api/health");
    expect(pattern).toContain("_next/static");
    expect(pattern).toContain("_next/image");
  });
});
