import { beforeEach, describe, expect, it, vi } from "vitest";

const { headerMap } = vi.hoisted(() => ({ headerMap: new Map<string, string>() }));

vi.mock("next/headers", () => ({
  headers: async () => ({ get: (name: string) => headerMap.get(name) ?? null }),
}));

import { getRequestOrigin } from "./origin";

describe("getRequestOrigin", () => {
  beforeEach(() => headerMap.clear());

  it("uses forwarded host and protocol when present", async () => {
    headerMap.set("x-forwarded-host", "app.example.com");
    headerMap.set("x-forwarded-proto", "https");
    expect(await getRequestOrigin()).toBe("https://app.example.com");
  });

  it("defaults to https for a public host", async () => {
    headerMap.set("host", "app.example.com");
    expect(await getRequestOrigin()).toBe("https://app.example.com");
  });

  it("defaults to http for localhost", async () => {
    headerMap.set("host", "localhost:3000");
    expect(await getRequestOrigin()).toBe("http://localhost:3000");
  });

  it("falls back when there is no host", async () => {
    expect(await getRequestOrigin()).toBe("http://localhost:3000");
  });
});
