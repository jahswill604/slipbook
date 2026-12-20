import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data: unknown; error: unknown };

const { calls, setResult } = vi.hoisted(() => {
  const calls: Array<[string, unknown[]]> = [];
  let result: { data: unknown; error: unknown } = { data: [], error: null };
  const chain: Record<string, unknown> = {};
  for (const method of ["select", "eq", "limit"]) {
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
    createSupabaseServerClient: vi.fn(async () => ({
      from: (...args: unknown[]) => {
        calls.push(["from", args]);
        return chain;
      },
    })),
  };
});

vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    from: (...args: unknown[]) => {
      calls.push(["from", args]);
      // Rebuilt on each call so the chain below is the one the code awaits.
      const chain: Record<string, unknown> = {};
      for (const method of ["select", "eq", "limit"]) {
        chain[method] = (...inner: unknown[]) => {
          calls.push([method, inner]);
          return chain;
        };
      }
      chain.then = (resolve: (value: Result) => unknown) => resolve(currentResult());
      return chain;
    },
  }),
}));

let stored: Result = { data: [], error: null };
function currentResult(): Result {
  return stored;
}

import { getVendorProfile } from "./settings";

beforeEach(() => {
  calls.length = 0;
  stored = { data: [], error: null };
  setResult(stored);
});

describe("getVendorProfile", () => {
  it("returns null when the caller cannot see that vendor", async () => {
    await expect(getVendorProfile("v1")).resolves.toBeNull();
  });

  it("asks for the profile columns of exactly that vendor", async () => {
    await getVendorProfile("v1");
    expect(calls).toContainEqual(["from", ["vendors"]]);
    expect(calls).toContainEqual(["select", ["name, category_code, phone, address"]]);
    expect(calls).toContainEqual(["eq", ["id", "v1"]]);
    expect(calls).toContainEqual(["limit", [1]]);
  });

  it("maps a complete row", async () => {
    stored = {
      data: [
        {
          name: "TecFone",
          category_code: "electronics_gadgets",
          phone: "+2348031234567",
          address: "12 Computer Village",
        },
      ],
      error: null,
    };
    await expect(getVendorProfile("v1")).resolves.toEqual({
      name: "TecFone",
      categoryCode: "electronics_gadgets",
      phone: "+2348031234567",
      address: "12 Computer Village",
    });
  });

  it("maps missing optional values to null", async () => {
    stored = {
      data: [{ name: "Old Shop", category_code: null, phone: null, address: null }],
      error: null,
    };
    await expect(getVendorProfile("v1")).resolves.toEqual({
      name: "Old Shop",
      categoryCode: null,
      phone: null,
      address: null,
    });
  });

  it("throws on a database error instead of reporting no profile", async () => {
    stored = { data: null, error: { code: "XX000", message: "boom" } };
    await expect(getVendorProfile("v1")).rejects.toThrow();
  });
});
