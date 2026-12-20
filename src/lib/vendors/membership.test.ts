import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data: unknown; error: unknown };

const { createSupabaseServerClient, calls, setResult } = vi.hoisted(() => {
  const calls: Array<[string, unknown[]]> = [];
  let result: { data: unknown; error: unknown } = { data: [], error: null };
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "order", "limit"]) {
    chain[method] = (...args: unknown[]) => {
      calls.push([method, args]);
      return chain;
    };
  }
  chain.then = (resolve: (value: Result) => unknown) => resolve(result);
  return {
    calls,
    setResult: (value: Result) => {
      result = value;
    },
    // The client is a plain object: the chain itself is thenable, so returning
    // it from an async function would resolve it instead of handing it back.
    createSupabaseServerClient: vi.fn(async () => ({
      from: (...args: unknown[]) => {
        calls.push(["from", args]);
        return chain;
      },
    })),
  };
});

vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient }));

import { getCurrentMembership, listVendorCategories } from "./membership";

beforeEach(() => {
  calls.length = 0;
  setResult({ data: [], error: null });
});

describe("getCurrentMembership", () => {
  it("returns null when the user has no business yet", async () => {
    await expect(getCurrentMembership("user_1")).resolves.toBeNull();
  });

  it("asks only for this user's membership", async () => {
    await getCurrentMembership("user_1");
    expect(calls).toContainEqual(["from", ["vendor_members"]]);
    expect(calls).toContainEqual(["eq", ["user_id", "user_1"]]);
    expect(calls).toContainEqual(["limit", [1]]);
  });

  it("maps an object embed", async () => {
    setResult({
      data: [{ vendor_id: "v1", role: "owner", vendors: { name: "TecFone" } }],
      error: null,
    });
    await expect(getCurrentMembership("user_1")).resolves.toEqual({
      vendorId: "v1",
      role: "owner",
      vendorName: "TecFone",
    });
  });

  it("maps an array embed", async () => {
    setResult({
      data: [{ vendor_id: "v1", role: "staff", vendors: [{ name: "TecFone" }] }],
      error: null,
    });
    const membership = await getCurrentMembership("user_1");
    expect(membership?.vendorName).toBe("TecFone");
  });

  it("keeps the membership when the vendor name is not readable", async () => {
    setResult({
      data: [{ vendor_id: "v1", role: "owner", vendors: null }],
      error: null,
    });
    expect((await getCurrentMembership("user_1"))?.vendorName).toBeNull();
  });

  it("throws on a database error instead of reporting 'no business'", async () => {
    setResult({ data: null, error: { code: "XX000", message: "boom" } });
    await expect(getCurrentMembership("user_1")).rejects.toThrow();
  });
});

describe("listVendorCategories", () => {
  it("returns the categories in database order", async () => {
    setResult({ data: [{ code: "other", label: "Other" }], error: null });
    await expect(listVendorCategories()).resolves.toEqual([
      { code: "other", label: "Other" },
    ]);
    expect(calls).toContainEqual(["order", ["sort_order", { ascending: true }]]);
  });

  it("throws on a database error", async () => {
    setResult({ data: null, error: { code: "XX000", message: "boom" } });
    await expect(listVendorCategories()).rejects.toThrow();
  });
});
