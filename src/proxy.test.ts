import { describe, expect, it, vi } from "vitest";

vi.mock("@clerk/nextjs/server", () => ({
  clerkMiddleware: () => "clerk-middleware",
}));

import proxy, { config } from "./proxy";

const matcher = new RegExp(`^${config.matcher[0]}$`);

describe("proxy", () => {
  it("is the Clerk middleware", () => {
    expect(proxy).toBe("clerk-middleware");
  });

  it("runs on pages and API routes", () => {
    for (const path of ["/", "/dashboard", "/sign-in", "/api/anything"]) {
      expect(matcher.test(path), path).toBe(true);
    }
  });

  it("skips static assets and the health check", () => {
    for (const path of [
      "/_next/static/chunk.js",
      "/_next/image",
      "/favicon.ico",
      "/api/health",
      "/logo.svg",
    ]) {
      expect(matcher.test(path), path).toBe(false);
    }
  });
});
