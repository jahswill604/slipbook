import { describe, expect, it, vi } from "vitest";

// connection() only works inside a real request; the live behaviour is checked
// against a running server in the handoff tests.
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));

import { GET } from "./route";

describe("GET /api/health", () => {
  it("returns ok with no caching and no environment details", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({ status: "ok" });
  });
});
