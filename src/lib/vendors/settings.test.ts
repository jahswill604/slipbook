import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data: unknown; error: unknown };

const mock = vi.hoisted(() => ({
  calls: [] as Array<[string, unknown[]]>,
  result: { data: [], error: null } as { data: unknown; error: unknown },
}));

vi.mock("@/lib/supabase/server", () => ({
  // The client is a plain object: the query chain is thenable, so returning it
  // from an async function would resolve it instead of handing it back.
  createSupabaseServerClient: async () => {
    const chain: Record<string, unknown> = {};
    for (const method of ["select", "eq", "limit"]) {
      chain[method] = (...args: unknown[]) => {
        mock.calls.push([method, args]);
        return chain;
      };
    }
    chain.then = (resolve: (value: Result) => unknown) => resolve(mock.result);
    return {
      from: (...args: unknown[]) => {
        mock.calls.push(["from", args]);
        return chain;
      },
    };
  },
}));

import { getVendorProfile } from "./settings";

beforeEach(() => {
  mock.calls.length = 0;
  mock.result = { data: [], error: null };
});

describe("getVendorProfile", () => {
  it("returns null when the caller cannot see that vendor", async () => {
    await expect(getVendorProfile("v1")).resolves.toBeNull();
  });

  it("asks for the profile columns of exactly that vendor", async () => {
    await getVendorProfile("v1");
    expect(mock.calls).toContainEqual(["from", ["vendors"]]);
    expect(mock.calls).toContainEqual(["select", ["name, category_code, phone, address"]]);
    expect(mock.calls).toContainEqual(["eq", ["id", "v1"]]);
    expect(mock.calls).toContainEqual(["limit", [1]]);
  });

  it("maps a complete row", async () => {
    mock.result = {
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
    mock.result = {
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
    mock.result = { data: null, error: { code: "XX000", message: "boom" } };
    await expect(getVendorProfile("v1")).rejects.toThrow();
  });
});
