import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data: unknown; error: unknown };

const { createSupabaseServerClient, calls, setResult } = vi.hoisted(() => {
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
    // A plain object: the chain is thenable, so an async function returning it
    // directly would resolve it instead of handing it back.
    createSupabaseServerClient: vi.fn(async () => ({
      from: (...args: unknown[]) => {
        calls.push(["from", args]);
        return chain;
      },
    })),
  };
});

vi.mock("@/lib/supabase/server", () => ({ createSupabaseServerClient }));

import { describeVendorStatus, getVendorStatus } from "./status";

beforeEach(() => {
  calls.length = 0;
  setResult({ data: [], error: null });
});

describe("getVendorStatus", () => {
  it("reads only the status of the given vendor", async () => {
    setResult({ data: [{ status: "pending" }], error: null });
    await expect(getVendorStatus("v1")).resolves.toBe("pending");
    expect(calls).toContainEqual(["from", ["vendors"]]);
    expect(calls).toContainEqual(["select", ["status"]]);
    expect(calls).toContainEqual(["eq", ["id", "v1"]]);
  });

  it("returns each known status", async () => {
    for (const status of ["pending", "active", "suspended"]) {
      setResult({ data: [{ status }], error: null });
      await expect(getVendorStatus("v1")).resolves.toBe(status);
    }
  });

  it("throws on a database error instead of guessing a status", async () => {
    setResult({ data: null, error: { code: "XX000" } });
    await expect(getVendorStatus("v1")).rejects.toThrow("Could not load your business status.");
  });

  it("throws when the vendor is not visible", async () => {
    setResult({ data: [], error: null });
    await expect(getVendorStatus("v1")).rejects.toThrow();
  });

  it("throws on a status it does not know", async () => {
    setResult({ data: [{ status: "banned" }], error: null });
    await expect(getVendorStatus("v1")).rejects.toThrow();
  });
});

describe("describeVendorStatus", () => {
  it("does not tell a pending business it is set up", () => {
    const text = describeVendorStatus("pending");
    expect(text).toMatch(/waiting/i);
    expect(text).not.toMatch(/set up/i);
  });

  it("has distinct wording for every status", () => {
    const texts = (["pending", "active", "suspended"] as const).map(describeVendorStatus);
    expect(new Set(texts).size).toBe(3);
    expect(texts[2]).toMatch(/suspended/i);
  });
});
