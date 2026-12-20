import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => {
  const log = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
    child: vi.fn(),
  };
  log.child.mockReturnValue(log);
  return {
    log,
    rpc: vi.fn(),
    maybeSingle: vi.fn(),
    download: vi.fn(),
    extract: vi.fn(),
    createAiProvider: vi.fn(),
    requireUserId: vi.fn(async () => "user_1"),
    getCurrentMembership: vi.fn(),
    redirect: vi.fn((url: string) => {
      throw new Error(`REDIRECT:${url}`);
    }),
  };
});

vi.mock("next/navigation", () => ({ redirect: h.redirect }));
vi.mock("@/lib/auth/session", () => ({ requireUserId: h.requireUserId }));
vi.mock("@/lib/logger", () => ({ getLogger: () => h.log }));
vi.mock("@/lib/vendors/membership", () => ({
  getCurrentMembership: h.getCurrentMembership,
}));
vi.mock("@/integrations/ai", () => ({ createAiProvider: h.createAiProvider }));
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    rpc: h.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: h.maybeSingle }) }) }),
    storage: { from: () => ({ download: h.download }) },
  }),
}));

import { FALLBACK_TEMPLATE } from "@/lib/templates/definition";
import { analyseSampleAction } from "./actions";

const SAMPLE_ID = "0b7c1f0e-6f43-4c0e-9a55-3f2f6a1d9c11";
const RUN_ID = "5d1f4f0a-2c3b-4d5e-8f60-7a8b9c0d1e2f";
const PATH = `vendor-1/template-samples/${SAMPLE_ID}.jpg`;

const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const HEIC = [0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63];

/** A stand-in for a downloaded file: just the parts the action uses. */
function fakeFile(head: number[], size = 5000) {
  const bytes = new Uint8Array(32);
  bytes.set(head);
  return { size, arrayBuffer: async () => bytes.buffer.slice(0) };
}

function sampleRow(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      id: SAMPLE_ID,
      vendor_id: "vendor-1",
      storage_path: PATH,
      status: "uploaded",
      ...overrides,
    },
    error: null,
  };
}

function rpcNames(): string[] {
  return h.rpc.mock.calls.map((call) => String(call[0]));
}

function rpcArgs(name: string): Record<string, unknown> | undefined {
  return h.rpc.mock.calls.find((call) => call[0] === name)?.[1];
}

/** Every rpc succeeds, and begin returns the run id. */
function rpcWorks(overrides: Record<string, { code: string }> = {}) {
  h.rpc.mockImplementation(async (name: string) => {
    const error = overrides[name];
    if (error) return { data: null, error: { code: error.code, message: "internal detail" } };
    return { data: name === "begin_template_analysis" ? RUN_ID : null, error: null };
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  h.log.child.mockReturnValue(h.log);
  h.requireUserId.mockResolvedValue("user_1");
  h.getCurrentMembership.mockResolvedValue({
    vendorId: "vendor-1",
    role: "owner",
    vendorName: "TecFone",
  });
  h.maybeSingle.mockResolvedValue(sampleRow());
  h.download.mockResolvedValue({ data: fakeFile(JPEG), error: null });
  h.extract.mockResolvedValue({
    ok: true,
    value: structuredClone(FALLBACK_TEMPLATE),
    model: "test-model",
  });
  h.createAiProvider.mockReturnValue({
    ok: true,
    model: "test-model",
    value: { name: "test", model: "test-model", extractStructured: h.extract },
  });
  rpcWorks();
});

describe("analyseSampleAction: success", () => {
  it("opens a run, analyses the stored file and records the validated definition", async () => {
    const result = await analyseSampleAction(SAMPLE_ID);

    expect(rpcNames()).toEqual(["begin_template_analysis", "complete_template_analysis"]);
    expect(rpcArgs("begin_template_analysis")).toEqual({ p_sample_id: SAMPLE_ID });
    expect(rpcArgs("complete_template_analysis")).toEqual({
      p_run_id: RUN_ID,
      p_result: FALLBACK_TEMPLATE,
      p_model: "test-model",
    });
    expect(h.download).toHaveBeenCalledWith(PATH);
    expect(result).toMatchObject({ ok: true, source: "ai", runId: RUN_ID, flaggedKeys: [] });
  });

  it("sends the provider an image with the type found in the file's real bytes", async () => {
    await analyseSampleAction(SAMPLE_ID);
    const request = h.extract.mock.calls[0]?.[0];
    expect(request.image.mimeType).toBe("image/jpeg");
    expect(request.image.bytes).toBeInstanceOf(Uint8Array);
  });

  it("ignores a vendor id sent along with the sample id", async () => {
    await analyseSampleAction(SAMPLE_ID);
    await (analyseSampleAction as (id: unknown, extra?: unknown) => Promise<unknown>)(
      SAMPLE_ID,
      "someone-elses-vendor",
    );
    expect(JSON.stringify(h.rpc.mock.calls)).not.toContain("someone-elses-vendor");
  });
});

describe("analyseSampleAction: fallback", () => {
  it("records the failure and returns the standard template when the output is invalid", async () => {
    h.extract.mockResolvedValue({
      ok: false,
      error: { code: "schema_mismatch", message: "x", retryable: true },
    });
    const result = await analyseSampleAction(SAMPLE_ID);

    expect(rpcNames()).toEqual(["begin_template_analysis", "fail_template_analysis"]);
    expect(rpcArgs("fail_template_analysis")).toEqual({
      p_run_id: RUN_ID,
      p_failure_code: "invalid_output",
    });
    expect(result).toMatchObject({
      ok: true,
      source: "fallback",
      runId: RUN_ID,
      failureCode: "invalid_output",
      retryable: true,
    });
    if (result.ok && result.source === "fallback") {
      expect(result.definition).toEqual(FALLBACK_TEMPLATE);
    }
  });

  it("records a rate limit with its failure code", async () => {
    h.extract.mockResolvedValue({
      ok: false,
      error: { code: "rate_limited", message: "x", retryable: true },
    });
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(rpcArgs("fail_template_analysis")).toMatchObject({ p_failure_code: "rate_limited" });
    expect(result).toMatchObject({ source: "fallback", failureCode: "rate_limited" });
  });

  it("records nothing and uses no limit when the AI provider is not configured", async () => {
    h.createAiProvider.mockReturnValue({
      ok: false,
      error: { code: "not_configured", message: "x", retryable: false },
    });
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.download).not.toHaveBeenCalled();
    expect(result).toMatchObject({
      ok: true,
      source: "fallback",
      runId: null,
      failureCode: "not_configured",
      retryable: false,
    });
  });

  it("does not send a HEIC sample to the provider", async () => {
    h.download.mockResolvedValue({ data: fakeFile(HEIC), error: null });
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(h.extract).not.toHaveBeenCalled();
    expect(rpcArgs("fail_template_analysis")).toMatchObject({
      p_failure_code: "unsupported_type",
    });
    expect(result).toMatchObject({ source: "fallback", failureCode: "unsupported_type" });
  });

  it("does not send a stored file that is larger than the limit", async () => {
    h.download.mockResolvedValue({ data: fakeFile(JPEG, 10 * 1024 * 1024 + 1), error: null });
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(h.extract).not.toHaveBeenCalled();
    expect(result).toMatchObject({ source: "fallback", failureCode: "unsupported_type" });
  });

  it("closes the run when the stored file cannot be read", async () => {
    h.download.mockResolvedValue({ data: null, error: { message: "not found" } });
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(h.extract).not.toHaveBeenCalled();
    expect(rpcArgs("fail_template_analysis")).toMatchObject({
      p_failure_code: "image_unavailable",
    });
    expect(result).toMatchObject({
      source: "fallback",
      failureCode: "image_unavailable",
      retryable: true,
    });
  });
});

describe("analyseSampleAction: access", () => {
  it("requires a signed-in user before doing anything", async () => {
    h.requireUserId.mockRejectedValue(new Error("REDIRECT:/sign-in"));
    await expect(analyseSampleAction(SAMPLE_ID)).rejects.toThrow("REDIRECT:/sign-in");
    expect(h.getCurrentMembership).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("sends a user with no business to onboarding", async () => {
    h.getCurrentMembership.mockResolvedValue(null);
    await expect(analyseSampleAction(SAMPLE_ID)).rejects.toThrow("REDIRECT:/onboarding");
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("refuses staff without touching the sample, the provider or the database", async () => {
    h.getCurrentMembership.mockResolvedValue({ vendorId: "vendor-1", role: "staff", vendorName: null });
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/owner/i);
    expect(h.maybeSingle).not.toHaveBeenCalled();
    expect(h.extract).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("does not continue when the membership check fails", async () => {
    h.getCurrentMembership.mockRejectedValue(new Error("db down"));
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("does not touch another vendor's sample", async () => {
    h.maybeSingle.mockResolvedValue(sampleRow({ vendor_id: "vendor-2" }));
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    expect(h.download).not.toHaveBeenCalled();
    expect(h.extract).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("does not analyse a sample that is not uploaded", async () => {
    h.maybeSingle.mockResolvedValue(sampleRow({ status: "removed" }));
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("does not continue when the sample lookup fails", async () => {
    h.maybeSingle.mockResolvedValue({ data: null, error: { message: "boom" } });
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("rejects an id that is not a UUID without any lookup", async () => {
    const result = await analyseSampleAction("1; drop table receipt_template_samples");
    expect(result.ok).toBe(false);
    expect(h.maybeSingle).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });
});

describe("analyseSampleAction: database refusals", () => {
  it.each([
    ["55006", /already being analysed/i],
    ["54000", /limit/i],
    ["55000", /suspended/i],
    ["42501", /owner/i],
    ["28000", /session/i],
  ])("explains begin error %s in plain words and stops", async (code, expected) => {
    rpcWorks({ begin_template_analysis: { code } });
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(expected);
      expect(result.message).not.toContain("internal detail");
    }
    expect(h.download).not.toHaveBeenCalled();
    expect(h.extract).not.toHaveBeenCalled();
  });

  it("shows a generic message for any other begin failure", async () => {
    rpcWorks({ begin_template_analysis: { code: "XX000" } });
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(result).toEqual({ ok: false, message: "Something went wrong. Please try again." });
  });

  it("closes the run and reports the refusal when the result cannot be recorded", async () => {
    rpcWorks({ complete_template_analysis: { code: "55000" } });
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/suspended/i);
    expect(rpcNames()).toEqual([
      "begin_template_analysis",
      "complete_template_analysis",
      "fail_template_analysis",
    ]);
  });

  it("still returns the standard template when the failure cannot be recorded", async () => {
    h.extract.mockResolvedValue({
      ok: false,
      error: { code: "timeout", message: "x", retryable: true },
    });
    rpcWorks({ fail_template_analysis: { code: "XX000" } });
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(result).toMatchObject({ ok: true, source: "fallback", failureCode: "timeout" });
    expect(h.log.warn).toHaveBeenCalled();
  });

  it("closes the run and shows a generic message after an unexpected error", async () => {
    h.download.mockRejectedValue(new Error("storage exploded"));
    const result = await analyseSampleAction(SAMPLE_ID);
    expect(result).toEqual({ ok: false, message: "Something went wrong. Please try again." });
    expect(rpcArgs("fail_template_analysis")).toMatchObject({
      p_failure_code: "provider_error",
    });
  });
});

describe("logging", () => {
  it("keeps file paths, template text and model output out of the logs", async () => {
    await analyseSampleAction(SAMPLE_ID);
    h.download.mockResolvedValue({ data: fakeFile(HEIC), error: null });
    await analyseSampleAction(SAMPLE_ID);
    const logged = JSON.stringify([
      h.log.info.mock.calls,
      h.log.warn.mock.calls,
      h.log.error.mock.calls,
      h.log.child.mock.calls,
    ]);
    expect(logged).not.toContain("template-samples");
    expect(logged).not.toContain(".jpg");
    expect(logged).not.toContain("Standard invoice");
  });
});
