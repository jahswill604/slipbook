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
    createSignedUploadUrl: vi.fn(),
    download: vi.fn(),
    remove: vi.fn(),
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
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: async () => ({
    rpc: h.rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: h.maybeSingle }) }) }),
    storage: {
      from: () => ({
        createSignedUploadUrl: h.createSignedUploadUrl,
        download: h.download,
        remove: h.remove,
      }),
    },
  }),
}));

import {
  beginSampleUploadAction,
  cancelSampleUploadAction,
  completeSampleUploadAction,
  removeSampleAction,
} from "./actions";

const SAMPLE_ID = "0b7c1f0e-6f43-4c0e-9a55-3f2f6a1d9c11";
const PATH = `vendor-1/template-samples/${SAMPLE_ID}.jpg`;

/** A stand-in for a downloaded file: just the parts the action uses. */
function fakeFile(bytes: number[], size = 5000) {
  const padded = new Uint8Array(32);
  padded.set(bytes);
  return { size, slice: () => ({ arrayBuffer: async () => padded.buffer }) };
}

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0];
const HTML = Array.from("<html><script>x").map((c) => c.charCodeAt(0));

function row(overrides: Record<string, unknown> = {}) {
  return {
    data: {
      id: SAMPLE_ID,
      vendor_id: "vendor-1",
      storage_path: PATH,
      mime_type: "image/jpeg",
      status: "pending_upload",
      ...overrides,
    },
    error: null,
  };
}

function rpcNames() {
  return h.rpc.mock.calls.map((call) => call[0]);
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
  h.rpc.mockResolvedValue({ data: null, error: null });
  h.maybeSingle.mockResolvedValue(row());
  h.createSignedUploadUrl.mockResolvedValue({
    data: { token: "tok_1", signedUrl: "https://example.test/u", path: PATH },
    error: null,
  });
  h.download.mockResolvedValue({ data: fakeFile(JPEG), error: null });
  h.remove.mockResolvedValue({ data: [], error: null });
});

describe("beginSampleUploadAction", () => {
  beforeEach(() => {
    h.rpc.mockResolvedValue({
      data: [{ o_sample_id: SAMPLE_ID, o_storage_path: PATH }],
      error: null,
    });
  });

  it("creates the pending sample for the caller's own vendor and returns an upload token", async () => {
    const result = await beginSampleUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 });
    expect(h.rpc).toHaveBeenCalledWith("begin_template_sample_upload", {
      p_vendor_id: "vendor-1",
      p_mime_type: "image/jpeg",
      p_size_bytes: 4000,
    });
    expect(h.createSignedUploadUrl).toHaveBeenCalledWith(PATH);
    expect(result).toEqual({ ok: true, sampleId: SAMPLE_ID, path: PATH, token: "tok_1" });
  });

  it("ignores a vendor id sent along with the file details", async () => {
    await beginSampleUploadAction({
      mimeType: "image/jpeg",
      sizeBytes: 4000,
      vendorId: "someone-elses-vendor",
      p_vendor_id: "someone-elses-vendor",
    } as never);
    expect(JSON.stringify(h.rpc.mock.calls)).not.toContain("someone-elses-vendor");
  });

  it("requires a signed-in user before doing anything", async () => {
    h.requireUserId.mockRejectedValue(new Error("REDIRECT:/sign-in"));
    await expect(
      beginSampleUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 }),
    ).rejects.toThrow("REDIRECT:/sign-in");
    expect(h.getCurrentMembership).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("sends a user with no business to onboarding", async () => {
    h.getCurrentMembership.mockResolvedValue(null);
    await expect(
      beginSampleUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 }),
    ).rejects.toThrow("REDIRECT:/onboarding");
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("refuses staff without calling the database", async () => {
    h.getCurrentMembership.mockResolvedValue({ vendorId: "vendor-1", role: "staff", vendorName: null });
    const result = await beginSampleUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/owner/i);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("does not continue when the membership check fails", async () => {
    h.getCurrentMembership.mockRejectedValue(new Error("db down"));
    const result = await beginSampleUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 });
    expect(result.ok).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["a PDF", { mimeType: "application/pdf", sizeBytes: 4000 }],
    ["an empty file", { mimeType: "image/png", sizeBytes: 0 }],
    ["a file over 10 MB", { mimeType: "image/png", sizeBytes: 10 * 1024 * 1024 + 1 }],
    ["a fractional size", { mimeType: "image/png", sizeBytes: 1.5 }],
    ["a size sent as text", { mimeType: "image/png", sizeBytes: "4000" }],
    ["no details at all", undefined],
  ])("rejects %s before the database sees it", async (_label, input) => {
    const result = await beginSampleUploadAction(input as never);
    expect(result.ok).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it.each([
    ["54000", /5 samples/],
    ["55000", /suspended/i],
    ["42501", /owner/i],
    ["28000", /session/i],
  ])("explains database error %s in plain words", async (code, expected) => {
    h.rpc.mockResolvedValue({ data: null, error: { code, message: "internal detail" } });
    const result = await beginSampleUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(expected);
      expect(result.message).not.toContain("internal detail");
    }
    expect(h.createSignedUploadUrl).not.toHaveBeenCalled();
  });

  it("shows a generic message for any other database failure", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "XX000", message: "boom" } });
    const result = await beginSampleUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 });
    expect(result).toEqual({ ok: false, message: "Something went wrong. Please try again." });
  });

  it("closes the pending sample when no upload URL can be made", async () => {
    h.createSignedUploadUrl.mockResolvedValue({ data: null, error: { message: "nope" } });
    const result = await beginSampleUploadAction({ mimeType: "image/jpeg", sizeBytes: 4000 });
    expect(result.ok).toBe(false);
    expect(rpcNames()).toEqual(["begin_template_sample_upload", "reject_template_sample_upload"]);
  });
});

describe("completeSampleUploadAction", () => {
  it("accepts a file whose real bytes match the declared type", async () => {
    const result = await completeSampleUploadAction(SAMPLE_ID);
    expect(result).toEqual({ ok: true });
    expect(h.rpc).toHaveBeenCalledWith("complete_template_sample_upload", {
      p_sample_id: SAMPLE_ID,
      p_mime_type: "image/jpeg",
      p_size_bytes: 5000,
    });
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("rejects and deletes a file that is not the type it claimed", async () => {
    h.maybeSingle.mockResolvedValue(row({ mime_type: "image/png" }));
    const result = await completeSampleUploadAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    expect(rpcNames()).toEqual(["reject_template_sample_upload"]);
    expect(h.remove).toHaveBeenCalledWith([PATH]);
  });

  it("rejects and deletes a web page or script renamed to an image", async () => {
    h.download.mockResolvedValue({ data: fakeFile(HTML), error: null });
    const result = await completeSampleUploadAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    expect(rpcNames()).toEqual(["reject_template_sample_upload"]);
    expect(h.remove).toHaveBeenCalledWith([PATH]);
  });

  it("rejects and deletes a file larger than the limit even if the bytes look right", async () => {
    h.download.mockResolvedValue({ data: fakeFile(JPEG, 10 * 1024 * 1024 + 1), error: null });
    const result = await completeSampleUploadAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/10 MB/);
    expect(rpcNames()).toEqual(["reject_template_sample_upload"]);
    expect(h.remove).toHaveBeenCalledWith([PATH]);
  });

  it("closes the sample when the browser's upload never arrived", async () => {
    h.download.mockResolvedValue({ data: null, error: { message: "not found" } });
    const result = await completeSampleUploadAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    expect(rpcNames()).toEqual(["reject_template_sample_upload"]);
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("does not touch a sample that belongs to another vendor", async () => {
    h.maybeSingle.mockResolvedValue(row({ vendor_id: "vendor-2" }));
    const result = await completeSampleUploadAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    expect(h.download).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("does not process a sample that is not awaiting upload", async () => {
    h.maybeSingle.mockResolvedValue(row({ status: "uploaded" }));
    const result = await completeSampleUploadAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    expect(h.download).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("rejects an id that is not a UUID without any lookup", async () => {
    const result = await completeSampleUploadAction("1; drop table receipt_template_samples");
    expect(result.ok).toBe(false);
    expect(h.maybeSingle).not.toHaveBeenCalled();
    expect(h.rpc).not.toHaveBeenCalled();
  });

  it("refuses staff", async () => {
    h.getCurrentMembership.mockResolvedValue({ vendorId: "vendor-1", role: "staff", vendorName: null });
    const result = await completeSampleUploadAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    expect(h.download).not.toHaveBeenCalled();
  });

  it("passes on the database's refusal in plain words", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "55000", message: "vendor is suspended" } });
    const result = await completeSampleUploadAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/suspended/i);
  });
});

describe("cancelSampleUploadAction", () => {
  it("closes the pending sample and deletes any partial file", async () => {
    const result = await cancelSampleUploadAction(SAMPLE_ID);
    expect(result).toEqual({ ok: true });
    expect(rpcNames()).toEqual(["reject_template_sample_upload"]);
    expect(h.remove).toHaveBeenCalledWith([PATH]);
  });

  it("does nothing for another vendor's sample", async () => {
    h.maybeSingle.mockResolvedValue(row({ vendor_id: "vendor-2" }));
    const result = await cancelSampleUploadAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
    expect(h.remove).not.toHaveBeenCalled();
  });
});

describe("removeSampleAction", () => {
  beforeEach(() => {
    h.maybeSingle.mockResolvedValue(row({ status: "uploaded" }));
  });

  it("marks the sample removed, then deletes its file", async () => {
    const result = await removeSampleAction(SAMPLE_ID);
    expect(result).toEqual({ ok: true });
    expect(h.rpc).toHaveBeenCalledWith("remove_template_sample", { p_sample_id: SAMPLE_ID });
    expect(h.remove).toHaveBeenCalledWith([PATH]);
  });

  it("still succeeds, and logs, when the file could not be deleted", async () => {
    h.remove.mockResolvedValue({ data: null, error: { message: "storage down" } });
    const result = await removeSampleAction(SAMPLE_ID);
    expect(result).toEqual({ ok: true });
    expect(h.log.warn).toHaveBeenCalled();
  });

  it("does not delete the file when the database refuses the removal", async () => {
    h.rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "only the owner" } });
    const result = await removeSampleAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    expect(h.remove).not.toHaveBeenCalled();
  });

  it("refuses staff", async () => {
    h.getCurrentMembership.mockResolvedValue({ vendorId: "vendor-1", role: "staff", vendorName: null });
    const result = await removeSampleAction(SAMPLE_ID);
    expect(result.ok).toBe(false);
    expect(h.rpc).not.toHaveBeenCalled();
  });
});

describe("logging", () => {
  it("keeps file paths and names out of the logs", async () => {
    h.download.mockResolvedValue({ data: fakeFile(HTML), error: null });
    await completeSampleUploadAction(SAMPLE_ID);
    const logged = JSON.stringify([
      h.log.info.mock.calls,
      h.log.warn.mock.calls,
      h.log.error.mock.calls,
      h.log.child.mock.calls,
    ]);
    expect(logged).not.toContain("template-samples");
    expect(logged).not.toContain(".jpg");
  });
});
